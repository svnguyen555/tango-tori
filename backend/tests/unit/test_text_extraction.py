"""Verifies collaboration between highlight detection, OCR, and region matching."""

import cv2
import numpy as np

from app.services.highlight_detection import BoundingBox
from app.services.ocr import OcrPageResult, OcrPoint, OcrTextBlock
from app.services.region_matching import RegionMatchingConfig
from app.services.text_extraction import extract_highlighted_text


class RecordingOcrProvider:
    def __init__(self) -> None:
        self.received_shape: tuple[int, ...] | None = None

    def recognize(self, image: np.ndarray) -> OcrPageResult:
        self.received_shape = image.shape
        box = BoundingBox(45, 65, 100, 20)
        return OcrPageResult(
            blocks=[
                OcrTextBlock(
                    id="ocr-1",
                    text="経験",
                    confidence=0.96,
                    bounding_box=box,
                    polygon=(
                        OcrPoint(45, 65),
                        OcrPoint(145, 65),
                        OcrPoint(145, 85),
                        OcrPoint(45, 85),
                    ),
                    orientation="horizontal",
                )
            ],
            warnings=[],
        )


def test_extraction_sends_complete_page_to_ocr_and_matches_text() -> None:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 60), (159, 87), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    provider = RecordingOcrProvider()

    result = extract_highlighted_text(encoded_image.tobytes(), provider)

    assert provider.received_shape == (240, 320, 3)
    assert result.region_matches[0].status == "matched"
    assert result.region_matches[0].candidate_text == "経験"


def test_extraction_warns_when_low_confidence_text_needs_review() -> None:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 60), (159, 87), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    provider = RecordingOcrProvider()

    result = extract_highlighted_text(
        encoded_image.tobytes(),
        provider,
        matching_config=RegionMatchingConfig(confident_text_score=0.99),
    )

    assert result.region_matches[0].status == "uncertain"
    assert result.region_matches[0].candidate_text is None
    assert result.warnings[-1] == "1 highlighted region(s) need OCR review."
