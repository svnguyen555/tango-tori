"""Validates uploaded image metadata and processing limits before detection begins."""

MAX_IMAGE_SIZE_BYTES = 15 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
SUPPORTED_IMAGE_MEDIA_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})


class ImageValidationError(Exception):
    def __init__(self, code: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def validate_image_upload_metadata(content_type: str | None, file_name: str | None) -> None:
    if not file_name:
        raise ImageValidationError(
            code="missing-file-name",
            message="The uploaded image must have a file name.",
            status_code=422,
        )

    if content_type not in SUPPORTED_IMAGE_MEDIA_TYPES:
        raise ImageValidationError(
            code="unsupported-image-type",
            message="Choose a JPEG, PNG, or WebP image.",
            status_code=415,
        )


def validate_image_size(image_bytes: bytes) -> None:
    if not image_bytes:
        raise ImageValidationError(
            code="empty-image",
            message="The uploaded image is empty.",
            status_code=422,
        )

    if len(image_bytes) > MAX_IMAGE_SIZE_BYTES:
        raise ImageValidationError(
            code="image-too-large",
            message="The uploaded image must be 15 MiB or smaller.",
            status_code=413,
        )


def validate_image_signature(image_bytes: bytes, content_type: str) -> None:
    has_expected_signature = {
        "image/jpeg": image_bytes.startswith(b"\xff\xd8\xff"),
        "image/png": image_bytes.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": (
            len(image_bytes) >= 12
            and image_bytes.startswith(b"RIFF")
            and image_bytes[8:12] == b"WEBP"
        ),
    }.get(content_type, False)

    if not has_expected_signature:
        raise ImageValidationError(
            code="image-type-mismatch",
            message="The image contents do not match the declared file type.",
            status_code=415,
        )


def validate_image_dimensions(width: int, height: int) -> None:
    if width * height > MAX_IMAGE_PIXELS:
        raise ImageValidationError(
            code="image-dimensions-too-large",
            message="The decoded image must contain no more than 25 million pixels.",
            status_code=413,
        )
