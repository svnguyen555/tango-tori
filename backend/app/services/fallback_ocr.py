"""Retries OCR on expanded highlight crops and maps crop results back to page coordinates."""

from dataclasses import dataclass, replace

import cv2
from numpy.typing import NDArray

from app.services.highlight_detection import BoundingBox, DetectedHighlightRegion
from app.services.ocr import OcrPoint, OcrProvider, OcrTextBlock, OcrTextUnit
from app.services.region_matching import (
    HighlightTextMatch,
    RegionMatchingConfig,
    TextCandidate,
    match_ocr_to_highlights,
)


@dataclass(frozen=True)
class FallbackOcrConfig:
    horizontal_padding_ratio: float = 1.0
    vertical_padding_ratio: float = 0.75
    target_short_side_pixels: int = 640
    maximum_scale: float = 3.0


@dataclass(frozen=True)
class FallbackOcrResult:
    match: HighlightTextMatch
    blocks: list[OcrTextBlock]
    warnings: list[str]


@dataclass(frozen=True)
class _CropTransform:
    x: int
    y: int
    scale: float


def _expanded_crop_box(
    region: DetectedHighlightRegion,
    image_width: int,
    image_height: int,
    config: FallbackOcrConfig,
) -> BoundingBox:
    box = region.bounding_box
    horizontal_padding = round(box.width * config.horizontal_padding_ratio)
    vertical_padding = round(box.height * config.vertical_padding_ratio)
    x = max(0, box.x - horizontal_padding)
    y = max(0, box.y - vertical_padding)
    right = min(image_width, box.x + box.width + horizontal_padding)
    bottom = min(image_height, box.y + box.height + vertical_padding)
    return BoundingBox(x=x, y=y, width=right - x, height=bottom - y)


def _prepare_crop(
    image: NDArray,
    crop_box: BoundingBox,
    config: FallbackOcrConfig,
) -> tuple[NDArray, _CropTransform]:
    crop = image[
        crop_box.y : crop_box.y + crop_box.height,
        crop_box.x : crop_box.x + crop_box.width,
    ]
    short_side = min(crop_box.width, crop_box.height)
    scale = min(
        config.maximum_scale,
        max(1.0, config.target_short_side_pixels / short_side),
    )
    if scale > 1.0:
        crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    return crop, _CropTransform(x=crop_box.x, y=crop_box.y, scale=scale)


def _page_box(box: BoundingBox, transform: _CropTransform) -> BoundingBox:
    return BoundingBox(
        x=max(0, round(box.x / transform.scale) + transform.x),
        y=max(0, round(box.y / transform.scale) + transform.y),
        width=max(1, round(box.width / transform.scale)),
        height=max(1, round(box.height / transform.scale)),
    )


def _page_point(point: OcrPoint, transform: _CropTransform) -> OcrPoint:
    return OcrPoint(
        x=max(0, round(point.x / transform.scale) + transform.x),
        y=max(0, round(point.y / transform.scale) + transform.y),
    )


def _translate_blocks(
    blocks: list[OcrTextBlock],
    region_id: str,
    transform: _CropTransform,
) -> list[OcrTextBlock]:
    translated_blocks = []
    for block_index, block in enumerate(blocks, start=1):
        block_id = f"fallback-{region_id}-{block_index}"
        translated_blocks.append(
            OcrTextBlock(
                id=block_id,
                text=block.text,
                confidence=block.confidence,
                bounding_box=_page_box(block.bounding_box, transform),
                polygon=tuple(_page_point(point, transform) for point in block.polygon),
                orientation=block.orientation,
                text_units=tuple(
                    OcrTextUnit(
                        id=f"{block_id}-unit-{unit_index}",
                        parent_block_id=block_id,
                        text=unit.text,
                        confidence=unit.confidence,
                        bounding_box=_page_box(unit.bounding_box, transform),
                    )
                    for unit_index, unit in enumerate(block.text_units, start=1)
                ),
            )
        )
    return translated_blocks


def _candidate_key(candidate: TextCandidate) -> tuple[str, str, tuple[str, ...]]:
    return (
        candidate.text,
        candidate.source,
        tuple(block.id for block in candidate.blocks),
    )


def _merge_alternatives(
    original: HighlightTextMatch,
    fallback: HighlightTextMatch,
) -> list[TextCandidate]:
    primary_texts = {fallback.candidate_text, fallback.reading_text}
    candidates = [*original.alternatives, *fallback.alternatives]
    unique_candidates: dict[tuple[str, str, tuple[str, ...]], TextCandidate] = {}
    for candidate in candidates:
        if candidate.text not in primary_texts:
            unique_candidates.setdefault(_candidate_key(candidate), candidate)
    return list(unique_candidates.values())


def _match_quality(match: HighlightTextMatch) -> tuple[int, float]:
    status_rank = {"unmatched": 0, "uncertain": 1, "matched": 2}
    return (status_rank[match.status], match.confidence or 0.0)


def retry_highlight_ocr(
    image: NDArray,
    region: DetectedHighlightRegion,
    original_match: HighlightTextMatch,
    ocr_provider: OcrProvider,
    matching_config: RegionMatchingConfig,
    fallback_config: FallbackOcrConfig | None = None,
) -> FallbackOcrResult:
    config = fallback_config or FallbackOcrConfig()
    image_height, image_width = image.shape[:2]
    crop_box = _expanded_crop_box(region, image_width, image_height, config)
    crop, transform = _prepare_crop(image, crop_box, config)
    crop_page = ocr_provider.recognize(crop)
    translated_blocks = _translate_blocks(crop_page.blocks, region.id, transform)
    fallback_match = match_ocr_to_highlights(
        [region],
        translated_blocks,
        matching_config,
    )[0]

    if _match_quality(fallback_match) <= _match_quality(original_match):
        return FallbackOcrResult(
            match=original_match,
            blocks=translated_blocks,
            warnings=crop_page.warnings,
        )

    improved_match = replace(
        fallback_match,
        alternatives=_merge_alternatives(original_match, fallback_match),
        used_fallback_ocr=True,
    )
    return FallbackOcrResult(
        match=improved_match,
        blocks=translated_blocks,
        warnings=crop_page.warnings,
    )
