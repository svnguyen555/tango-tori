"""Verifies upload metadata, byte-size, and decoded-dimension validation."""

import pytest

from app.services.image_validation import (
    MAX_IMAGE_SIZE_BYTES,
    ImageValidationError,
    validate_image_dimensions,
    validate_image_signature,
    validate_image_size,
    validate_image_upload_metadata,
)


def test_unsupported_media_type_is_rejected() -> None:
    with pytest.raises(ImageValidationError) as error_info:
        validate_image_upload_metadata("image/heic", "page.heic")

    assert error_info.value.code == "unsupported-image-type"
    assert error_info.value.status_code == 415


def test_empty_image_is_rejected() -> None:
    with pytest.raises(ImageValidationError) as error_info:
        validate_image_size(b"")

    assert error_info.value.code == "empty-image"


def test_oversized_image_is_rejected() -> None:
    with pytest.raises(ImageValidationError) as error_info:
        validate_image_size(b"0" * (MAX_IMAGE_SIZE_BYTES + 1))

    assert error_info.value.code == "image-too-large"
    assert error_info.value.status_code == 413


def test_excessive_decoded_dimensions_are_rejected() -> None:
    with pytest.raises(ImageValidationError) as error_info:
        validate_image_dimensions(6_000, 5_000)

    assert error_info.value.code == "image-dimensions-too-large"


def test_mismatched_image_signature_is_rejected() -> None:
    with pytest.raises(ImageValidationError) as error_info:
        validate_image_signature(b"GIF89a", "image/png")

    assert error_info.value.code == "image-type-mismatch"
    assert error_info.value.status_code == 415
