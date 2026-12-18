"""Defines API responses for processing multiple highlighted page images independently."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.errors import ErrorDetail
from app.schemas.text_extraction import TextExtractionResponse


class BatchImageFailureResponse(BaseModel):
    image_id: str
    file_name: str
    order: int = Field(ge=1)
    status: Literal["failed"]
    error: ErrorDetail


class BatchImageSuccessResponse(BaseModel):
    image_id: str
    file_name: str
    order: int = Field(ge=1)
    status: Literal["completed", "needs-review"]
    extraction: TextExtractionResponse


BatchImageExtractionResponse = BatchImageSuccessResponse | BatchImageFailureResponse


class BatchExtractionSummaryResponse(BaseModel):
    image_count: int = Field(ge=0)
    completed_image_count: int = Field(ge=0)
    needs_review_image_count: int = Field(ge=0)
    failed_image_count: int = Field(ge=0)
    detected_region_count: int = Field(ge=0)
    extracted_word_count: int = Field(ge=0)
    uncertain_region_count: int = Field(ge=0)
    unmatched_region_count: int = Field(ge=0)


class BatchExtractionResponse(BaseModel):
    summary: BatchExtractionSummaryResponse
    images: list[BatchImageExtractionResponse]
