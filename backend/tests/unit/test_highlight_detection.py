"""Verifies yellow highlight detection with small synthetic page images."""

import cv2
import numpy as np
import pytest

from app.services.highlight_detection import (
    HighlightDetectionConfig,
    ImageDecodingError,
    detect_highlighted_regions,
)


def create_encoded_page(highlight_boxes: list[tuple[int, int, int, int]]) -> bytes:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    for x, y, width, height in highlight_boxes:
        cv2.rectangle(image, (x, y), (x + width - 1, y + height - 1), (0, 255, 255), -1)

    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    return encoded_image.tobytes()


def test_no_highlights_returns_warning_without_regions() -> None:
    result = detect_highlighted_regions(create_encoded_page([]))

    assert result.regions == []
    assert result.warnings == ["No yellow highlighted regions were detected."]


def test_one_highlight_returns_bounding_box_and_detection_metadata() -> None:
    result = detect_highlighted_regions(create_encoded_page([(40, 60, 120, 28)]))

    assert len(result.regions) == 1
    region = result.regions[0]
    assert region.bounding_box.x == pytest.approx(40, abs=2)
    assert region.bounding_box.y == pytest.approx(60, abs=2)
    assert region.bounding_box.width == pytest.approx(120, abs=4)
    assert region.bounding_box.height == pytest.approx(28, abs=4)
    assert region.detected_color == "yellow"
    assert region.status == "detected"
    assert region.confidence > 0.8


def test_multiple_highlights_are_returned_in_page_order() -> None:
    result = detect_highlighted_regions(
        create_encoded_page([(170, 150, 90, 24), (30, 35, 100, 25)])
    )

    assert [region.id for region in result.regions] == ["region-1", "region-2"]
    assert [region.bounding_box.y for region in result.regions] == pytest.approx([35, 150], abs=2)


def test_tiny_color_noise_is_removed_without_hiding_real_region() -> None:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 60), (159, 87), (0, 255, 255), -1)
    image[10, 10] = (0, 255, 255)
    image[190:192, 280:282] = (0, 255, 255)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded

    result = detect_highlighted_regions(encoded_image.tobytes())

    assert len(result.regions) == 1
    assert result.regions[0].bounding_box.x == pytest.approx(40, abs=2)


def test_high_resolution_character_sized_artifacts_are_filtered() -> None:
    image = np.full((1600, 1200, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (250, 400), (749, 479), (0, 255, 255), -1)
    for artifact_index in range(18):
        x = 40 + (artifact_index % 6) * 170
        y = 60 + (artifact_index // 6) * 120
        cv2.rectangle(image, (x, y), (x + 10, y + 10), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded

    result = detect_highlighted_regions(encoded_image.tobytes())

    assert len(result.regions) == 1
    assert result.regions[0].bounding_box.x == pytest.approx(250, abs=2)


def test_nearby_highlight_fragments_are_merged() -> None:
    image = np.full((400, 600, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (100, 150), (219, 189), (0, 255, 255), -1)
    cv2.rectangle(image, (230, 150), (349, 189), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    config = HighlightDetectionConfig(merge_gap_ratio=0.03)

    result = detect_highlighted_regions(encoded_image.tobytes(), config)

    assert len(result.regions) == 1
    assert result.regions[0].bounding_box.width == pytest.approx(250, abs=4)


def test_fragmented_yellow_mask_returns_review_warning() -> None:
    image = np.full((800, 800, 3), 245, dtype=np.uint8)
    for artifact_index in range(24):
        x = 40 + (artifact_index % 6) * 120
        y = 50 + (artifact_index // 6) * 150
        cv2.rectangle(image, (x, y), (x + 12, y + 12), (0, 255, 255), -1)
    cv2.rectangle(image, (180, 690), (619, 739), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded

    result = detect_highlighted_regions(encoded_image.tobytes())

    assert len(result.regions) == 25
    assert any("many small yellow fragments" in warning for warning in result.warnings)


def test_uncertain_candidate_region_is_retained() -> None:
    config = HighlightDetectionConfig(
        likely_region_area_ratio=0.1,
        likely_short_side_ratio=0.1,
        detected_confidence_threshold=0.9,
    )

    result = detect_highlighted_regions(create_encoded_page([(40, 60, 45, 12)]), config)

    assert len(result.regions) == 1
    assert result.regions[0].status == "uncertain"


def test_invalid_bytes_raise_decoding_error() -> None:
    with pytest.raises(ImageDecodingError):
        detect_highlighted_regions(b"not an image")
