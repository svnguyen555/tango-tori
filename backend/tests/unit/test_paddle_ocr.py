"""Verifies mapping of PaddleOCR output into provider-independent OCR blocks."""

from app.services.paddle_ocr import _parse_blocks


def test_paddle_result_mapping_preserves_text_confidence_and_orientation() -> None:
    blocks = _parse_blocks(
        {
            "rec_texts": ["経験", "縦書"],
            "rec_scores": [0.96, 0.82],
            "rec_boxes": [[10, 20, 110, 50], [150, 20, 180, 140]],
            "rec_polys": [
                [[10, 20], [110, 20], [110, 50], [10, 50]],
                [[150, 20], [180, 20], [180, 140], [150, 140]],
            ],
            "text_word": [["経", "験"], ["縦", "書"]],
            "text_word_boxes": [
                [[10, 20, 55, 50], [55, 20, 110, 50]],
                [[150, 20, 180, 80], [150, 80, 180, 140]],
            ],
        }
    )

    assert [block.text for block in blocks] == ["経験", "縦書"]
    assert blocks[0].confidence == 0.96
    assert blocks[0].orientation == "horizontal"
    assert blocks[1].orientation == "vertical"
    assert [unit.text for unit in blocks[0].text_units] == ["経", "験"]
    assert blocks[1].text_units[1].bounding_box.y == 80


def test_paddle_result_mapping_clamps_negative_coordinates() -> None:
    blocks = _parse_blocks(
        {
            "rec_texts": ["反射的"],
            "rec_scores": [0.97],
            "rec_boxes": [[-10, -20, 180, 300]],
            "rec_polys": [[[-10, -20], [180, -20], [180, 300], [-10, 300]]],
            "text_word": [["反射的"]],
            "text_word_boxes": [[[-5, -83, 75, 120]]],
        }
    )

    block = blocks[0]
    unit = block.text_units[0]
    assert block.bounding_box.x == 0
    assert block.bounding_box.y == 0
    assert all(point.x >= 0 and point.y >= 0 for point in block.polygon)
    assert unit.bounding_box.x == 0
    assert unit.bounding_box.y == 0
    assert unit.bounding_box.width == 75
    assert unit.bounding_box.height == 120
