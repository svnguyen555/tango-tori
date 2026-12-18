"""Verifies the single-image highlight detection API contract and failures."""

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.services.image_validation import MAX_IMAGE_SIZE_BYTES

client = TestClient(app)


def create_page_image() -> bytes:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (30, 40), (149, 67), (0, 255, 255), -1)
    cv2.rectangle(image, (80, 140), (219, 169), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    return encoded_image.tobytes()


def test_highlight_detection_returns_all_detected_regions() -> None:
    response = client.post(
        "/api/v1/images/highlight-detection",
        files={"image": ("page.png", create_page_image(), "image/png")},
    )

    assert response.status_code == 200
    response_body = response.json()
    assert response_body["file_name"] == "page.png"
    assert response_body["image_width"] == 320
    assert response_body["image_height"] == 240
    assert response_body["detected_region_count"] == 2
    assert [region["id"] for region in response_body["regions"]] == ["region-1", "region-2"]
    assert all(region["detected_color"] == "yellow" for region in response_body["regions"])
    assert response_body["warnings"] == []


def test_highlight_detection_rejects_unsupported_media_type() -> None:
    response = client.post(
        "/api/v1/images/highlight-detection",
        files={"image": ("page.gif", b"GIF89a", "image/gif")},
    )

    assert response.status_code == 415
    assert response.json() == {
        "error": {
            "code": "unsupported-image-type",
            "message": "Choose a JPEG, PNG, or WebP image.",
        }
    }


def test_highlight_detection_rejects_empty_image() -> None:
    response = client.post(
        "/api/v1/images/highlight-detection",
        files={"image": ("page.png", b"", "image/png")},
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty-image"


def test_highlight_detection_rejects_invalid_image_content() -> None:
    response = client.post(
        "/api/v1/images/highlight-detection",
        files={"image": ("page.png", b"not a png", "image/png")},
    )

    assert response.status_code == 415
    assert response.json()["error"]["code"] == "image-type-mismatch"


def test_highlight_detection_rejects_undecodable_content_with_valid_signature() -> None:
    response = client.post(
        "/api/v1/images/highlight-detection",
        files={"image": ("page.png", b"\x89PNG\r\n\x1a\ninvalid", "image/png")},
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid-image-content"


def test_highlight_detection_rejects_oversized_upload() -> None:
    response = client.post(
        "/api/v1/images/highlight-detection",
        files={"image": ("page.png", b"0" * (MAX_IMAGE_SIZE_BYTES + 1), "image/png")},
    )

    assert response.status_code == 413
    assert response.json()["error"]["code"] == "image-too-large"


def test_highlight_detection_requires_an_image_part() -> None:
    response = client.post("/api/v1/images/highlight-detection")

    assert response.status_code == 422
    assert response.json() == {
        "error": {
            "code": "missing-image",
            "message": "Include one page image in the multipart image field.",
        }
    }
