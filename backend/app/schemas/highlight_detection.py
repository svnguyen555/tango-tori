"""Defines API responses for detecting highlighted regions in one page image."""

from typing import Literal

from pydantic import BaseModel, Field


class BoundingBoxResponse(BaseModel):
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    width: int = Field(gt=0)
    height: int = Field(gt=0)


class HighlightedRegionResponse(BaseModel):
    id: str
    bounding_box: BoundingBoxResponse
    detected_color: str
    confidence: float = Field(ge=0, le=1)
    highlighted_pixel_ratio: float = Field(ge=0, le=1)
    status: Literal["detected", "uncertain"]


class HighlightDetectionResponse(BaseModel):
    file_name: str
    image_width: int = Field(gt=0)
    image_height: int = Field(gt=0)
    detected_region_count: int = Field(ge=0)
    regions: list[HighlightedRegionResponse]
    warnings: list[str]
