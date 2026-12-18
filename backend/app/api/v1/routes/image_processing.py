"""Shares image-processing API configuration and error responses between routes."""

from fastapi.responses import JSONResponse

from app.core.config import Settings
from app.schemas.errors import ErrorResponse
from app.services.highlight_detection import HighlightDetectionConfig
from app.services.image_validation import ImageValidationError

IMAGE_ERROR_RESPONSES = {
    413: {"model": ErrorResponse, "description": "The image exceeds a processing limit."},
    415: {"model": ErrorResponse, "description": "The image type is not supported."},
    422: {"model": ErrorResponse, "description": "The image is empty or cannot be decoded."},
}


def image_error_response(error: ImageValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={"error": {"code": error.code, "message": error.message}},
    )


def highlight_detection_config(settings: Settings) -> HighlightDetectionConfig:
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
