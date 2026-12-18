"""Finds conservative Japanese sentence context for words recognized on a photographed page."""

from dataclasses import dataclass
from typing import Literal

from app.services.ocr import OcrTextBlock
from app.services.region_matching import HighlightTextMatch

ContextStatus = Literal["high-confidence", "needs-review", "possibly-incomplete", "not-found"]

SENTENCE_ENDINGS = "。！？"


@dataclass(frozen=True)
class SentenceContext:
    text: str | None
    status: ContextStatus
    review_reasons: list[str]


@dataclass(frozen=True)
class _PageText:
    text: str
    block_offsets: dict[str, int]


def _reading_order_key(block: OcrTextBlock) -> tuple[int, int, int]:
    box = block.bounding_box
    if block.orientation == "vertical":
        return (0, -box.x, box.y)
    return (1, box.y, box.x)


def _page_text(blocks: list[OcrTextBlock]) -> _PageText:
    full_page_blocks = [block for block in blocks if not block.id.startswith("fallback-")]
    ordered_blocks = sorted(full_page_blocks, key=_reading_order_key)
    text_parts: list[str] = []
    block_offsets: dict[str, int] = {}
    character_count = 0
    for block in ordered_blocks:
        block_offsets[block.id] = character_count
        text_parts.append(block.text)
        character_count += len(block.text)
    return _PageText(text="".join(text_parts), block_offsets=block_offsets)


def _sentence_bounds(page_text: str, word_start: int, word_end: int) -> tuple[int, int, bool]:
    sentence_start = 0
    for index in range(word_start - 1, -1, -1):
        if page_text[index] in SENTENCE_ENDINGS:
            sentence_start = index + 1
            break

    sentence_end = len(page_text)
    has_sentence_ending = False
    for index in range(word_end, len(page_text)):
        if page_text[index] in SENTENCE_ENDINGS:
            sentence_end = index + 1
            has_sentence_ending = True
            break

    return sentence_start, sentence_end, has_sentence_ending


def _nearest_occurrence(page: _PageText, match: HighlightTextMatch) -> int | None:
    if not match.candidate_text:
        return None

    occurrence_offsets = []
    start_index = 0
    while True:
        occurrence_index = page.text.find(match.candidate_text, start_index)
        if occurrence_index == -1:
            break
        occurrence_offsets.append(occurrence_index)
        start_index = occurrence_index + 1

    if not occurrence_offsets:
        return None

    matched_offsets = [
        page.block_offsets[ocr_match.block.id]
        for ocr_match in match.ocr_matches
        if ocr_match.block.id in page.block_offsets
    ]
    if not matched_offsets:
        return occurrence_offsets[0]
    return min(occurrence_offsets, key=lambda offset: abs(offset - min(matched_offsets)))


def extract_sentence_contexts(
    blocks: list[OcrTextBlock],
    matches: list[HighlightTextMatch],
) -> list[SentenceContext]:
    """Return one conservative sentence-context result for each highlighted OCR match."""
    page = _page_text(blocks)
    contexts = []
    for match in matches:
        occurrence_index = _nearest_occurrence(page, match)
        if occurrence_index is None:
            contexts.append(
                SentenceContext(
                    text=None,
                    status="not-found",
                    review_reasons=[
                        "The highlighted word could not be located in full-page OCR text."
                    ],
                )
            )
            continue

        sentence_start, sentence_end, has_sentence_ending = _sentence_bounds(
            page.text,
            occurrence_index,
            occurrence_index + len(match.candidate_text or ""),
        )
        sentence = page.text[sentence_start:sentence_end].strip()
        if not has_sentence_ending:
            contexts.append(
                SentenceContext(
                    text=sentence,
                    status="possibly-incomplete",
                    review_reasons=["The sentence may continue beyond the photographed page."],
                )
            )
            continue

        if match.status != "matched" or (match.confidence is not None and match.confidence < 0.85):
            contexts.append(
                SentenceContext(
                    text=sentence,
                    status="needs-review",
                    review_reasons=["The source word or OCR confidence needs review."],
                )
            )
            continue

        contexts.append(SentenceContext(text=sentence, status="high-confidence", review_reasons=[]))
    return contexts
