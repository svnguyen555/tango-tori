"""Adapts local PaddleOCR results to Tango Tori's provider-independent OCR models."""

from collections.abc import Mapping
from typing import Any

from numpy.typing import NDArray

from app.services.highlight_detection import BoundingBox
from app.services.ocr import (
    OcrPageResult,
    OcrPoint,
    OcrProcessingError,
    OcrProviderUnavailableError,
    OcrTextBlock,
    OcrTextUnit,
    TextOrientation,
)


def _orientation_from_box(box: BoundingBox) -> TextOrientation:
    if box.height >= box.width * 1.5:
        return "vertical"
    if box.width >= box.height * 1.5:
        return "horizontal"
    return "unknown"


def _result_payload(result: Any) -> Mapping[str, Any]:
    payload = getattr(result, "json", None)
    if callable(payload):
        payload = payload()
    if not isinstance(payload, Mapping):
        raise OcrProcessingError("PaddleOCR returned an unsupported result structure.")
    nested_result = payload.get("res")
    return nested_result if isinstance(nested_result, Mapping) else payload


def _polygon_points(raw_polygon: Any, box: BoundingBox) -> tuple[OcrPoint, ...]:
    if _is_indexable(raw_polygon):
        points = []
        for raw_point in raw_polygon:
            if _is_indexable(raw_point) and len(raw_point) >= 2:
                points.append(
                    OcrPoint(
                        x=max(0, int(raw_point[0])),
                        y=max(0, int(raw_point[1])),
                    )
                )
        if len(points) >= 4:
            return tuple(points)
    return (
        OcrPoint(x=box.x, y=box.y),
        OcrPoint(x=box.x + box.width, y=box.y),
        OcrPoint(x=box.x + box.width, y=box.y + box.height),
        OcrPoint(x=box.x, y=box.y + box.height),
    )


def _is_indexable(value: Any) -> bool:
    return (
        not isinstance(value, (str, bytes, Mapping))
        and hasattr(value, "__len__")
        and hasattr(value, "__getitem__")
    )


def _normalized_box(raw_box: Any) -> BoundingBox:
    if not _is_indexable(raw_box) or len(raw_box) < 4:
        raise OcrProcessingError("PaddleOCR returned an invalid text bounding box.")

    x_min, y_min, x_max, y_max = (int(value) for value in raw_box[:4])
    x_min = max(0, x_min)
    y_min = max(0, y_min)
    x_max = max(x_min + 1, x_max)
    y_max = max(y_min + 1, y_max)
    return BoundingBox(
        x=x_min,
        y=y_min,
        width=x_max - x_min,
        height=y_max - y_min,
    )


def _parse_blocks(payload: Mapping[str, Any]) -> list[OcrTextBlock]:
    texts = payload.get("rec_texts", [])
    scores = payload.get("rec_scores", [])
    boxes = payload.get("rec_boxes", [])
    polygons = payload.get("rec_polys", [])
    words_by_block = payload.get("text_word", [])
    word_boxes_by_block = payload.get("text_word_boxes", [])
    if not all(_is_indexable(values) for values in (texts, scores, boxes)):
        raise OcrProcessingError("PaddleOCR did not return aligned text, score, and box lists.")

    blocks = []
    for index, (text, score, raw_box) in enumerate(
        zip(texts, scores, boxes, strict=False), start=1
    ):
        normalized_text = str(text).strip()
        if not normalized_text:
            continue
        box = _normalized_box(raw_box)
        raw_polygon = (
            polygons[index - 1] if _is_indexable(polygons) and len(polygons) >= index else []
        )
        block_id = f"ocr-{index}"
        text_units = _parse_text_units(
            block_id,
            score=float(score),
            raw_words=(
                words_by_block[index - 1]
                if _is_indexable(words_by_block) and len(words_by_block) >= index
                else []
            ),
            raw_word_boxes=(
                word_boxes_by_block[index - 1]
                if _is_indexable(word_boxes_by_block) and len(word_boxes_by_block) >= index
                else []
            ),
        )
        blocks.append(
            OcrTextBlock(
                id=block_id,
                text=normalized_text,
                confidence=round(max(0.0, min(1.0, float(score))), 3),
                bounding_box=box,
                polygon=_polygon_points(raw_polygon, box),
                orientation=_orientation_from_box(box),
                text_units=text_units,
            )
        )
    return blocks


def _parse_text_units(
    block_id: str,
    score: float,
    raw_words: Any,
    raw_word_boxes: Any,
) -> tuple[OcrTextUnit, ...]:
    if not _is_indexable(raw_words) or not _is_indexable(raw_word_boxes):
        return ()

    units = []
    for unit_index, (raw_word, raw_box) in enumerate(
        zip(raw_words, raw_word_boxes, strict=False),
        start=1,
    ):
        text = str(raw_word)
        if not text.strip() or not _is_indexable(raw_box) or len(raw_box) < 4:
            continue
        units.append(
            OcrTextUnit(
                id=f"{block_id}-unit-{unit_index}",
                parent_block_id=block_id,
                text=text,
                confidence=round(max(0.0, min(1.0, score)), 3),
                bounding_box=_normalized_box(raw_box),
            )
        )
    return tuple(units)


class PaddleOcrProvider:
    def __init__(self, language: str = "japan", device: str = "cpu") -> None:
        self._language = language
        self._device = device
        self._pipeline: Any | None = None

    def _get_pipeline(self) -> Any:
        if self._pipeline is not None:
            return self._pipeline
        try:
            from paddleocr import PaddleOCR
        except ImportError as error:
            raise OcrProviderUnavailableError(
                'Install the backend OCR dependencies with: pip install -e ".[ocr]"'
            ) from error

        try:
            self._pipeline = PaddleOCR(
                lang=self._language,
                ocr_version="PP-OCRv6",
                device=self._device,
                engine="paddle",
                use_doc_orientation_classify=False,
                use_doc_unwarping=False,
                use_textline_orientation=True,
            )
        except Exception as error:
            raise OcrProviderUnavailableError(
                "PaddleOCR could not initialize its Japanese OCR models."
            ) from error
        return self._pipeline

    def recognize(self, image: NDArray) -> OcrPageResult:
        try:
            results = list(self._get_pipeline().predict(image, return_word_box=True))
            blocks = [
                block for result in results for block in _parse_blocks(_result_payload(result))
            ]
        except OcrProcessingError:
            raise
        except OcrProviderUnavailableError:
            raise
        except Exception as error:
            raise OcrProcessingError("PaddleOCR failed while reading the page image.") from error

        warnings = [] if blocks else ["OCR did not find usable text on the page."]
        return OcrPageResult(blocks=blocks, warnings=warnings)
