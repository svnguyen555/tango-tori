"""Provides the API endpoint for detecting highlights in one uploaded page image."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import JSONResponse

from app.core.config import Settings, get_settings
from app.schemas.errors import ErrorResponse
from app.schemas.highlight_detection import (
    BoundingBoxResponse,
    HighlightDetectionResponse,
    HighlightedRegionResponse,
)
from app.services.highlight_detection import (
    HighlightDetectionConfig,
    ImageDecodingError,
    detect_highlighted_regions,
)
from app.services.image_validation import (
    MAX_IMAGE_SIZE_BYTES,
    ImageValidationError,
    validate_image_signature,
    validate_image_size,
    validate_image_upload_metadata,
)

router = APIRouter()

ERROR_RESPONSES = {
    413: {"model": ErrorResponse, "description": "The image exceeds a processing limit."},
    415: {"model": ErrorResponse, "description": "The image type is not supported."},
    422: {"model": ErrorResponse, "description": "The image is empty or cannot be decoded."},
}


def _error_response(error: ImageValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={"error": {"code": error.code, "message": error.message}},
    )


def _detection_config(settings: Settings) -> HighlightDetectionConfig:
    return HighlightDetectionConfig(
        hue_min=settings.highlight_hue_min,
        hue_max=settings.highlight_hue_max,
        saturation_min=settings.highlight_saturation_min,
        value_min=settings.highlight_value_min,
        min_region_area_pixels=settings.highlight_min_region_area_pixels,
        min_region_area_ratio=settings.highlight_min_region_area_ratio,
        morphology_kernel_size=settings.highlight_morphology_kernel_size,
        merge_gap_ratio=settings.highlight_merge_gap_ratio,
        detected_confidence_threshold=settings.highlight_detected_confidence_threshold,
    )


@router.post(
    "/highlight-detection",
    response_model=HighlightDetectionResponse,
    responses=ERROR_RESPONSES,
)
def detect_image_highlights(
    settings: Annotated[Settings, Depends(get_settings)],
    image: Annotated[
        UploadFile | None, File(description="A JPEG, PNG, or WebP page image.")
    ] = None,
) -> HighlightDetectionResponse | JSONResponse:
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
        detection_result = detect_highlighted_regions(image_bytes, _detection_config(settings))
    except ImageValidationError as error:
        return _error_response(error)
    except ImageDecodingError:
        return _error_response(
            ImageValidationError(
                code="invalid-image-content",
                message="The uploaded file could not be decoded as an image.",
                status_code=422,
            )
        )
    finally:
        if image is not None:
            image.file.close()

    return HighlightDetectionResponse(
        file_name=image.filename or "uploaded-image",
        image_width=detection_result.image_width,
        image_height=detection_result.image_height,
        detected_region_count=len(detection_result.regions),
        regions=[
            HighlightedRegionResponse(
                id=region.id,
                bounding_box=BoundingBoxResponse(
                    x=region.bounding_box.x,
                    y=region.bounding_box.y,
                    width=region.bounding_box.width,
                    height=region.bounding_box.height,
                ),
                detected_color=region.detected_color,
                confidence=region.confidence,
                highlighted_pixel_ratio=region.highlighted_pixel_ratio,
                status=region.status,
            )
            for region in detection_result.regions
        ],
        warnings=detection_result.warnings,
    )
