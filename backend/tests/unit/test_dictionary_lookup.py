"""Verifies dictionary lookup preserves source forms while resolving usable headwords."""

from app.services.dictionary import DictionaryEntry, DictionarySense
from app.services.dictionary_lookup import lookup_dictionary_expression
from app.services.morphology import LemmaCandidate


class FakeDictionaryProvider:
    def __init__(self, entries_by_expression: dict[str, list[DictionaryEntry]]) -> None:
        self._entries_by_expression = entries_by_expression

    def lookup(self, expression: str) -> list[DictionaryEntry]:
        return self._entries_by_expression.get(expression, [])


class FakeMorphologyAnalyzer:
    def __init__(self, lemmas_by_expression: dict[str, list[LemmaCandidate]]) -> None:
        self._lemmas_by_expression = lemmas_by_expression

    def find_lemmas(self, expression: str) -> list[LemmaCandidate]:
        return self._lemmas_by_expression.get(expression, [])


def dictionary_entry(
    entry_id: str,
    headword: str,
    reading: str,
    definition: str,
) -> DictionaryEntry:
    return DictionaryEntry(
        id=entry_id,
        headwords=(headword,),
        readings=(reading,),
        senses=(DictionarySense((definition,), ("verb",)),),
    )


def test_lookup_dictionary_expression_resolves_an_inflected_negative_to_its_lemma() -> None:
    entry = dictionary_entry("1", "始まる", "はじまる", "to begin")

    result = lookup_dictionary_expression(
        "始まらない",
        FakeDictionaryProvider({"始まる": [entry]}),
        FakeMorphologyAnalyzer({"始まらない": [LemmaCandidate("始まる", "ハジマル", "動詞")]}),
    )

    assert result.source_expression == "始まらない"
    assert result.status == "matched"
    assert result.candidates[0].headword == "始まる"
    assert result.candidates[0].reading == "はじまる"
    assert result.candidates[0].definitions == ("to begin",)
    assert result.candidates[0].match_kind == "lemma"


def test_lookup_dictionary_expression_resolves_progressive_verb_to_its_lemma() -> None:
    entry = dictionary_entry("2", "食べる", "たべる", "to eat")

    result = lookup_dictionary_expression(
        "食べている",
        FakeDictionaryProvider({"食べる": [entry]}),
        FakeMorphologyAnalyzer({"食べている": [LemmaCandidate("食べる", "タベル", "動詞")]}),
    )

    assert result.status == "matched"
    assert result.candidates[0].headword == "食べる"
    assert result.candidates[0].source_expression == "食べている"


def test_lookup_dictionary_expression_uses_an_exact_match_for_non_inflected_expression() -> None:
    entry = dictionary_entry("3", "経験", "けいけん", "experience")

    result = lookup_dictionary_expression(
        "経験",
        FakeDictionaryProvider({"経験": [entry]}),
        FakeMorphologyAnalyzer({"経験": []}),
    )

    assert result.status == "matched"
    assert result.candidates[0].headword == "経験"
    assert result.candidates[0].match_kind == "exact"


def test_lookup_dictionary_expression_marks_several_dictionary_entries_for_review() -> None:
    first_entry = dictionary_entry("4", "開く", "あく", "to open")
    second_entry = dictionary_entry("5", "開く", "ひらく", "to open")

    result = lookup_dictionary_expression(
        "開く",
        FakeDictionaryProvider({"開く": [first_entry, second_entry]}),
        FakeMorphologyAnalyzer({"開く": []}),
    )

    assert result.status == "needs-review"
    assert [(candidate.headword, candidate.reading) for candidate in result.candidates] == [
        ("開く", "あく"),
        ("開く", "ひらく"),
    ]


def test_lookup_dictionary_expression_reports_not_found_when_no_candidate_matches() -> None:
    result = lookup_dictionary_expression(
        "見つからない語",
        FakeDictionaryProvider({}),
        FakeMorphologyAnalyzer({"見つからない語": []}),
    )

    assert result.status == "not-found"
    assert result.candidates == ()
