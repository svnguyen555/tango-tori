"""Matches full-page OCR text units to highlights and ranks Japanese text candidates."""

from dataclasses import dataclass
from typing import Literal

from app.services.highlight_detection import BoundingBox, DetectedHighlightRegion
from app.services.ocr import OcrTextBlock, OcrTextUnit

CandidateSource = Literal["main-text", "possible-reading", "unknown"]
CONTAINMENT_CONFIDENCE_WEIGHT = 0.3
ReviewReason = Literal[
    "low-ocr-confidence",
    "text-extends-beyond-highlight",
    "possible-furigana-only",
    "ambiguous-candidates",
    "unmatched-highlight",
    "uncertain-highlight-detection",
]


@dataclass(frozen=True)
class RegionMatchingConfig:
    minimum_overlap: float = 0.2
    minimum_confirmed_unit_overlap: float = 0.75
    confident_overlap: float = 0.45
    confident_text_score: float = 0.75
    maximum_text_outside_highlight: float = 0.5


@dataclass(frozen=True)
class MatchedOcrBlock:
    block: OcrTextBlock
    overlap_ratio: float


@dataclass(frozen=True)
class TextCandidate:
    text: str
    confidence: float
    extraction_confidence: float
    source: CandidateSource
    blocks: tuple[OcrTextBlock, ...]
    overlap_ratio: float


@dataclass(frozen=True)
class HighlightTextMatch:
    highlight_region: DetectedHighlightRegion
    status: Literal["matched", "uncertain", "unmatched"]
    candidate_text: str | None
    reading_text: str | None
    alternatives: list[TextCandidate]
    review_reasons: list[ReviewReason]
    ocr_matches: list[MatchedOcrBlock]
    confidence: float | None
    used_fallback_ocr: bool = False
    sentence_context: object | None = None


@dataclass(frozen=True)
class _UnitMatch:
    unit: OcrTextUnit
    block: OcrTextBlock
    overlap_ratio: float


def _intersection_area(first: BoundingBox, second: BoundingBox) -> int:
    overlap_width = max(
        0,
        min(first.x + first.width, second.x + second.width) - max(first.x, second.x),
    )
    overlap_height = max(
        0,
        min(first.y + first.height, second.y + second.height) - max(first.y, second.y),
    )
    return overlap_width * overlap_height


def _overlap_ratio(highlight: BoundingBox, text_box: BoundingBox) -> float:
    text_area = text_box.width * text_box.height
    return _intersection_area(highlight, text_box) / text_area


def _extraction_confidence(ocr_confidence: float, overlap_ratio: float) -> float:
    containment_adjustment = (1 - CONTAINMENT_CONFIDENCE_WEIGHT) + (
        CONTAINMENT_CONFIDENCE_WEIGHT * overlap_ratio
    )
    return round(ocr_confidence * containment_adjustment, 3)


def _contains_kanji(text: str) -> bool:
    return any("\u3400" <= character <= "\u9fff" for character in text)


def _is_kana_only(text: str) -> bool:
    meaningful_characters = [character for character in text if not character.isspace()]
    return bool(meaningful_characters) and all(
        "\u3040" <= character <= "\u30ff" or character == "ー"
        for character in meaningful_characters
    )


def _reading_order_key(unit_match: _UnitMatch) -> tuple[int, int, int]:
    box = unit_match.unit.bounding_box
    if unit_match.block.orientation == "vertical":
        return (1, -box.x, box.y)
    return (0, box.y, box.x)


def _block_order_key(block: OcrTextBlock) -> tuple[int, int, int]:
    box = block.bounding_box
    if block.orientation == "vertical":
        return (1, -box.x, box.y)
    return (0, box.y, box.x)


def _fallback_unit(block: OcrTextBlock) -> OcrTextUnit:
    return OcrTextUnit(
        id=f"{block.id}-unit-1",
        parent_block_id=block.id,
        text=block.text,
        confidence=block.confidence,
        bounding_box=block.bounding_box,
    )


def _matched_units(
    highlight: DetectedHighlightRegion,
    blocks: list[OcrTextBlock],
    minimum_overlap: float,
) -> list[_UnitMatch]:
    matches = []
    for block in blocks:
        units = block.text_units or (_fallback_unit(block),)
        for unit in units:
            overlap_ratio = _overlap_ratio(highlight.bounding_box, unit.bounding_box)
            if overlap_ratio >= minimum_overlap:
                matches.append(
                    _UnitMatch(
                        unit=unit,
                        block=block,
                        overlap_ratio=round(overlap_ratio, 3),
                    )
                )
    return sorted(matches, key=_reading_order_key)


def _confirmed_unit_matches(
    unit_matches: list[_UnitMatch],
    minimum_confirmed_unit_overlap: float,
) -> list[_UnitMatch]:
    """Keep only OCR units sufficiently contained by the detected highlight."""
    return [
        unit_match
        for unit_match in unit_matches
        if unit_match.overlap_ratio >= minimum_confirmed_unit_overlap
    ]


def _has_unconfirmed_trailing_unit(
    unit_matches: list[_UnitMatch],
    confirmed_unit_matches: list[_UnitMatch],
) -> bool:
    """Return whether confirmed text stops before another overlapping unit in its OCR block."""
    confirmed_unit_ids = {unit_match.unit.id for unit_match in confirmed_unit_matches}
    matches_by_block: dict[str, list[_UnitMatch]] = {}
    for unit_match in unit_matches:
        matches_by_block.setdefault(unit_match.block.id, []).append(unit_match)

    for block_matches in matches_by_block.values():
        ordered_matches = sorted(block_matches, key=_reading_order_key)
        confirmed_indexes = [
            index
            for index, unit_match in enumerate(ordered_matches)
            if unit_match.unit.id in confirmed_unit_ids
        ]
        if not confirmed_indexes:
            continue
        final_confirmed_index = max(confirmed_indexes)
        if any(
            unit_match.unit.id not in confirmed_unit_ids and len(unit_match.unit.text.strip()) > 1
            for unit_match in ordered_matches[final_confirmed_index + 1 :]
        ):
            return True
    return False


def _boxes_touch_or_overlap(first: BoundingBox, second: BoundingBox) -> bool:
    return (
        first.x <= second.x + second.width
        and second.x <= first.x + first.width
        and first.y <= second.y + second.height
        and second.y <= first.y + first.height
    )


def _center_distance_squared(first: BoundingBox, second: BoundingBox) -> int:
    first_center_x = first.x * 2 + first.width
    first_center_y = first.y * 2 + first.height
    second_center_x = second.x * 2 + second.width
    second_center_y = second.y * 2 + second.height
    return (first_center_x - second_center_x) ** 2 + (first_center_y - second_center_y) ** 2


def _assign_units_to_separated_highlights(
    highlights: list[DetectedHighlightRegion],
    matches_by_highlight: list[list[_UnitMatch]],
) -> tuple[list[list[_UnitMatch]], list[list[_UnitMatch]]]:
    candidates_by_unit_id: dict[str, list[tuple[int, _UnitMatch]]] = {}
    for highlight_index, unit_matches in enumerate(matches_by_highlight):
        for unit_match in unit_matches:
            candidates_by_unit_id.setdefault(unit_match.unit.id, []).append(
                (highlight_index, unit_match)
            )

    assigned_unit_ids: list[set[str]] = [set() for _ in highlights]
    displaced_unit_ids: list[set[str]] = [set() for _ in highlights]
    for candidates in candidates_by_unit_id.values():
        if len(candidates) == 1:
            assigned_unit_ids[candidates[0][0]].add(candidates[0][1].unit.id)
            continue
        candidate_highlights = [highlights[index] for index, _ in candidates]
        if any(
            _boxes_touch_or_overlap(first.bounding_box, second.bounding_box)
            for candidate_index, first in enumerate(candidate_highlights)
            for second in candidate_highlights[candidate_index + 1 :]
        ):
            for highlight_index, unit_match in candidates:
                assigned_unit_ids[highlight_index].add(unit_match.unit.id)
            continue
        highlight_index, unit_match = max(
            candidates,
            key=lambda candidate: (
                candidate[1].overlap_ratio,
                -_center_distance_squared(
                    candidate[1].unit.bounding_box,
                    highlights[candidate[0]].bounding_box,
                ),
                -candidate[0],
            ),
        )
        assigned_unit_ids[highlight_index].add(unit_match.unit.id)
        for displaced_highlight_index, displaced_unit_match in candidates:
            if displaced_highlight_index != highlight_index:
                displaced_unit_ids[displaced_highlight_index].add(displaced_unit_match.unit.id)

    owned_matches = [
        [
            unit_match
            for unit_match in unit_matches
            if unit_match.unit.id in assigned_unit_ids[index]
        ]
        for index, unit_matches in enumerate(matches_by_highlight)
    ]
    displaced_matches = [
        [
            unit_match
            for unit_match in unit_matches
            if unit_match.unit.id in displaced_unit_ids[index]
        ]
        for index, unit_matches in enumerate(matches_by_highlight)
    ]
    return owned_matches, displaced_matches


def _candidate_from_units(unit_matches: list[_UnitMatch]) -> TextCandidate:
    text = "".join(unit_match.unit.text for unit_match in unit_matches).strip()
    confidence = round(
        sum(unit_match.unit.confidence * unit_match.overlap_ratio for unit_match in unit_matches)
        / sum(unit_match.overlap_ratio for unit_match in unit_matches),
        3,
    )
    overlap_ratio = round(
        sum(unit_match.overlap_ratio for unit_match in unit_matches) / len(unit_matches),
        3,
    )
    blocks = tuple(
        sorted(
            {unit_match.block.id: unit_match.block for unit_match in unit_matches}.values(),
            key=_block_order_key,
        )
    )
    source: CandidateSource = "main-text" if _contains_kanji(text) else "unknown"
    return TextCandidate(
        text=text,
        confidence=confidence,
        extraction_confidence=_extraction_confidence(confidence, overlap_ratio),
        source=source,
        blocks=blocks,
        overlap_ratio=overlap_ratio,
    )


def _group_candidates(
    unit_matches: list[_UnitMatch],
    confident_text_score: float,
) -> list[TextCandidate]:
    matches_by_block: dict[str, list[_UnitMatch]] = {}
    for unit_match in unit_matches:
        matches_by_block.setdefault(unit_match.block.id, []).append(unit_match)

    candidates = [
        _candidate_from_units(sorted(matches, key=_reading_order_key))
        for matches in matches_by_block.values()
    ]
    main_candidates = [candidate for candidate in candidates if candidate.source == "main-text"]
    if not main_candidates:
        return candidates

    main_block_width = max(
        block.bounding_box.width for candidate in main_candidates for block in candidate.blocks
    )
    classified_candidates = []
    for candidate in candidates:
        candidate_width = max(block.bounding_box.width for block in candidate.blocks)
        is_smaller_kana = (
            _is_kana_only(candidate.text) and candidate_width <= main_block_width * 0.6
        )
        is_plausible_reading = is_smaller_kana and candidate.confidence >= confident_text_score
        classified_candidates.append(
            TextCandidate(
                text=candidate.text,
                confidence=candidate.confidence,
                extraction_confidence=candidate.extraction_confidence,
                source="possible-reading" if is_plausible_reading else candidate.source,
                blocks=candidate.blocks,
                overlap_ratio=candidate.overlap_ratio,
            )
        )
    return classified_candidates


def _combine_main_candidates(candidates: list[TextCandidate]) -> TextCandidate | None:
    main_candidates = [candidate for candidate in candidates if candidate.source == "main-text"]
    if not main_candidates:
        return None
    ordered_candidates = sorted(
        main_candidates,
        key=lambda candidate: _block_order_key(candidate.blocks[0]),
    )
    return TextCandidate(
        text="".join(candidate.text for candidate in ordered_candidates),
        confidence=round(
            sum(candidate.confidence * candidate.overlap_ratio for candidate in ordered_candidates)
            / sum(candidate.overlap_ratio for candidate in ordered_candidates),
            3,
        ),
        extraction_confidence=round(
            sum(
                candidate.extraction_confidence * candidate.overlap_ratio
                for candidate in ordered_candidates
            )
            / sum(candidate.overlap_ratio for candidate in ordered_candidates),
            3,
        ),
        source="main-text",
        blocks=tuple(block for candidate in ordered_candidates for block in candidate.blocks),
        overlap_ratio=round(
            sum(candidate.overlap_ratio for candidate in ordered_candidates)
            / len(ordered_candidates),
            3,
        ),
    )


def _best_non_main_candidate(candidates: list[TextCandidate]) -> TextCandidate | None:
    non_main_candidates = [candidate for candidate in candidates if candidate.source != "main-text"]
    return max(
        non_main_candidates,
        key=lambda candidate: (candidate.extraction_confidence, candidate.confidence),
        default=None,
    )


def _matched_blocks(unit_matches: list[_UnitMatch]) -> list[MatchedOcrBlock]:
    overlap_by_block: dict[str, tuple[OcrTextBlock, float]] = {}
    for unit_match in unit_matches:
        existing = overlap_by_block.get(unit_match.block.id)
        if existing is None or unit_match.overlap_ratio > existing[1]:
            overlap_by_block[unit_match.block.id] = (
                unit_match.block,
                unit_match.overlap_ratio,
            )
    return [
        MatchedOcrBlock(block=block, overlap_ratio=overlap)
        for block, overlap in sorted(
            overlap_by_block.values(),
            key=lambda match: _block_order_key(match[0]),
        )
    ]


def match_ocr_to_highlights(
    highlights: list[DetectedHighlightRegion],
    ocr_blocks: list[OcrTextBlock],
    config: RegionMatchingConfig | None = None,
) -> list[HighlightTextMatch]:
    matching_config = config or RegionMatchingConfig()
    matched_units_by_highlight, displaced_units_by_highlight = (
        _assign_units_to_separated_highlights(
            highlights,
            [
                _matched_units(highlight, ocr_blocks, matching_config.minimum_overlap)
                for highlight in highlights
            ],
        )
    )
    matches = []
    for highlight, unit_matches, displaced_unit_matches in zip(
        highlights,
        matched_units_by_highlight,
        displaced_units_by_highlight,
        strict=True,
    ):
        candidates = _group_candidates(
            unit_matches,
            matching_config.confident_text_score,
        )
        confirmed_unit_matches = _confirmed_unit_matches(
            unit_matches,
            matching_config.minimum_confirmed_unit_overlap,
        )
        confirmed_candidates = _group_candidates(
            confirmed_unit_matches,
            matching_config.confident_text_score,
        )
        confirmed_main_candidate = _combine_main_candidates(confirmed_candidates)
        confirmed_fallback_candidate = _best_non_main_candidate(confirmed_candidates)
        main_candidate = _combine_main_candidates(candidates)
        fallback_candidate = _best_non_main_candidate(candidates)
        confirmed_primary_candidate = confirmed_main_candidate or (
            confirmed_fallback_candidate if main_candidate is None else None
        )
        primary_candidate = confirmed_primary_candidate or main_candidate or fallback_candidate
        review_reasons: list[ReviewReason] = []

        if not candidates:
            review_reasons.append("unmatched-highlight")
        if highlight.status == "uncertain":
            review_reasons.append("uncertain-highlight-detection")
        if (
            main_candidate is None
            and fallback_candidate is not None
            and _is_kana_only(fallback_candidate.text)
        ):
            review_reasons.append("possible-furigana-only")
        if primary_candidate is not None and (
            primary_candidate.confidence < matching_config.confident_text_score
            or primary_candidate.overlap_ratio < matching_config.confident_overlap
        ):
            review_reasons.append("low-ocr-confidence")
        if candidates and confirmed_primary_candidate is None:
            review_reasons.append("text-extends-beyond-highlight")
        has_unconfirmed_trailing_unit = _has_unconfirmed_trailing_unit(
            unit_matches,
            confirmed_unit_matches,
        )
        if has_unconfirmed_trailing_unit:
            review_reasons.append("text-extends-beyond-highlight")
        if (
            confirmed_primary_candidate is not None
            and 1 - primary_candidate.overlap_ratio > matching_config.maximum_text_outside_highlight
        ):
            review_reasons.append("text-extends-beyond-highlight")
        has_confident_primary = confirmed_primary_candidate is not None and not any(
            reason in review_reasons
            for reason in (
                "low-ocr-confidence",
                "text-extends-beyond-highlight",
                "possible-furigana-only",
            )
        )
        candidate_text = confirmed_primary_candidate.text if has_confident_primary else None
        possible_reading_candidate = max(
            (candidate for candidate in candidates if candidate.source == "possible-reading"),
            key=lambda candidate: candidate.confidence,
            default=None,
        )
        reading_candidate = (
            possible_reading_candidate
            if possible_reading_candidate is not None
            and possible_reading_candidate.confidence >= matching_config.confident_text_score
            and possible_reading_candidate.overlap_ratio >= matching_config.confident_overlap
            else None
        )
        status: Literal["matched", "uncertain", "unmatched"]
        if not candidates:
            status = "unmatched"
        elif review_reasons:
            status = "uncertain"
        else:
            status = "matched"

        alternatives = [
            candidate
            for candidate in candidates
            if candidate.source != "main-text" and candidate is not reading_candidate
        ]
        if primary_candidate is not None:
            alternatives.extend(
                candidate
                for candidate in candidates
                if candidate.source == "main-text" and candidate != primary_candidate
            )
        elif candidates:
            alternatives.extend(
                candidate for candidate in candidates if candidate.source == "main-text"
            )
        if (
            primary_candidate is not None
            and candidate_text is None
            and not has_unconfirmed_trailing_unit
        ):
            alternatives = [
                primary_candidate,
                *[candidate for candidate in alternatives if candidate != primary_candidate],
            ]
        for displaced_candidate in _group_candidates(
            displaced_unit_matches,
            matching_config.confident_text_score,
        ):
            if displaced_candidate not in alternatives:
                alternatives.append(displaced_candidate)

        matches.append(
            HighlightTextMatch(
                highlight_region=highlight,
                status=status,
                candidate_text=candidate_text,
                reading_text=reading_candidate.text if reading_candidate is not None else None,
                alternatives=alternatives,
                review_reasons=review_reasons,
                ocr_matches=_matched_blocks(unit_matches),
                confidence=(
                    primary_candidate.extraction_confidence
                    if primary_candidate is not None
                    else None
                ),
            )
        )
    return matches
