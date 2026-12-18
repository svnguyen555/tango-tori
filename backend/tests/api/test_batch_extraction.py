"""Verifies batch image extraction preserves order, source IDs, and partial failures."""

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.core.dependencies import get_ocr_provider
from app.main import app
from app.services.highlight_detection import BoundingBox
from app.services.ocr import OcrPageResult, OcrPoint, OcrTextBlock


class FakeOcrProvider:
    def recognize(self, image: np.ndarray) -> OcrPageResult:
        box = BoundingBox(45, 45, 100, 20)
        return OcrPageResult(
            blocks=[
                OcrTextBlock(
                    id="ocr-1",
                    text="経験",
                    confidence=0.96,
                    bounding_box=box,
                    polygon=(
                        OcrPoint(45, 45),
                        OcrPoint(145, 45),
                        OcrPoint(145, 65),
                        OcrPoint(45, 65),
                    ),
                    orientation="horizontal",
                )
            ],
            warnings=[],
        )


def create_page_image() -> bytes:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 40), (159, 67), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    return encoded_image.tobytes()


def test_batch_extraction_reports_per_image_results_in_submission_order() -> None:
    app.dependency_overrides[get_ocr_provider] = FakeOcrProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/batches/text-extractions",
                files=[
                    ("image_ids", (None, "image-one")),
                    ("image_ids", (None, "image-two")),
                    ("images", ("first-page.png", create_page_image(), "image/png")),
                    ("images", ("second-page.png", create_page_image(), "image/png")),
                ],
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    assert response_body["summary"] == {
        "image_count": 2,
        "completed_image_count": 2,
        "needs_review_image_count": 0,
        "failed_image_count": 0,
        "detected_region_count": 2,
        "extracted_word_count": 2,
        "uncertain_region_count": 0,
        "unmatched_region_count": 0,
    }
    assert [image["image_id"] for image in response_body["images"]] == [
        "image-one",
        "image-two",
    ]
    assert [image["order"] for image in response_body["images"]] == [1, 2]
    candidate_texts = [
        image["extraction"]["region_matches"][0]["candidate_text"]
        for image in response_body["images"]
    ]
    assert candidate_texts == [
        "経験",
        "経験",
    ]


def test_batch_extraction_preserves_valid_result_when_another_image_is_invalid() -> None:
    app.dependency_overrides[get_ocr_provider] = FakeOcrProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/batches/text-extractions",
                files=[
                    ("image_ids", (None, "image-invalid")),
                    ("image_ids", (None, "image-valid")),
                    ("images", ("notes.txt", b"not an image", "text/plain")),
                    ("images", ("valid-page.png", create_page_image(), "image/png")),
                ],
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    assert response_body["summary"]["failed_image_count"] == 1
    assert response_body["summary"]["completed_image_count"] == 1
    assert response_body["summary"]["extracted_word_count"] == 1
    assert response_body["images"][0] == {
        "image_id": "image-invalid",
        "file_name": "notes.txt",
        "order": 1,
        "status": "failed",
        "error": {
            "code": "unsupported-image-type",
            "message": "Choose a JPEG, PNG, or WebP image.",
        },
    }
    assert response_body["images"][1]["image_id"] == "image-valid"
    assert response_body["images"][1]["order"] == 2
    assert response_body["images"][1]["status"] == "completed"


def test_batch_extraction_rejects_duplicate_image_ids() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/batches/text-extractions",
            files=[
                ("image_ids", (None, "image-one")),
                ("image_ids", (None, "image-one")),
                ("images", ("first-page.png", create_page_image(), "image/png")),
                ("images", ("second-page.png", create_page_image(), "image/png")),
            ],
        )

    assert response.status_code == 422
    assert response.json()["error"] == {
        "code": "duplicate-image-id",
        "message": "Each submitted page image must have a unique image ID.",
    }
