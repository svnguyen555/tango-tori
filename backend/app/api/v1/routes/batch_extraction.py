"""Provides an API endpoint that processes multiple highlighted page images independently."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.api.v1.routes.image_processing import highlight_detection_config
from app.api.v1.routes.text_extraction import _service_error, extraction_response
from app.core.config import Settings, get_settings
from app.core.dependencies import get_ocr_provider
from app.schemas.batch_extraction import (
    BatchExtractionResponse,
    BatchExtractionSummaryResponse,
    BatchImageFailureResponse,
    BatchImageSuccessResponse,
)
from app.schemas.errors import ErrorDetail
from app.services.batch_extraction import (
    BatchExtractionFailure,
    BatchExtractionImageResult,
    BatchExtractionSuccess,
    extract_batch_images,
)
from app.services.fallback_ocr import FallbackOcrConfig
from app.services.image_validation import (
    MAX_IMAGE_SIZE_BYTES,
    ImageValidationError,
    validate_image_signature,
    validate_image_size,
    validate_image_upload_metadata,
)
from app.services.ocr import OcrProvider
from app.services.region_matching import RegionMatchingConfig

router = APIRouter()


def _failure(
    image_id: str,
    file_name: str,
    order: int,
    error: ImageValidationError,
) -> BatchExtractionFailure:
    return BatchExtractionFailure(
        image_id=image_id,
        file_name=file_name,
        order=order,
        status="failed",
        error_code=error.code,
        error_message=error.message,
    )


def _batch_response(results: list[BatchExtractionImageResult]) -> BatchExtractionResponse:
    completed_results = [result for result in results if isinstance(result, BatchExtractionSuccess)]
    completed_count = sum(result.status == "completed" for result in completed_results)
    needs_review_count = sum(result.status == "needs-review" for result in completed_results)
    return BatchExtractionResponse(
        summary=BatchExtractionSummaryResponse(
            image_count=len(results),
            completed_image_count=completed_count,
            needs_review_image_count=needs_review_count,
            failed_image_count=sum(
                isinstance(result, BatchExtractionFailure) for result in results
            ),
            detected_region_count=sum(
                len(result.extraction.highlight_detection.regions) for result in completed_results
            ),
            extracted_word_count=sum(
                sum(match.candidate_text is not None for match in result.extraction.region_matches)
                for result in completed_results
            ),
            uncertain_region_count=sum(
                sum(match.status == "uncertain" for match in result.extraction.region_matches)
                for result in completed_results
            ),
            unmatched_region_count=sum(
                sum(match.status == "unmatched" for match in result.extraction.region_matches)
                for result in completed_results
            ),
        ),
        images=[
            BatchImageSuccessResponse(
                image_id=result.image_id,
                file_name=result.file_name,
                order=result.order,
                status=result.status,
                extraction=extraction_response(result.file_name, result.extraction),
            )
            if isinstance(result, BatchExtractionSuccess)
            else BatchImageFailureResponse(
                image_id=result.image_id,
                file_name=result.file_name,
                order=result.order,
                status=result.status,
                error=ErrorDetail(code=result.error_code, message=result.error_message),
            )
            for result in results
        ],
    )


@router.post("/text-extractions", response_model=BatchExtractionResponse)
def extract_batch_text(
    settings: Annotated[Settings, Depends(get_settings)],
    ocr_provider: Annotated[OcrProvider, Depends(get_ocr_provider)],
    images: Annotated[list[UploadFile], File(description="Page images in batch order.")],
    image_ids: Annotated[list[str], Form(description="Stable IDs matching the page image order.")],
) -> BatchExtractionResponse:
    if not images:
        return _service_error(422, "missing-images", "Include at least one page image.")
    if len(images) != len(image_ids):
        return _service_error(
            422,
            "image-id-count-mismatch",
            "Include one image ID for every submitted page image.",
        )
    if len(set(image_ids)) != len(image_ids):
        return _service_error(
            422,
            "duplicate-image-id",
            "Each submitted page image must have a unique image ID.",
        )

    results: list[BatchExtractionImageResult] = []
    valid_images: list[tuple[str, str, bytes]] = []
    invalid_orders: dict[int, BatchExtractionFailure] = {}
    try:
        for order, (image, image_id) in enumerate(zip(images, image_ids, strict=True), start=1):
            file_name = image.filename or "uploaded-image"
            try:
                validate_image_upload_metadata(image.content_type, image.filename)
                image_bytes = image.file.read(MAX_IMAGE_SIZE_BYTES + 1)
                validate_image_size(image_bytes)
                validate_image_signature(image_bytes, image.content_type or "")
                valid_images.append((image_id, file_name, image_bytes))
            except ImageValidationError as error:
                invalid_orders[order] = _failure(image_id, file_name, order, error)

        processed_results = extract_batch_images(
            valid_images,
            ocr_provider,
            highlight_detection_config(settings),
            RegionMatchingConfig(
                minimum_overlap=settings.ocr_minimum_match_overlap,
                minimum_confirmed_unit_overlap=settings.ocr_minimum_confirmed_unit_overlap,
                confident_overlap=settings.ocr_confident_match_overlap,
                confident_text_score=settings.ocr_confident_text_score,
                maximum_text_outside_highlight=settings.ocr_maximum_text_outside_highlight,
            ),
            FallbackOcrConfig(
                horizontal_padding_ratio=settings.ocr_fallback_horizontal_padding_ratio,
                vertical_padding_ratio=settings.ocr_fallback_vertical_padding_ratio,
                target_short_side_pixels=settings.ocr_fallback_target_short_side_pixels,
                maximum_scale=settings.ocr_fallback_maximum_scale,
            ),
        )
        processed_by_image_id = {result.image_id: result for result in processed_results}
        for order, (_image, image_id) in enumerate(zip(images, image_ids, strict=True), start=1):
            if order in invalid_orders:
                results.append(invalid_orders[order])
                continue
            result = processed_by_image_id[image_id]
            if result.order != order:
                if isinstance(result, BatchExtractionSuccess):
                    result = BatchExtractionSuccess(
                        image_id=result.image_id,
                        file_name=result.file_name,
                        order=order,
                        status=result.status,
                        extraction=result.extraction,
                    )
                else:
                    result = BatchExtractionFailure(
                        image_id=result.image_id,
                        file_name=result.file_name,
                        order=order,
                        status=result.status,
                        error_code=result.error_code,
                        error_message=result.error_message,
                    )
            results.append(result)
    finally:
        for image in images:
            image.file.close()
    return _batch_response(results)
