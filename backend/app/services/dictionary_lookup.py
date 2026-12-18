"""Resolves reviewed source expressions to offline dictionary candidates and headwords."""

from dataclasses import dataclass
from typing import Literal

from app.services.dictionary import DictionaryEntry, DictionaryProvider
from app.services.morphology import LemmaCandidate, MorphologyAnalyzer

LookupStatus = Literal["matched", "needs-review", "not-found"]
MatchKind = Literal["exact", "lemma"]


@dataclass(frozen=True)
class DictionaryLookupCandidate:
    entry_id: str
    source_expression: str
    headword: str
    reading: str | None
    definitions: tuple[str, ...]
    parts_of_speech: tuple[str, ...]
    match_kind: MatchKind


@dataclass(frozen=True)
class DictionaryLookupResult:
    source_expression: str
    status: LookupStatus
    candidates: tuple[DictionaryLookupCandidate, ...]


def lookup_dictionary_expression(
    expression: str,
    dictionary_provider: DictionaryProvider,
    morphology_analyzer: MorphologyAnalyzer,
) -> DictionaryLookupResult:
    """Resolve one reviewed occurrence without replacing the text found on its source page."""
    source_expression = expression.strip()
    lemma_candidates = morphology_analyzer.find_lemmas(source_expression)
    is_inflected_expression = any(
        lemma_candidate.lemma != source_expression for lemma_candidate in lemma_candidates
    )

    candidate_matches: list[DictionaryLookupCandidate] = []
    if is_inflected_expression:
        for lemma_candidate in lemma_candidates:
            candidate_matches.extend(
                _entry_candidates(
                    dictionary_provider.lookup(lemma_candidate.lemma),
                    source_expression,
                    "lemma",
                    lemma_candidate,
                )
            )
    else:
        candidate_matches.extend(
            _entry_candidates(
                dictionary_provider.lookup(source_expression),
                source_expression,
                "exact",
                None,
            )
        )

    unique_candidates = _deduplicate_candidates(candidate_matches)
    status: LookupStatus
    if not unique_candidates:
        status = "not-found"
    elif len(unique_candidates) == 1:
        status = "matched"
    else:
        status = "needs-review"
    return DictionaryLookupResult(
        source_expression=source_expression,
        status=status,
        candidates=tuple(unique_candidates),
    )


def _entry_candidates(
    entries: list[DictionaryEntry],
    source_expression: str,
    match_kind: MatchKind,
    lemma_candidate: LemmaCandidate | None,
) -> list[DictionaryLookupCandidate]:
    candidates: list[DictionaryLookupCandidate] = []
    for entry in entries:
        headword = _select_headword(entry, lemma_candidate)
        if headword is None:
            continue
        definitions = tuple(
            definition for sense in entry.senses for definition in sense.definitions
        )
        parts_of_speech = tuple(
            dict.fromkeys(
                part_of_speech for sense in entry.senses for part_of_speech in sense.parts_of_speech
            )
        )
        if not definitions:
            continue
        candidates.append(
            DictionaryLookupCandidate(
                entry_id=entry.id,
                source_expression=source_expression,
                headword=headword,
                reading=_select_reading(entry, lemma_candidate),
                definitions=definitions,
                parts_of_speech=parts_of_speech,
                match_kind=match_kind,
            )
        )
    return candidates


def _select_headword(entry: DictionaryEntry, lemma_candidate: LemmaCandidate | None) -> str | None:
    if lemma_candidate is not None and lemma_candidate.lemma in entry.headwords:
        return lemma_candidate.lemma
    if entry.headwords:
        return entry.headwords[0]
    return entry.readings[0] if entry.readings else None


def _select_reading(entry: DictionaryEntry, lemma_candidate: LemmaCandidate | None) -> str | None:
    if lemma_candidate is not None and lemma_candidate.reading in entry.readings:
        return lemma_candidate.reading
    return entry.readings[0] if entry.readings else None


def _deduplicate_candidates(
    candidates: list[DictionaryLookupCandidate],
) -> list[DictionaryLookupCandidate]:
    unique_candidates: list[DictionaryLookupCandidate] = []
    seen_keys: set[tuple[str, str, str]] = set()
    for candidate in candidates:
        key = (candidate.entry_id, candidate.headword, candidate.match_kind)
        if key in seen_keys:
            continue
        seen_keys.add(key)
        unique_candidates.append(candidate)
    return unique_candidates
