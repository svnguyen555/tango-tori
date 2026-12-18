"""Runs highlight detection, full-page OCR, and spatial text matching for one image."""

from dataclasses import dataclass

from app.services.highlight_detection import (
    HighlightDetectionConfig,
    HighlightDetectionResult,
    decode_image,
    detect_highlighted_regions,
)
from app.services.ocr import OcrPageResult, OcrProvider
from app.services.region_matching import (
    HighlightTextMatch,
    RegionMatchingConfig,
    match_ocr_to_highlights,
)


@dataclass(frozen=True)
class TextExtractionResult:
    highlight_detection: HighlightDetectionResult
    ocr_page: OcrPageResult
    region_matches: list[HighlightTextMatch]
    warnings: list[str]


def extract_highlighted_text(
    image_bytes: bytes,
    ocr_provider: OcrProvider,
    highlight_config: HighlightDetectionConfig | None = None,
    matching_config: RegionMatchingConfig | None = None,
) -> TextExtractionResult:
    highlight_detection = detect_highlighted_regions(image_bytes, highlight_config)
    image = decode_image(image_bytes)
    ocr_page = ocr_provider.recognize(image)
    region_matches = match_ocr_to_highlights(
        highlight_detection.regions,
        ocr_page.blocks,
        matching_config,
    )
    unmatched_count = sum(match.status == "unmatched" for match in region_matches)
    uncertain_count = sum(match.status == "uncertain" for match in region_matches)
    warnings = [*highlight_detection.warnings, *ocr_page.warnings]
    if unmatched_count:
        warnings.append(
            f"OCR could not match usable text to {unmatched_count} highlighted region(s)."
        )
    if uncertain_count:
        warnings.append(f"{uncertain_count} highlighted region(s) need OCR review.")
    return TextExtractionResult(
        highlight_detection=highlight_detection,
        ocr_page=ocr_page,
        region_matches=region_matches,
        warnings=warnings,
    )
