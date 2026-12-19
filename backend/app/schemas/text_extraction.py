"""Defines API responses for full-page OCR and highlighted-text matching."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.highlight_detection import BoundingBoxResponse, HighlightedRegionResponse


class OcrPointResponse(BaseModel):
    x: int = Field(ge=0)
    y: int = Field(ge=0)


class OcrTextBlockResponse(BaseModel):
    id: str
    text: str
    confidence: float = Field(ge=0, le=1)
    bounding_box: BoundingBoxResponse
    polygon: list[OcrPointResponse]
    orientation: Literal["horizontal", "vertical", "unknown"]
    text_units: list["OcrTextUnitResponse"]


class OcrTextUnitResponse(BaseModel):
    id: str
    text: str
    confidence: float = Field(ge=0, le=1)
    bounding_box: BoundingBoxResponse


class MatchedOcrBlockResponse(BaseModel):
    ocr_block_id: str
    overlap_ratio: float = Field(ge=0, le=1)


class TextCandidateResponse(BaseModel):
    text: str
    confidence: float = Field(ge=0, le=1)
    source: Literal["main-text", "possible-reading", "unknown"]
    ocr_block_ids: list[str]


class SentenceContextResponse(BaseModel):
    text: str | None
    status: Literal["high-confidence", "needs-review", "possibly-incomplete", "not-found"]
    review_reasons: list[str]


class HighlightTextMatchResponse(BaseModel):
    highlight_region: HighlightedRegionResponse
    status: Literal["matched", "uncertain", "unmatched"]
    candidate_text: str | None
    reading_text: str | None
    confidence: float | None = Field(default=None, ge=0, le=1)
    used_fallback_ocr: bool
    sentence_context: SentenceContextResponse
    alternatives: list[TextCandidateResponse]
    review_reasons: list[
        Literal[
            "low-ocr-confidence",
            "text-extends-beyond-highlight",
            "possible-furigana-only",
            "ambiguous-candidates",
            "unmatched-highlight",
            "uncertain-highlight-detection",
        ]
    ]
    ocr_matches: list[MatchedOcrBlockResponse]


class TextExtractionResponse(BaseModel):
    file_name: str
    image_width: int = Field(gt=0)
    image_height: int = Field(gt=0)
    detected_region_count: int = Field(ge=0)
    matched_region_count: int = Field(ge=0)
    uncertain_region_count: int = Field(ge=0)
    unmatched_region_count: int = Field(ge=0)
    ocr_blocks: list[OcrTextBlockResponse]
    region_matches: list[HighlightTextMatchResponse]
    warnings: list[str]
