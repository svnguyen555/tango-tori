"""Provides the API endpoint for extracting OCR text from highlighted page regions."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import JSONResponse

from app.api.v1.routes.image_processing import (
    IMAGE_ERROR_RESPONSES,
    highlight_detection_config,
    image_error_response,
)
from app.core.config import Settings, get_settings
from app.core.dependencies import get_ocr_provider
from app.schemas.errors import ErrorResponse
from app.schemas.highlight_detection import BoundingBoxResponse, HighlightedRegionResponse
from app.schemas.text_extraction import (
    HighlightTextMatchResponse,
    MatchedOcrBlockResponse,
    OcrPointResponse,
    OcrTextBlockResponse,
    OcrTextUnitResponse,
    SentenceContextResponse,
    TextCandidateResponse,
    TextExtractionResponse,
)
from app.services.fallback_ocr import FallbackOcrConfig
from app.services.highlight_detection import (
    BoundingBox,
    DetectedHighlightRegion,
    ImageDecodingError,
)
from app.services.image_validation import (
    MAX_IMAGE_SIZE_BYTES,
    ImageValidationError,
    validate_image_signature,
    validate_image_size,
    validate_image_upload_metadata,
)
from app.services.ocr import OcrProcessingError, OcrProvider, OcrProviderUnavailableError
from app.services.region_matching import RegionMatchingConfig
from app.services.text_extraction import TextExtractionResult, extract_highlighted_text

router = APIRouter()

EXTRACTION_ERROR_RESPONSES = {
    **IMAGE_ERROR_RESPONSES,
    500: {"model": ErrorResponse, "description": "OCR failed while processing the image."},
    503: {"model": ErrorResponse, "description": "The local OCR provider is unavailable."},
}


def _bounding_box_response(box: BoundingBox) -> BoundingBoxResponse:
    return BoundingBoxResponse(
        x=box.x,
        y=box.y,
        width=box.width,
        height=box.height,
    )


def _highlight_response(region: DetectedHighlightRegion) -> HighlightedRegionResponse:
    return HighlightedRegionResponse(
        id=region.id,
        bounding_box=_bounding_box_response(region.bounding_box),
        detected_color=region.detected_color,
        confidence=region.confidence,
        highlighted_pixel_ratio=region.highlighted_pixel_ratio,
        status=region.status,
    )


def _service_error(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
    )


def extraction_response(file_name: str, extraction: TextExtractionResult) -> TextExtractionResponse:
    """Convert one service result into the public single-image extraction response."""
    status_counts = {
        status: sum(match.status == status for match in extraction.region_matches)
        for status in ("matched", "uncertain", "unmatched")
    }
    return TextExtractionResponse(
        file_name=file_name,
        image_width=extraction.highlight_detection.image_width,
        image_height=extraction.highlight_detection.image_height,
        detected_region_count=len(extraction.highlight_detection.regions),
        matched_region_count=status_counts["matched"],
        uncertain_region_count=status_counts["uncertain"],
        unmatched_region_count=status_counts["unmatched"],
        ocr_blocks=[
            OcrTextBlockResponse(
                id=block.id,
                text=block.text,
                confidence=block.confidence,
                bounding_box=_bounding_box_response(block.bounding_box),
                polygon=[OcrPointResponse(x=point.x, y=point.y) for point in block.polygon],
                orientation=block.orientation,
                text_units=[
                    OcrTextUnitResponse(
                        id=unit.id,
                        text=unit.text,
                        confidence=unit.confidence,
                        bounding_box=_bounding_box_response(unit.bounding_box),
                    )
                    for unit in block.text_units
                ],
            )
            for block in extraction.ocr_page.blocks
        ],
        region_matches=[
            HighlightTextMatchResponse(
                highlight_region=_highlight_response(match.highlight_region),
                status=match.status,
                candidate_text=match.candidate_text,
                reading_text=match.reading_text,
                confidence=match.confidence,
                used_fallback_ocr=match.used_fallback_ocr,
                sentence_context=SentenceContextResponse(
                    text=(
                        match.sentence_context.text if match.sentence_context is not None else None
                    ),
                    status=(
                        match.sentence_context.status
                        if match.sentence_context is not None
                        else "not-found"
                    ),
                    review_reasons=(
                        match.sentence_context.review_reasons
                        if match.sentence_context is not None
                        else ["Sentence context was not generated."]
                    ),
                ),
                alternatives=[
                    TextCandidateResponse(
                        text=candidate.text,
                        confidence=candidate.extraction_confidence,
                        source=candidate.source,
                        ocr_block_ids=[block.id for block in candidate.blocks],
                    )
                    for candidate in match.alternatives
                ],
                review_reasons=match.review_reasons,
                ocr_matches=[
                    MatchedOcrBlockResponse(
                        ocr_block_id=ocr_match.block.id,
                        overlap_ratio=ocr_match.overlap_ratio,
                    )
                    for ocr_match in match.ocr_matches
                ],
            )
            for match in extraction.region_matches
        ],
        warnings=extraction.warnings,
    )


@router.post(
    "/text-extraction",
    response_model=TextExtractionResponse,
    responses=EXTRACTION_ERROR_RESPONSES,
)
def extract_image_text(
    settings: Annotated[Settings, Depends(get_settings)],
    ocr_provider: Annotated[OcrProvider, Depends(get_ocr_provider)],
    image: Annotated[
        UploadFile | None, File(description="A JPEG, PNG, or WebP highlighted page image.")
    ] = None,
) -> TextExtractionResponse | JSONResponse:
    try:
        if image is None:
            raise ImageValidationError(
                code="missing-image",
                message="Include one page image in the multipart image field.",
                status_code=422,
            )
        validate_image_upload_metadata(image.content_type, image.filename)
        image_bytes = image.file.read(MAX_IMAGE_SIZE_BYTES + 1)
        validate_image_size(image_bytes)
        validate_image_signature(image_bytes, image.content_type or "")
        extraction = extract_highlighted_text(
            image_bytes,
            ocr_provider,
            highlight_config=highlight_detection_config(settings),
            matching_config=RegionMatchingConfig(
                minimum_overlap=settings.ocr_minimum_match_overlap,
                minimum_confirmed_unit_overlap=settings.ocr_minimum_confirmed_unit_overlap,
                confident_overlap=settings.ocr_confident_match_overlap,
                confident_text_score=settings.ocr_confident_text_score,
                maximum_text_outside_highlight=settings.ocr_maximum_text_outside_highlight,
            ),
            fallback_config=FallbackOcrConfig(
                horizontal_padding_ratio=settings.ocr_fallback_horizontal_padding_ratio,
                vertical_padding_ratio=settings.ocr_fallback_vertical_padding_ratio,
                target_short_side_pixels=settings.ocr_fallback_target_short_side_pixels,
                maximum_scale=settings.ocr_fallback_maximum_scale,
            ),
        )
    except ImageValidationError as error:
        return image_error_response(error)
    except ImageDecodingError:
        return _service_error(
            422,
            "invalid-image-content",
            "The uploaded file could not be decoded as an image.",
        )
    except OcrProviderUnavailableError as error:
        return _service_error(503, "ocr-provider-unavailable", str(error))
    except OcrProcessingError:
        return _service_error(
            500,
            "ocr-processing-failed",
            "OCR failed while processing the page image.",
        )
    finally:
        if image is not None:
            image.file.close()

    return extraction_response(image.filename or "uploaded-image", extraction)
