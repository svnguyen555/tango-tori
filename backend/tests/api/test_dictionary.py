"""Verifies dictionary enrichment responses with deterministic local provider fakes."""

from fastapi.testclient import TestClient

from app.core.dependencies import get_dictionary_provider, get_morphology_analyzer
from app.main import app
from app.services.dictionary import DictionaryEntry, DictionarySense
from app.services.morphology import LemmaCandidate


class FakeDictionaryProvider:
    def lookup(self, expression: str) -> list[DictionaryEntry]:
        if expression != "始まる":
            return []
        return [
            DictionaryEntry(
                id="1000000",
                headwords=("始まる",),
                readings=("はじまる",),
                senses=(DictionarySense(("to begin", "to start"), ("intransitive verb",)),),
            )
        ]


class FakeMorphologyAnalyzer:
    def find_lemmas(self, expression: str) -> list[LemmaCandidate]:
        if expression != "始まらない":
            return []
        return [LemmaCandidate("始まる", "ハジマル", "動詞")]


def test_dictionary_lookup_resolves_a_reviewed_inflected_expression() -> None:
    app.dependency_overrides[get_dictionary_provider] = FakeDictionaryProvider
    app.dependency_overrides[get_morphology_analyzer] = FakeMorphologyAnalyzer
    try:
        with TestClient(app) as client:
            response = client.post("/api/v1/dictionary-lookups", json={"expression": "始まらない"})
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json() == {
        "source_expression": "始まらない",
        "status": "matched",
        "candidates": [
            {
                "entry_id": "1000000",
                "source_expression": "始まらない",
                "headword": "始まる",
                "reading": "はじまる",
                "definitions": ["to begin", "to start"],
                "parts_of_speech": ["intransitive verb"],
                "match_kind": "lemma",
            }
        ],
    }
