"""Verifies the highlighted-text extraction API with a deterministic fake OCR provider."""

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.core.dependencies import get_ocr_provider
from app.main import app
from app.services.highlight_detection import BoundingBox
from app.services.ocr import (
    OcrPageResult,
    OcrPoint,
    OcrProcessingError,
    OcrProviderUnavailableError,
    OcrTextBlock,
    OcrTextUnit,
)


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


def test_text_extraction_returns_full_page_ocr_and_matched_highlight() -> None:
    app.dependency_overrides[get_ocr_provider] = FakeOcrProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", create_page_image(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    assert response_body["detected_region_count"] == 1
    assert response_body["matched_region_count"] == 1
    assert response_body["uncertain_region_count"] == 0
    assert response_body["unmatched_region_count"] == 0
    assert response_body["ocr_blocks"][0]["text"] == "経験"
    assert response_body["region_matches"][0]["candidate_text"] == "経験"
    assert response_body["region_matches"][0]["used_fallback_ocr"] is False
    assert response_body["region_matches"][0]["reading_text"] is None
    assert response_body["region_matches"][0]["alternatives"] == []
    assert response_body["region_matches"][0]["review_reasons"] == []
    assert response_body["region_matches"][0]["status"] == "matched"


def test_text_extraction_preserves_unmatched_highlight() -> None:
    class EmptyOcrProvider:
        def recognize(self, image: np.ndarray) -> OcrPageResult:
            return OcrPageResult(blocks=[], warnings=["OCR did not find usable text on the page."])

    app.dependency_overrides[get_ocr_provider] = EmptyOcrProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", create_page_image(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    assert response_body["unmatched_region_count"] == 1
    assert response_body["region_matches"][0]["status"] == "unmatched"
    assert response_body["region_matches"][0]["candidate_text"] is None
    assert response_body["region_matches"][0]["review_reasons"] == ["unmatched-highlight"]


def test_text_extraction_marks_confident_phrase_outside_highlight_for_review() -> None:
    class BroadPhraseProvider:
        def __init__(self) -> None:
            self.call_count = 0

        def recognize(self, image: np.ndarray) -> OcrPageResult:
            self.call_count += 1
            if self.call_count > 1:
                raise OcrProcessingError("Fallback is intentionally unavailable for this test.")
            box = BoundingBox(0, 40, 240, 28)
            return OcrPageResult(
                blocks=[
                    OcrTextBlock(
                        id="ocr-phrase",
                        text="はうちに泊厭わず",
                        confidence=1.0,
                        bounding_box=box,
                        polygon=(
                            OcrPoint(0, 40),
                            OcrPoint(240, 40),
                            OcrPoint(240, 68),
                            OcrPoint(0, 68),
                        ),
                        orientation="horizontal",
                    )
                ],
                warnings=[],
            )

    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (100, 40), (159, 67), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded

    provider = BroadPhraseProvider()
    app.dependency_overrides[get_ocr_provider] = lambda: provider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", encoded_image.tobytes(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    match = response_body["region_matches"][0]
    assert response_body["matched_region_count"] == 0
    assert response_body["uncertain_region_count"] == 1
    assert match["status"] == "uncertain"
    assert match["candidate_text"] is None
    assert match["confidence"] == 0.775
    assert match["review_reasons"] == [
        "low-ocr-confidence",
        "text-extends-beyond-highlight",
    ]
    assert match["alternatives"] == [
        {
            "text": "はうちに泊厭わず",
            "confidence": 0.775,
            "source": "main-text",
            "ocr_block_ids": ["ocr-phrase"],
        }
    ]


def test_text_extraction_preserves_weak_kana_noise_without_downgrading_main_text() -> None:
    class MainTextWithWeakReadingProvider:
        def recognize(self, image: np.ndarray) -> OcrPageResult:
            main_box = BoundingBox(40, 20, 90, 160)
            weak_reading_box = BoundingBox(115, 35, 30, 100)
            return OcrPageResult(
                blocks=[
                    OcrTextBlock(
                        id="ocr-main",
                        text="反射的に",
                        confidence=0.977,
                        bounding_box=main_box,
                        polygon=(
                            OcrPoint(40, 20),
                            OcrPoint(130, 20),
                            OcrPoint(130, 180),
                            OcrPoint(40, 180),
                        ),
                        orientation="vertical",
                        text_units=(
                            OcrTextUnit(
                                "main-1", "ocr-main", "反", 0.977, BoundingBox(50, 45, 60, 25)
                            ),
                            OcrTextUnit(
                                "main-2", "ocr-main", "射", 0.977, BoundingBox(50, 65, 60, 25)
                            ),
                            OcrTextUnit(
                                "main-3", "ocr-main", "的", 0.977, BoundingBox(50, 85, 60, 25)
                            ),
                        ),
                    ),
                    OcrTextBlock(
                        id="ocr-weak-reading",
                        text="んんで",
                        confidence=0.24,
                        bounding_box=weak_reading_box,
                        polygon=(
                            OcrPoint(115, 35),
                            OcrPoint(145, 35),
                            OcrPoint(145, 135),
                            OcrPoint(115, 135),
                        ),
                        orientation="vertical",
                        text_units=(
                            OcrTextUnit(
                                "weak-reading-1",
                                "ocr-weak-reading",
                                "んんで",
                                0.24,
                                weak_reading_box,
                            ),
                        ),
                    ),
                ],
                warnings=[],
            )

    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 40), (159, 159), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded

    app.dependency_overrides[get_ocr_provider] = MainTextWithWeakReadingProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", encoded_image.tobytes(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    match = response_body["region_matches"][0]
    assert match["status"] == "matched"
    assert match["candidate_text"] == "反射的"
    assert match["reading_text"] is None
    assert [
        (candidate["text"], candidate["confidence"]) for candidate in match["alternatives"]
    ] == [("んんで", 0.236)]
    assert match["alternatives"][0]["source"] == "unknown"
    assert match["review_reasons"] == []
    assert response_body["matched_region_count"] == 1
    assert response_body["uncertain_region_count"] == 0
    assert response_body["warnings"] == []


def test_text_extraction_uses_fallback_crop_for_weak_full_page_result() -> None:
    class FallbackProvider:
        def __init__(self) -> None:
            self.call_count = 0

        def recognize(self, image: np.ndarray) -> OcrPageResult:
            self.call_count += 1
            if self.call_count == 1:
                box = BoundingBox(45, 45, 100, 20)
                return OcrPageResult(
                    blocks=[
                        OcrTextBlock(
                            id="ocr-weak",
                            text="35",
                            confidence=0.419,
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

            yellow_mask = cv2.inRange(
                cv2.cvtColor(image, cv2.COLOR_BGR2HSV),
                np.array([18, 65, 120], dtype=np.uint8),
                np.array([45, 255, 255], dtype=np.uint8),
            )
            yellow_points = cv2.findNonZero(yellow_mask)
            assert yellow_points is not None
            x, y, width, height = cv2.boundingRect(yellow_points)
            box = BoundingBox(x, y, width, height)
            return OcrPageResult(
                blocks=[
                    OcrTextBlock(
                        id="crop-ocr",
                        text="厭わず",
                        confidence=0.94,
                        bounding_box=box,
                        polygon=(
                            OcrPoint(x, y),
                            OcrPoint(x + width, y),
                            OcrPoint(x + width, y + height),
                            OcrPoint(x, y + height),
                        ),
                        orientation="horizontal",
                    )
                ],
                warnings=[],
            )

    provider = FallbackProvider()
    app.dependency_overrides[get_ocr_provider] = lambda: provider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", create_page_image(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    response_body = response.json()
    match = response_body["region_matches"][0]
    assert provider.call_count == 2
    assert response_body["matched_region_count"] == 1
    assert response_body["uncertain_region_count"] == 0
    assert match["status"] == "matched"
    assert match["candidate_text"] == "厭わず"
    assert match["used_fallback_ocr"] is True
    assert [candidate["text"] for candidate in match["alternatives"]] == ["35"]
    assert match["ocr_matches"][0]["ocr_block_id"].startswith("fallback-region-1-")
    assert response_body["warnings"] == []


def test_text_extraction_reports_unavailable_ocr_provider() -> None:
    class UnavailableOcrProvider:
        def recognize(self, image: np.ndarray) -> OcrPageResult:
            raise OcrProviderUnavailableError("Local OCR models are unavailable.")

    app.dependency_overrides[get_ocr_provider] = UnavailableOcrProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", create_page_image(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["error"] == {
        "code": "ocr-provider-unavailable",
        "message": "Local OCR models are unavailable.",
    }


def test_text_extraction_reports_ocr_processing_failure_without_private_details() -> None:
    class FailingOcrProvider:
        def recognize(self, image: np.ndarray) -> OcrPageResult:
            raise OcrProcessingError("Provider-specific private error details.")

    app.dependency_overrides[get_ocr_provider] = FailingOcrProvider
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/images/text-extraction",
                files={"image": ("page.png", create_page_image(), "image/png")},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 500
    assert response.json()["error"] == {
        "code": "ocr-processing-failed",
        "message": "OCR failed while processing the page image.",
    }
