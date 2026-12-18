"""Finds dictionary forms for Japanese expressions without changing their source text."""

from dataclasses import dataclass
from typing import Protocol


class MorphologyAnalyzerUnavailableError(RuntimeError):
    """Raised when the local Japanese morphology resources cannot be used."""


@dataclass(frozen=True)
class LemmaCandidate:
    lemma: str
    reading: str | None
    part_of_speech: str | None


class MorphologyAnalyzer(Protocol):
    """Extracts lexical dictionary-form candidates from reviewed Japanese text."""

    def find_lemmas(self, expression: str) -> list[LemmaCandidate]:
        """Return lexical lemma candidates in source-token order."""


class FugashiMorphologyAnalyzer:
    """Uses local Fugashi and UniDic data to identify lexical dictionary forms."""

    def __init__(self) -> None:
        try:
            from fugashi import Tagger
        except ImportError as error:
            raise MorphologyAnalyzerUnavailableError(
                "Local Japanese morphology resources are unavailable. "
                "Install fugashi with unidic-lite."
            ) from error

        self._tagger = Tagger()

    def find_lemmas(self, expression: str) -> list[LemmaCandidate]:
        lexical_parts_of_speech = {"動詞", "形容詞", "形状詞"}
        candidates: list[LemmaCandidate] = []
        seen_lemmas: set[str] = set()

        for token in self._tagger(expression):
            part_of_speech = getattr(token.feature, "pos1", None)
            part_of_speech_detail = getattr(token.feature, "pos2", None)
            lemma = getattr(token.feature, "lemma", None)
            reading = getattr(token.feature, "kanaBase", None)
            if (
                part_of_speech not in lexical_parts_of_speech
                or part_of_speech_detail == "非自立可能"
                or not lemma
                or lemma == "*"
            ):
                continue
            if lemma in seen_lemmas:
                continue
            seen_lemmas.add(lemma)
            candidates.append(
                LemmaCandidate(
                    lemma=lemma,
                    reading=reading if reading and reading != "*" else None,
                    part_of_speech=part_of_speech,
                )
            )

        return candidates
