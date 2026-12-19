"""Runs highlight detection, full-page OCR, and spatial text matching for one image."""

from dataclasses import dataclass, replace

from app.services.fallback_ocr import FallbackOcrConfig, retry_highlight_ocr
from app.services.highlight_detection import (
    HighlightDetectionConfig,
    HighlightDetectionResult,
    decode_image,
    detect_highlighted_regions,
)
from app.services.ocr import OcrPageResult, OcrProcessingError, OcrProvider
from app.services.region_matching import (
    HighlightTextMatch,
    RegionMatchingConfig,
    match_ocr_to_highlights,
)
from app.services.sentence_context import extract_sentence_contexts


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
    fallback_config: FallbackOcrConfig | None = None,
) -> TextExtractionResult:
    highlight_detection = detect_highlighted_regions(image_bytes, highlight_config)
    image = decode_image(image_bytes)
    ocr_page = ocr_provider.recognize(image)
    active_matching_config = matching_config or RegionMatchingConfig()
    region_matches = match_ocr_to_highlights(
        highlight_detection.regions,
        ocr_page.blocks,
        active_matching_config,
    )
    fallback_warnings = []
    for match_index, match in enumerate(region_matches):
        if match.status == "matched":
            continue
        try:
            fallback_result = retry_highlight_ocr(
                image,
                match.highlight_region,
                match,
                ocr_provider,
                active_matching_config,
                fallback_config,
                highlight_detection.regions,
            )
        except OcrProcessingError:
            fallback_warnings.append(
                f"Fallback OCR could not process highlighted region {match.highlight_region.id}."
            )
            continue
        region_matches[match_index] = fallback_result.match
        if fallback_result.match.used_fallback_ocr:
            ocr_page.blocks.extend(fallback_result.blocks)
        fallback_warnings.extend(fallback_result.warnings)
    sentence_contexts = extract_sentence_contexts(ocr_page.blocks, region_matches)
    region_matches = [
        replace(match, sentence_context=context)
        for match, context in zip(region_matches, sentence_contexts, strict=True)
    ]
    unmatched_count = sum(match.status == "unmatched" for match in region_matches)
    uncertain_count = sum(match.status == "uncertain" for match in region_matches)
    warnings = [*highlight_detection.warnings, *ocr_page.warnings, *fallback_warnings]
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
