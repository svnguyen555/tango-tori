"""Verifies that the local debug overlay renders highlight review boxes."""

import cv2
import numpy as np

from app.services.highlight_detection import detect_highlighted_regions
from app.tools.highlight_overlay import draw_detection_overlay


def test_detection_overlay_preserves_dimensions_and_draws_review_boxes() -> None:
    image = np.full((240, 320, 3), 245, dtype=np.uint8)
    cv2.rectangle(image, (40, 60), (159, 87), (0, 255, 255), -1)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded
    image_bytes = encoded_image.tobytes()
    detection_result = detect_highlighted_regions(image_bytes)

    overlay = draw_detection_overlay(image_bytes, detection_result)

    assert overlay.shape == image.shape
    assert not np.array_equal(overlay, image)
