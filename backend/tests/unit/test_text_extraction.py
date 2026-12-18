"""Verifies collaboration between highlight detection, OCR, and region matching."""

import cv2
import numpy as np

from app.services.fallback_ocr import FallbackOcrConfig
from app.services.highlight_detection import BoundingBox
from app.services.ocr import OcrPageResult, OcrPoint, OcrProcessingError, OcrTextBlock
from app.services.region_matching import RegionMatchingConfig
from app.services.text_extraction import extract_highlighted_text


class RecordingOcrProvider:
    def __init__(self) -> None:
        self.received_shape: tuple[int, ...] | None = None
        self.call_count = 0

    def recognize(self, image: np.ndarray) -> OcrPageResult:
        self.call_count += 1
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
    assert provider.call_count == 1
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


class CropFallbackOcrProvider:
    def __init__(self, should_fail_fallback: bool = False) -> None:
        self.call_count = 0
        self.should_fail_fallback = should_fail_fallback

    def recognize(self, image: np.ndarray) -> OcrPageResult:
        self.call_count += 1
        if self.call_count == 1:
            weak_box = BoundingBox(45, 65, 100, 20)
            return OcrPageResult(
                blocks=[
                    OcrTextBlock(
                        id="ocr-weak",
                        text="35",
                        confidence=0.419,
                        bounding_box=weak_box,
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
        if self.should_fail_fallback:
            raise OcrProcessingError("Fallback provider failure.")

        crop_height, crop_width = image.shape[:2]
        crop_box = BoundingBox(0, 0, crop_width, crop_height)
        return OcrPageResult(
            blocks=[
                OcrTextBlock(
                    id="crop-ocr-1",
                    text="厭わず",
                    confidence=0.94,
                    bounding_box=crop_box,
                    polygon=(
                        OcrPoint(0, 0),
                        OcrPoint(crop_width, 0),
                        OcrPoint(crop_width, crop_height),
                        OcrPoint(0, crop_height),
                    ),
                    orientation="horizontal",
                )
            ],
            warnings=[],
        )


def test_extraction_uses_crop_fallback_for_unresolved_highlight() -> None:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 60), (159, 87), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    provider = CropFallbackOcrProvider()

    result = extract_highlighted_text(
        encoded_image.tobytes(),
        provider,
        fallback_config=FallbackOcrConfig(
            horizontal_padding_ratio=0,
            vertical_padding_ratio=0,
            target_short_side_pixels=1,
            maximum_scale=1,
        ),
    )

    match = result.region_matches[0]
    assert provider.call_count == 2
    assert match.status == "matched"
    assert match.candidate_text == "厭わず"
    assert match.used_fallback_ocr is True
    assert [candidate.text for candidate in match.alternatives] == ["35"]
    fallback_block = next(
        block for block in result.ocr_page.blocks if block.id.startswith("fallback-")
    )
    assert fallback_block.bounding_box == match.highlight_region.bounding_box
    assert match.ocr_matches[0].block.id == fallback_block.id
    assert result.warnings == []


def test_extraction_preserves_uncertain_match_when_fallback_ocr_fails() -> None:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 60), (159, 87), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    provider = CropFallbackOcrProvider(should_fail_fallback=True)

    result = extract_highlighted_text(encoded_image.tobytes(), provider)

    match = result.region_matches[0]
    assert provider.call_count == 2
    assert match.status == "uncertain"
    assert match.candidate_text is None
    assert match.used_fallback_ocr is False
    assert result.warnings == [
        "Fallback OCR could not process highlighted region region-1.",
        "1 highlighted region(s) need OCR review.",
    ]
