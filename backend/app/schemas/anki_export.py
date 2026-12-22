"""Defines request models for creating downloadable Anki package files."""

from pydantic import BaseModel, Field


class AnkiCardRequest(BaseModel):
    expression: str = Field(min_length=1, max_length=500)
    sentence: str = Field(default="", max_length=5_000)
    sentence_translation: str = Field(default="", max_length=10_000)
    sentence_source: str | None = Field(default=None, max_length=500)
    reading: str = Field(min_length=1, max_length=500)
    definition: str = Field(min_length=1, max_length=10_000)
    source: str | None = Field(default=None, max_length=500)


class AnkiPackageRequest(BaseModel):
    deck_name: str = Field(min_length=1, max_length=500)
    cards: list[AnkiCardRequest] = Field(min_length=1, max_length=500)
