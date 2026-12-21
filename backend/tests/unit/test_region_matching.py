"""Verifies spatial matching between OCR text boxes and highlighted page regions."""

from app.services.highlight_detection import BoundingBox, DetectedHighlightRegion
from app.services.ocr import OcrPoint, OcrTextBlock, OcrTextUnit
from app.services.region_matching import RegionMatchingConfig, match_ocr_to_highlights


def create_highlight(
    region_id: str,
    box: BoundingBox,
    status: str = "detected",
) -> DetectedHighlightRegion:
    return DetectedHighlightRegion(
        id=region_id,
        bounding_box=box,
        detected_color="yellow",
        confidence=0.95,
        highlighted_pixel_ratio=0.8,
        status=status,
    )


def create_ocr_block(
    block_id: str,
    text: str,
    box: BoundingBox,
    confidence: float = 0.95,
    orientation: str = "horizontal",
    text_units: tuple[OcrTextUnit, ...] = (),
) -> OcrTextBlock:
    return OcrTextBlock(
        id=block_id,
        text=text,
        confidence=confidence,
        bounding_box=box,
        polygon=(
            OcrPoint(box.x, box.y),
            OcrPoint(box.x + box.width, box.y),
            OcrPoint(box.x + box.width, box.y + box.height),
            OcrPoint(box.x, box.y + box.height),
        ),
        orientation=orientation,
        text_units=text_units,
    )


def test_multiple_ocr_boxes_in_one_highlight_are_joined_in_reading_order() -> None:
    highlight = create_highlight("region-1", BoundingBox(20, 20, 180, 50))
    blocks = [
        create_ocr_block("ocr-2", "験", BoundingBox(100, 25, 45, 40)),
        create_ocr_block("ocr-1", "経", BoundingBox(40, 25, 45, 40)),
    ]

    matches = match_ocr_to_highlights([highlight], blocks)

    assert matches[0].status == "matched"
    assert matches[0].candidate_text == "経験"
    assert [match.block.id for match in matches[0].ocr_matches] == ["ocr-1", "ocr-2"]


def test_low_confidence_ocr_match_is_marked_uncertain() -> None:
    highlight = create_highlight("region-1", BoundingBox(20, 20, 100, 50))
    block = create_ocr_block(
        "ocr-1",
        "複雑",
        BoundingBox(30, 25, 70, 40),
        confidence=0.52,
    )

    matches = match_ocr_to_highlights([highlight], [block])

    assert matches[0].status == "uncertain"
    assert matches[0].candidate_text is None
    assert matches[0].alternatives[0].text == "複雑"
    assert matches[0].review_reasons == ["low-ocr-confidence"]


def test_confident_phrase_extending_beyond_highlight_needs_review() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 20, 60, 40))
    phrase = create_ocr_block(
        "ocr-phrase",
        "はうちに泊厭わず",
        BoundingBox(20, 20, 180, 40),
        confidence=1.0,
    )

    match = match_ocr_to_highlights([highlight], [phrase])[0]

    assert match.status == "uncertain"
    assert match.candidate_text is None
    assert match.confidence == 0.8
    assert match.review_reasons == ["low-ocr-confidence", "text-extends-beyond-highlight"]
    assert [
        (candidate.text, candidate.confidence, candidate.extraction_confidence)
        for candidate in match.alternatives
    ] == [("はうちに泊厭わず", 1.0, 0.8)]


def test_confident_match_excludes_adjacent_ocr_units_outside_highlight() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 20, 60, 40))
    block = create_ocr_block(
        "ocr-phrase",
        "のも厭わずに",
        BoundingBox(80, 20, 95, 40),
        text_units=(
            OcrTextUnit("prefix", "ocr-phrase", "のも", 0.99, BoundingBox(80, 20, 25, 40)),
            OcrTextUnit("target", "ocr-phrase", "厭わず", 0.99, BoundingBox(105, 20, 45, 40)),
            OcrTextUnit("suffix", "ocr-phrase", "に", 0.99, BoundingBox(150, 20, 25, 40)),
        ),
    )

    match = match_ocr_to_highlights([highlight], [block])[0]

    assert match.status == "matched"
    assert match.candidate_text == "厭わず"
    assert match.review_reasons == []
    assert [(candidate.text, candidate.source) for candidate in match.alternatives] == [
        ("のも厭わずに", "main-text")
    ]


def test_single_oversized_ocr_unit_is_not_confirmed_as_highlighted_word() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 20, 60, 40))
    block = create_ocr_block(
        "ocr-phrase",
        "のも厭わずに",
        BoundingBox(80, 20, 95, 40),
        confidence=0.99,
    )

    match = match_ocr_to_highlights([highlight], [block])[0]

    assert match.status == "uncertain"
    assert match.candidate_text is None
    assert match.review_reasons == ["text-extends-beyond-highlight"]
    assert [candidate.text for candidate in match.alternatives] == ["のも厭わずに"]


def test_small_correct_word_keeps_high_extraction_confidence_with_slightly_oversized_box() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 20, 80, 40))
    word = create_ocr_block(
        "ocr-minshuku",
        "民宿",
        BoundingBox(90, 20, 100, 40),
        confidence=0.99,
    )

    match = match_ocr_to_highlights([highlight], [word])[0]

    assert match.status == "matched"
    assert match.candidate_text == "民宿"
    assert match.confidence == 0.931
    assert match.review_reasons == []


def test_main_text_is_not_replaced_by_more_contained_furigana() -> None:
    highlight = create_highlight("region-1", BoundingBox(157, 135, 38, 80))
    main_block = create_ocr_block(
        "ocr-main",
        "民宿",
        BoundingBox(144, 47, 93, 854),
        confidence=0.946,
        orientation="vertical",
        text_units=(
            OcrTextUnit("main-1", "ocr-main", "民", 0.946, BoundingBox(184, 147, 53, 32)),
            OcrTextUnit("main-2", "ocr-main", "宿", 0.946, BoundingBox(184, 174, 53, 32)),
        ),
    )
    reading_block = create_ocr_block(
        "ocr-reading",
        "みんしゅく",
        BoundingBox(181, 140, 18, 55),
        confidence=0.9,
        orientation="vertical",
        text_units=(
            OcrTextUnit(
                "reading-1",
                "ocr-reading",
                "みんしゅく",
                0.9,
                BoundingBox(181, 152, 14, 41),
            ),
        ),
    )

    match = match_ocr_to_highlights([highlight], [main_block, reading_block])[0]

    assert match.status == "uncertain"
    assert match.candidate_text is None
    assert match.reading_text == "みんしゅく"
    assert match.review_reasons == ["low-ocr-confidence", "text-extends-beyond-highlight"]
    assert [candidate.text for candidate in match.alternatives] == ["民宿"]


def test_confirmed_prefix_with_overlapping_trailing_ocr_unit_needs_review() -> None:
    highlight = create_highlight("region-1", BoundingBox(280, 822, 64, 98))
    block = create_ocr_block(
        "ocr-main",
        "訊かずにいてくれた",
        BoundingBox(236, 40, 100, 984),
        confidence=0.993,
        orientation="vertical",
        text_units=(
            OcrTextUnit("main-1", "ocr-main", "訊", 0.993, BoundingBox(273, 826, 63, 32)),
            OcrTextUnit(
                "main-2",
                "ocr-main",
                "かずにいてくれた",
                0.993,
                BoundingBox(273, 864, 63, 147),
            ),
        ),
    )

    match = match_ocr_to_highlights([highlight], [block])[0]

    assert match.status == "uncertain"
    assert match.candidate_text is None
    assert match.review_reasons == ["text-extends-beyond-highlight"]
    assert [candidate.text for candidate in match.alternatives] == ["訊かずにいてくれた"]


def test_confirmed_vertical_units_allow_an_unconfirmed_leading_neighbor() -> None:
    highlight = create_highlight("region-1", BoundingBox(125, 414, 38, 103))
    block = create_ocr_block(
        "ocr-main",
        "のも厭わずに",
        BoundingBox(125, 367, 38, 155),
        confidence=0.999,
        orientation="vertical",
        text_units=(
            OcrTextUnit("main-1", "ocr-main", "のも", 0.999, BoundingBox(125, 377, 30, 29)),
            OcrTextUnit("main-2", "ocr-main", "厭", 0.999, BoundingBox(125, 414, 30, 26)),
            OcrTextUnit("main-3", "ocr-main", "わずに", 0.999, BoundingBox(125, 454, 30, 53)),
        ),
    )

    match = match_ocr_to_highlights([highlight], [block])[0]

    assert match.status == "matched"
    assert match.candidate_text == "厭わずに"
    assert match.review_reasons == []


def test_detected_highlight_without_ocr_overlap_is_preserved_as_unmatched() -> None:
    highlight = create_highlight("region-1", BoundingBox(20, 20, 100, 50))
    block = create_ocr_block("ocr-1", "別", BoundingBox(250, 250, 40, 40))

    matches = match_ocr_to_highlights([highlight], [block])

    assert matches[0].status == "unmatched"
    assert matches[0].candidate_text is None
    assert matches[0].ocr_matches == []


def test_one_ocr_word_can_overlap_multiple_highlight_regions() -> None:
    highlights = [
        create_highlight("region-1", BoundingBox(20, 20, 55, 50)),
        create_highlight("region-2", BoundingBox(70, 20, 55, 50)),
    ]
    block = create_ocr_block("ocr-1", "経験", BoundingBox(40, 25, 70, 40))
    config = RegionMatchingConfig(
        minimum_overlap=0.15,
        minimum_confirmed_unit_overlap=0.15,
        maximum_text_outside_highlight=1,
    )

    matches = match_ocr_to_highlights(highlights, [block], config)

    assert [match.candidate_text for match in matches] == ["経験", "経験"]
    assert [match.ocr_matches[0].block.id for match in matches] == ["ocr-1", "ocr-1"]


def test_one_ocr_word_is_assigned_to_only_one_separated_highlight_region() -> None:
    highlights = [
        create_highlight("region-1", BoundingBox(20, 20, 55, 50)),
        create_highlight("region-2", BoundingBox(90, 20, 55, 50)),
    ]
    block = create_ocr_block("ocr-1", "経験", BoundingBox(20, 25, 90, 40))
    config = RegionMatchingConfig(
        minimum_overlap=0.15,
        minimum_confirmed_unit_overlap=0.15,
        maximum_text_outside_highlight=1,
    )

    matches = match_ocr_to_highlights(highlights, [block], config)

    assert [match.candidate_text for match in matches] == ["経験", None]
    assert matches[1].status == "unmatched"
    assert [candidate.text for candidate in matches[1].alternatives] == ["経験"]


def test_vertical_ocr_boxes_are_ordered_right_to_left() -> None:
    highlight = create_highlight("region-1", BoundingBox(20, 20, 150, 160))
    blocks = [
        create_ocr_block(
            "ocr-left",
            "下",
            BoundingBox(40, 30, 30, 100),
            orientation="vertical",
        ),
        create_ocr_block(
            "ocr-right",
            "上",
            BoundingBox(100, 30, 30, 100),
            orientation="vertical",
        ),
    ]

    matches = match_ocr_to_highlights([highlight], blocks)

    assert matches[0].candidate_text == "上下"


def test_vertical_main_text_is_preferred_and_furigana_is_preserved_as_reading() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 200, 120, 210))
    main_box = BoundingBox(100, 100, 75, 900)
    reading_box = BoundingBox(175, 190, 30, 220)
    blocks = [
        create_ocr_block(
            "ocr-main",
            "黄色い丸い目がこっちを見ている。",
            main_box,
            orientation="vertical",
            text_units=(
                OcrTextUnit("main-1", "ocr-main", "黄色い", 0.96, BoundingBox(105, 210, 60, 180)),
                OcrTextUnit("main-2", "ocr-main", "丸い", 0.97, BoundingBox(105, 420, 60, 150)),
            ),
        ),
        create_ocr_block(
            "ocr-reading",
            "きいろ",
            reading_box,
            confidence=0.99,
            orientation="vertical",
            text_units=(OcrTextUnit("reading-1", "ocr-reading", "きいろ", 0.99, reading_box),),
        ),
    ]

    match = match_ocr_to_highlights([highlight], blocks)[0]

    assert match.status == "matched"
    assert match.confidence == 0.96
    assert match.reading_text == "きいろ"
    assert match.review_reasons == []


def test_low_confidence_kana_guess_is_preserved_only_as_an_alternative() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 200, 120, 210))
    weak_box = BoundingBox(110, 210, 50, 180)
    block = create_ocr_block(
        "ocr-weak",
        "んんで",
        weak_box,
        confidence=0.24,
        orientation="vertical",
        text_units=(OcrTextUnit("weak-1", "ocr-weak", "んんで", 0.24, weak_box),),
    )

    match = match_ocr_to_highlights([highlight], [block])[0]

    assert match.status == "uncertain"
    assert match.candidate_text is None
    assert match.alternatives[0].text == "んんで"
    assert match.review_reasons == ["possible-furigana-only", "low-ocr-confidence"]


def test_low_confidence_kana_noise_does_not_downgrade_confident_main_text() -> None:
    highlight = create_highlight("region-1", BoundingBox(100, 200, 120, 210))
    main_box = BoundingBox(100, 100, 75, 900)
    weak_reading_box = BoundingBox(175, 190, 30, 220)
    blocks = [
        create_ocr_block(
            "ocr-main",
            "幼い子供の声が、横からした。反射的に目をやる。",
            main_box,
            confidence=0.977,
            orientation="vertical",
            text_units=(
                OcrTextUnit("main-1", "ocr-main", "反", 0.977, BoundingBox(105, 210, 60, 60)),
                OcrTextUnit("main-2", "ocr-main", "射", 0.977, BoundingBox(105, 270, 60, 60)),
                OcrTextUnit("main-3", "ocr-main", "的", 0.977, BoundingBox(105, 330, 60, 60)),
            ),
        ),
        create_ocr_block(
            "ocr-weak-reading",
            "んんで",
            weak_reading_box,
            confidence=0.24,
            orientation="vertical",
            text_units=(
                OcrTextUnit(
                    "weak-reading-1",
                    "ocr-weak-reading",
                    "んんで",
                    0.24,
                    weak_reading_box,
                ),
            ),
        ),
    ]

    match = match_ocr_to_highlights([highlight], blocks)[0]

    assert match.status == "matched"
    assert match.candidate_text == "反射的"
    assert match.reading_text is None
    assert [candidate.text for candidate in match.alternatives] == ["んんで"]
    assert match.alternatives[0].source == "unknown"
    assert match.review_reasons == []


def test_weak_nearby_kana_does_not_downgrade_gyokyo() -> None:
    highlight = create_highlight("region-1", BoundingBox(1201, 1670, 157, 214))
    main_box = BoundingBox(1187, 31, 173, 2560)
    weak_noise_box = BoundingBox(1317, 1693, 42, 158)
    blocks = [
        create_ocr_block(
            "ocr-main",
            "いる。もう夜の九時に近いけれど、環さんはまだ漁協のオフィスにいるのだ。",
            main_box,
            confidence=0.985,
            orientation="vertical",
            text_units=(
                OcrTextUnit("main-1", "ocr-main", "漁", 0.985, BoundingBox(1187, 1693, 111, 92)),
                OcrTextUnit("main-2", "ocr-main", "協", 0.985, BoundingBox(1187, 1767, 111, 92)),
            ),
        ),
        create_ocr_block(
            "ocr-noise",
            "きまさよ",
            weak_noise_box,
            confidence=0.382,
            orientation="vertical",
            text_units=(
                OcrTextUnit(
                    "noise-1",
                    "ocr-noise",
                    "きまさよ",
                    0.382,
                    weak_noise_box,
                ),
            ),
        ),
    ]

    match = match_ocr_to_highlights([highlight], blocks)[0]

    assert match.status == "matched"
    assert match.candidate_text == "漁協"
    assert match.reading_text is None
    assert [(candidate.text, candidate.source) for candidate in match.alternatives] == [
        ("きまさよ", "unknown")
    ]
    assert match.review_reasons == []
