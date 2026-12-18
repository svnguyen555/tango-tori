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
    saturation_min: int = 65
    value_min: int = 110
    min_region_area_pixels: int = 80
    min_region_area_ratio: float = 0.00008
    morphology_kernel_size: int = 5
    merge_gap_ratio: float = 0.008
    likely_region_area_ratio: float = 0.0004
    likely_short_side_ratio: float = 0.015
    edge_margin_ratio: float = 0.015
    detected_confidence_threshold: float = 0.7
    fragmented_component_warning_count: int = 20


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


@dataclass(frozen=True)
class _CandidateRegion:
    x: int
    y: int
    width: int
    height: int

    @property
    def right(self) -> int:
        return self.x + self.width

    @property
    def bottom(self) -> int:
        return self.y + self.height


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
    if not 0 <= config.min_region_area_ratio <= 1:
        raise ValueError("Minimum region area ratio must be between 0 and 1.")
    if config.morphology_kernel_size < 1 or config.morphology_kernel_size % 2 == 0:
        raise ValueError("Morphology kernel size must be a positive odd number.")
    if not 0 <= config.merge_gap_ratio <= 1:
        raise ValueError("Merge gap ratio must be between 0 and 1.")
    if not 0 < config.likely_region_area_ratio <= 1:
        raise ValueError("Likely region area ratio must be greater than 0 and at most 1.")
    if not 0 < config.likely_short_side_ratio <= 1:
        raise ValueError("Likely short-side ratio must be greater than 0 and at most 1.")
    if not 0 <= config.edge_margin_ratio <= 0.5:
        raise ValueError("Edge margin ratio must be between 0 and 0.5.")
    if not 0 <= config.detected_confidence_threshold <= 1:
        raise ValueError("Detected confidence threshold must be between 0 and 1.")
    if config.fragmented_component_warning_count < 1:
        raise ValueError("Fragment warning count must be positive.")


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


def _axis_overlap(start_a: int, end_a: int, start_b: int, end_b: int) -> int:
    return max(0, min(end_a, end_b) - max(start_a, start_b))


def _axis_gap(start_a: int, end_a: int, start_b: int, end_b: int) -> int:
    if end_a < start_b:
        return start_b - end_a
    if end_b < start_a:
        return start_a - end_b
    return 0


def _should_merge(first: _CandidateRegion, second: _CandidateRegion, max_gap: int) -> bool:
    horizontal_overlap = _axis_overlap(first.x, first.right, second.x, second.right)
    vertical_overlap = _axis_overlap(first.y, first.bottom, second.y, second.bottom)
    horizontal_gap = _axis_gap(first.x, first.right, second.x, second.right)
    vertical_gap = _axis_gap(first.y, first.bottom, second.y, second.bottom)
    minimum_width = min(first.width, second.width)
    minimum_height = min(first.height, second.height)

    shares_horizontal_line = vertical_overlap >= minimum_height * 0.5 and horizontal_gap <= max_gap
    shares_vertical_line = horizontal_overlap >= minimum_width * 0.5 and vertical_gap <= max_gap
    return shares_horizontal_line or shares_vertical_line


def _merge_candidate_regions(
    candidates: list[_CandidateRegion], max_gap: int
) -> list[_CandidateRegion]:
    parent = list(range(len(candidates)))

    def find(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(first_index: int, second_index: int) -> None:
        first_root = find(first_index)
        second_root = find(second_index)
        if first_root != second_root:
            parent[second_root] = first_root

    for first_index, first in enumerate(candidates):
        for second_index in range(first_index + 1, len(candidates)):
            if _should_merge(first, candidates[second_index], max_gap):
                union(first_index, second_index)

    groups: dict[int, list[_CandidateRegion]] = {}
    for index, candidate in enumerate(candidates):
        groups.setdefault(find(index), []).append(candidate)

    merged_candidates = []
    for group in groups.values():
        x = min(candidate.x for candidate in group)
        y = min(candidate.y for candidate in group)
        right = max(candidate.right for candidate in group)
        bottom = max(candidate.bottom for candidate in group)
        merged_candidates.append(_CandidateRegion(x=x, y=y, width=right - x, height=bottom - y))

    return sorted(merged_candidates, key=lambda candidate: (candidate.y, candidate.x))


def _touches_page_edge(
    candidate: _CandidateRegion,
    image_width: int,
    image_height: int,
    edge_margin_ratio: float,
) -> bool:
    horizontal_margin = image_width * edge_margin_ratio
    vertical_margin = image_height * edge_margin_ratio
    return (
        candidate.x <= horizontal_margin
        or candidate.y <= vertical_margin
        or candidate.right >= image_width - horizontal_margin
        or candidate.bottom >= image_height - vertical_margin
    )


def _region_confidence(
    highlighted_pixel_ratio: float,
    area_pixels: int,
    candidate: _CandidateRegion,
    image_width: int,
    image_height: int,
    config: HighlightDetectionConfig,
) -> float:
    image_area = image_width * image_height
    minimum_image_side = min(image_width, image_height)
    density_score = min(1.0, highlighted_pixel_ratio / 0.5)
    area_score = min(1.0, (area_pixels / image_area) / config.likely_region_area_ratio)
    short_side_score = min(
        1.0,
        (min(candidate.width, candidate.height) / minimum_image_side)
        / config.likely_short_side_ratio,
    )
    elongation = max(candidate.width, candidate.height) / min(candidate.width, candidate.height)
    shape_score = min(1.0, elongation / 3.0)
    edge_penalty = (
        0.2
        if _touches_page_edge(
            candidate,
            image_width,
            image_height,
            config.edge_margin_ratio,
        )
        else 0.0
    )
    confidence = (
        (density_score * 0.35)
        + (area_score * 0.3)
        + (short_side_score * 0.2)
        + (shape_score * 0.15)
        - edge_penalty
    )
    return round(max(0.0, min(1.0, confidence)), 3)


def _detection_warnings(
    regions: list[DetectedHighlightRegion],
    raw_component_count: int,
    highlighted_page_ratio: float,
    config: HighlightDetectionConfig,
) -> list[str]:
    warnings: list[str] = []
    if not regions:
        return ["No yellow highlighted regions were detected."]
    if raw_component_count >= config.fragmented_component_warning_count:
        warnings.append(
            "The image produced many small yellow fragments. "
            "Review the detection overlay and image lighting."
        )
    if sum(region.status == "uncertain" for region in regions) > len(regions) / 2:
        warnings.append("Most candidate regions are uncertain and should be reviewed.")
    if highlighted_page_ratio >= 0.2:
        warnings.append(
            "A large portion of the page appears yellow. Warm lighting may be affecting detection."
        )
    return warnings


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
    raw_component_count = component_count - 1
    minimum_region_area = max(
        detection_config.min_region_area_pixels,
        round(image_width * image_height * detection_config.min_region_area_ratio),
    )
    candidate_components: list[_CandidateRegion] = []
    for component_index in range(1, component_count):
        x, y, width, height, area_pixels = component_stats[component_index]
        if int(area_pixels) >= minimum_region_area:
            candidate_components.append(
                _CandidateRegion(x=int(x), y=int(y), width=int(width), height=int(height))
            )

    merge_gap = max(
        detection_config.morphology_kernel_size,
        round(min(image_width, image_height) * detection_config.merge_gap_ratio),
    )
    candidate_components = _merge_candidate_regions(candidate_components, merge_gap)
    regions: list[DetectedHighlightRegion] = []
    for region_index, candidate in enumerate(candidate_components, start=1):
        region_mask = highlight_mask[
            candidate.y : candidate.bottom,
            candidate.x : candidate.right,
        ]
        area_pixels = int(cv2.countNonZero(region_mask))
        bounding_area = candidate.width * candidate.height
        highlighted_pixel_ratio = round(area_pixels / bounding_area, 3)
        confidence = _region_confidence(
            highlighted_pixel_ratio,
            area_pixels,
            candidate,
            image_width,
            image_height,
            detection_config,
        )
        status: Literal["detected", "uncertain"] = (
            "detected"
            if confidence >= detection_config.detected_confidence_threshold
            else "uncertain"
        )
        regions.append(
            DetectedHighlightRegion(
                id=f"region-{region_index}",
                bounding_box=BoundingBox(
                    x=candidate.x,
                    y=candidate.y,
                    width=candidate.width,
                    height=candidate.height,
                ),
                detected_color="yellow",
                confidence=confidence,
                highlighted_pixel_ratio=highlighted_pixel_ratio,
                status=status,
            )
        )

    highlighted_page_ratio = cv2.countNonZero(highlight_mask) / (image_width * image_height)
    warnings = _detection_warnings(
        regions,
        raw_component_count,
        highlighted_page_ratio,
        detection_config,
    )
    return HighlightDetectionResult(
        image_width=image_width,
        image_height=image_height,
        regions=regions,
        warnings=warnings,
    )
