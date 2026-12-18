"""Defines provider-independent dictionary entries used by vocabulary enrichment."""

from dataclasses import dataclass
from typing import Protocol


class DictionaryProviderUnavailableError(RuntimeError):
    """Raised when configured local dictionary data cannot be loaded."""


@dataclass(frozen=True)
class DictionarySense:
    definitions: tuple[str, ...]
    parts_of_speech: tuple[str, ...]


@dataclass(frozen=True)
class DictionaryEntry:
    id: str
    headwords: tuple[str, ...]
    readings: tuple[str, ...]
    senses: tuple[DictionarySense, ...]


class DictionaryProvider(Protocol):
    """Looks up Japanese headwords and readings in a local dictionary source."""

    def lookup(self, expression: str) -> list[DictionaryEntry]:
        """Return entries matching a written expression or reading."""
