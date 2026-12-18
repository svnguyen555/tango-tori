"""Detects physical yellow highlighter marks in an image using OpenCV."""

from dataclasses import dataclass
from typing import Literal

import cv2
import numpy as np
from numpy.typing import NDArray

from app.services.image_validation import validate_image_dimensions


@dataclass(frozen=True)
class HighlightDetectionConfig:
    hue_min: int = 18
    hue_max: int = 42
    saturation_min: int = 45
    value_min: int = 110
    min_region_area_pixels: int = 80
    morphology_kernel_size: int = 5
    detected_confidence_threshold: float = 0.35


@dataclass(frozen=True)
class BoundingBox:
    x: int
    y: int
    width: int
    height: int


@dataclass(frozen=True)
class DetectedHighlightRegion:
    id: str
    bounding_box: BoundingBox
    detected_color: str
    confidence: float
    highlighted_pixel_ratio: float
    status: Literal["detected", "uncertain"]


@dataclass(frozen=True)
class HighlightDetectionResult:
    image_width: int
    image_height: int
    regions: list[DetectedHighlightRegion]
    warnings: list[str]


class ImageDecodingError(Exception):
    """Raised when OpenCV cannot decode uploaded bytes as an image."""


def decode_image(image_bytes: bytes) -> NDArray[np.uint8]:
    encoded_image = np.frombuffer(image_bytes, dtype=np.uint8)
    decoded_image = cv2.imdecode(encoded_image, cv2.IMREAD_COLOR)
    if decoded_image is None:
        raise ImageDecodingError("The uploaded file could not be decoded as an image.")

    height, width = decoded_image.shape[:2]
    validate_image_dimensions(width, height)
    return decoded_image


def _validate_config(config: HighlightDetectionConfig) -> None:
    if not 0 <= config.hue_min <= config.hue_max <= 179:
        raise ValueError("Highlight hue values must be ordered within OpenCV's 0-179 range.")
    if not 0 <= config.saturation_min <= 255 or not 0 <= config.value_min <= 255:
        raise ValueError("Highlight saturation and value limits must be between 0 and 255.")
    if config.min_region_area_pixels < 1:
        raise ValueError("Minimum region area must be positive.")
    if config.morphology_kernel_size < 1 or config.morphology_kernel_size % 2 == 0:
        raise ValueError("Morphology kernel size must be a positive odd number.")


def _create_highlight_mask(
    image: NDArray[np.uint8], config: HighlightDetectionConfig
) -> NDArray[np.uint8]:
    hsv_image = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    lower_bound = np.array(
        [config.hue_min, config.saturation_min, config.value_min], dtype=np.uint8
    )
    upper_bound = np.array([config.hue_max, 255, 255], dtype=np.uint8)
    raw_mask = cv2.inRange(hsv_image, lower_bound, upper_bound)

    kernel = cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE,
        (config.morphology_kernel_size, config.morphology_kernel_size),
    )
    opened_mask = cv2.morphologyEx(raw_mask, cv2.MORPH_OPEN, kernel)
    return cv2.morphologyEx(opened_mask, cv2.MORPH_CLOSE, kernel)


def _region_confidence(highlighted_pixel_ratio: float, area_pixels: int) -> float:
    density_score = min(1.0, highlighted_pixel_ratio / 0.65)
    area_score = min(1.0, area_pixels / 1_000)
    return round((density_score * 0.8) + (area_score * 0.2), 3)


def detect_highlighted_regions(
    image_bytes: bytes,
    config: HighlightDetectionConfig | None = None,
) -> HighlightDetectionResult:
    detection_config = config or HighlightDetectionConfig()
    _validate_config(detection_config)
    image = decode_image(image_bytes)
    image_height, image_width = image.shape[:2]
    highlight_mask = _create_highlight_mask(image, detection_config)

    component_count, _, component_stats, _ = cv2.connectedComponentsWithStats(
        highlight_mask, connectivity=8
    )
    candidate_components: list[tuple[int, int, int, int, int]] = []
    for component_index in range(1, component_count):
        x, y, width, height, area_pixels = component_stats[component_index]
        if int(area_pixels) >= detection_config.min_region_area_pixels:
            candidate_components.append((int(x), int(y), int(width), int(height), int(area_pixels)))

    candidate_components.sort(key=lambda component: (component[1], component[0]))
    regions: list[DetectedHighlightRegion] = []
    for region_index, (x, y, width, height, area_pixels) in enumerate(
        candidate_components, start=1
    ):
        bounding_area = width * height
        highlighted_pixel_ratio = round(area_pixels / bounding_area, 3)
        confidence = _region_confidence(highlighted_pixel_ratio, area_pixels)
        status: Literal["detected", "uncertain"] = (
            "detected"
            if confidence >= detection_config.detected_confidence_threshold
            else "uncertain"
        )
        regions.append(
            DetectedHighlightRegion(
                id=f"region-{region_index}",
                bounding_box=BoundingBox(x=x, y=y, width=width, height=height),
                detected_color="yellow",
                confidence=confidence,
                highlighted_pixel_ratio=highlighted_pixel_ratio,
                status=status,
            )
        )

    warnings = [] if regions else ["No yellow highlighted regions were detected."]
    return HighlightDetectionResult(
        image_width=image_width,
        image_height=image_height,
        regions=regions,
        warnings=warnings,
    )
