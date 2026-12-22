"""Defines API contracts for optional local JMdict example sentence lookup."""

from typing import Literal

from pydantic import BaseModel, Field


class ExampleSentenceRequest(BaseModel):
    entry_id: str = Field(min_length=1, max_length=50)


class ExampleSentenceResponse(BaseModel):
    status: Literal["found", "not-found"]
    sentence: str | None
    translation: str | None
    source: str | None
