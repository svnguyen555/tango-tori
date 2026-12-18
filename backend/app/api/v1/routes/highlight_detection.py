"""Provides the API endpoint for detecting highlights in one uploaded page image."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import JSONResponse

from app.api.v1.routes.image_processing import (
    IMAGE_ERROR_RESPONSES,
    highlight_detection_config,
    image_error_response,
)
from app.core.config import Settings, get_settings
from app.schemas.highlight_detection import (
    BoundingBoxResponse,
    HighlightDetectionResponse,
    HighlightedRegionResponse,
)
from app.services.highlight_detection import (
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


@router.post(
    "/highlight-detection",
    response_model=HighlightDetectionResponse,
    responses=IMAGE_ERROR_RESPONSES,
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
        detection_result = detect_highlighted_regions(
            image_bytes,
            highlight_detection_config(settings),
        )
    except ImageValidationError as error:
        return image_error_response(error)
    except ImageDecodingError:
        return image_error_response(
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
