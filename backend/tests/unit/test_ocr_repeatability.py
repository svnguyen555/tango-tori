"""Verifies the local OCR repeatability diagnostic collects comparable extraction snapshots."""

import cv2
import numpy as np
import pytest

from app.services.ocr import OcrPageResult
from app.tools.ocr_repeatability import run_repeatability_check


class EmptyOcrProvider:
    def recognize(self, image: np.ndarray) -> OcrPageResult:
        return OcrPageResult(blocks=[], warnings=["OCR did not find usable text on the page."])


def test_repeatability_check_returns_one_snapshot_per_requested_run() -> None:
    image = np.full((120, 160, 3), 245, dtype=np.uint8)
    was_encoded, encoded_image = cv2.imencode(".png", image)
    assert was_encoded

    snapshots = run_repeatability_check(encoded_image.tobytes(), EmptyOcrProvider(), runs=2)

    assert len(snapshots) == 2
    assert snapshots[0] == snapshots[1]
    assert snapshots[0]["highlight_detection"]["regions"] == []


def test_repeatability_check_rejects_fewer_than_two_runs() -> None:
    with pytest.raises(ValueError, match="at least two runs"):
        run_repeatability_check(b"image bytes are not read", EmptyOcrProvider(), runs=1)
