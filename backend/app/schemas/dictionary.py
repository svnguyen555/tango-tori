"""Defines API contracts for local dictionary enrichment of reviewed expressions."""

from typing import Literal

from pydantic import BaseModel, Field


class DictionaryLookupRequest(BaseModel):
    expression: str = Field(min_length=1, max_length=200)


class DictionaryLookupCandidateResponse(BaseModel):
    entry_id: str
    source_expression: str
    headword: str
    reading: str | None
    definitions: list[str]
    parts_of_speech: list[str]
    match_kind: Literal["exact", "lemma"]


class DictionaryLookupResponse(BaseModel):
    source_expression: str
    status: Literal["matched", "needs-review", "not-found"]
    candidates: list[DictionaryLookupCandidateResponse]
