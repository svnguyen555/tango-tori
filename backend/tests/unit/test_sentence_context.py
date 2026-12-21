"""Verifies sentence context is located conservatively from full-page OCR text."""

from app.services.highlight_detection import BoundingBox, DetectedHighlightRegion
from app.services.ocr import OcrPoint, OcrTextBlock
from app.services.region_matching import HighlightTextMatch, MatchedOcrBlock
from app.services.sentence_context import extract_sentence_contexts


def _block(block_id: str, text: str, x: int, y: int = 0) -> OcrTextBlock:
    box = BoundingBox(x, y, 40, 120)
    return OcrTextBlock(
        id=block_id,
        text=text,
        confidence=0.98,
        bounding_box=box,
        polygon=(
            OcrPoint(x, y),
            OcrPoint(x + 40, y),
            OcrPoint(x + 40, y + 120),
            OcrPoint(x, y + 120),
        ),
        orientation="vertical",
    )


def _small_block(block_id: str, text: str, x: int, y: int) -> OcrTextBlock:
    box = BoundingBox(x, y, 15, 50)
    return OcrTextBlock(
        id=block_id,
        text=text,
        confidence=0.98,
        bounding_box=box,
        polygon=(
            OcrPoint(x, y),
            OcrPoint(x + 15, y),
            OcrPoint(x + 15, y + 50),
            OcrPoint(x, y + 50),
        ),
        orientation="vertical",
    )


def _match(text: str, block: OcrTextBlock, status: str = "matched") -> HighlightTextMatch:
    region = DetectedHighlightRegion(
        id="region-1",
        bounding_box=BoundingBox(0, 0, 40, 120),
        detected_color="yellow",
        confidence=0.9,
        highlighted_pixel_ratio=0.8,
        status="detected",
    )
    return HighlightTextMatch(
        highlight_region=region,
        status=status,  # type: ignore[arg-type]
        candidate_text=text,
        reading_text=None,
        alternatives=[],
        review_reasons=[],
        ocr_matches=[MatchedOcrBlock(block=block, overlap_ratio=1)],
        confidence=0.98,
    )


def test_context_uses_vertical_right_to_left_reading_order_and_sentence_boundary() -> None:
    first_block = _block("right", "彼女は", 200)
    word_block = _block("left", "厭わずに進んだ。", 100)

    context = extract_sentence_contexts([word_block, first_block], [_match("厭わず", word_block)])[
        0
    ]

    assert context.text == "彼女は厭わずに進んだ。"
    assert context.status == "high-confidence"


def test_context_marks_sentence_without_page_ending_as_possibly_incomplete() -> None:
    block = _block("ocr-1", "厭わずにもっと先へ", 100)

    context = extract_sentence_contexts([block], [_match("厭わず", block)])[0]

    assert context.text == "厭わずにもっと先へ"
    assert context.status == "possibly-incomplete"


def test_context_marks_uncertain_word_match_for_review() -> None:
    block = _block("ocr-1", "彼女は厭わずに進んだ。", 100)

    context = extract_sentence_contexts([block], [_match("厭わず", block, "uncertain")])[0]

    assert context.status == "needs-review"
    assert context.review_reasons == ["The source word or OCR confidence needs review."]


def test_context_excludes_overlapping_small_kana_furigana_block() -> None:
    main_block = _block("main", "「うち、民宿なんよ。", 100)
    furigana_block = _small_block("furigana", "みんしゅく", 115, 25)

    context = extract_sentence_contexts(
        [furigana_block, main_block],
        [_match("民宿", main_block)],
    )[0]

    assert context.text == "「うち、民宿なんよ。"
    assert "みんしゅく" not in (context.text or "")


def test_context_uses_matched_block_when_same_word_appears_elsewhere() -> None:
    unrelated_block = _block("unrelated", "彼は民宿を出た。", 300)
    matched_block = _block("matched", "彼女は民宿に泊まった。", 100)

    context = extract_sentence_contexts(
        [unrelated_block, matched_block],
        [_match("民宿", matched_block)],
    )[0]

    assert context.text == "彼女は民宿に泊まった。"


def test_context_does_not_use_fallback_only_ocr_as_sentence_context() -> None:
    fallback_block = _block("fallback-region-1-1", "厭わずに", 100)

    context = extract_sentence_contexts([fallback_block], [_match("厭わず", fallback_block)])[0]

    assert context.text is None
    assert context.status == "not-found"
