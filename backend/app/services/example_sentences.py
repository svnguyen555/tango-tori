"""Defines local example-sentence data used as an optional context fallback."""

from dataclasses import dataclass
from typing import Protocol


class ExampleSentenceProviderUnavailableError(RuntimeError):
    """Raised when configured local example-sentence data cannot be loaded."""


@dataclass(frozen=True)
class ExampleSentence:
    """Represents one Japanese example sentence and its paired English translation."""

    sentence: str
    translation: str
    source: str


class ExampleSentenceProvider(Protocol):
    """Retrieves locally stored example sentence pairs by JMdict entry identifier."""

    def lookup(self, entry_id: str) -> list[ExampleSentence]:
        """Return example sentence pairs associated with one JMdict entry."""
