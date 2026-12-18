"""Loads a configured local JMdict XML file and indexes entries for offline lookup."""

from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

from app.services.dictionary import (
    DictionaryEntry,
    DictionaryProviderUnavailableError,
    DictionarySense,
)

_XML_LANGUAGE = "{http://www.w3.org/XML/1998/namespace}lang"


class JmdictProvider:
    """Provides offline expression and reading lookups from a local JMdict XML file."""

    def __init__(self, dictionary_path: str | None) -> None:
        self._dictionary_path = Path(dictionary_path) if dictionary_path else None
        self._entries_by_id: dict[str, DictionaryEntry] | None = None
        self._entry_ids_by_expression: dict[str, tuple[str, ...]] | None = None

    def lookup(self, expression: str) -> list[DictionaryEntry]:
        self._ensure_loaded()
        assert self._entries_by_id is not None
        assert self._entry_ids_by_expression is not None
        return [
            self._entries_by_id[entry_id]
            for entry_id in self._entry_ids_by_expression.get(expression, ())
        ]

    def _ensure_loaded(self) -> None:
        if self._entries_by_id is not None:
            return
        if self._dictionary_path is None:
            raise DictionaryProviderUnavailableError(
                "Local JMdict data is not configured. Set APP_JMDICT_PATH to a JMdict XML file."
            )
        if not self._dictionary_path.is_file():
            raise DictionaryProviderUnavailableError(
                "Configured local JMdict data could not be found. Check APP_JMDICT_PATH."
            )

        entries_by_id: dict[str, DictionaryEntry] = {}
        entry_ids_by_expression: defaultdict[str, list[str]] = defaultdict(list)
        try:
            for _event, element in ElementTree.iterparse(self._dictionary_path, events=("end",)):
                if element.tag != "entry":
                    continue
                entry = _parse_entry(element)
                entries_by_id[entry.id] = entry
                for expression in {*entry.headwords, *entry.readings}:
                    entry_ids_by_expression[expression].append(entry.id)
                element.clear()
        except ElementTree.ParseError as error:
            raise DictionaryProviderUnavailableError(
                "Configured local JMdict data could not be parsed as JMdict XML."
            ) from error

        self._entries_by_id = entries_by_id
        self._entry_ids_by_expression = {
            expression: tuple(entry_ids)
            for expression, entry_ids in entry_ids_by_expression.items()
        }


def _parse_entry(element: ElementTree.Element) -> DictionaryEntry:
    entry_id = element.findtext("ent_seq")
    if entry_id is None:
        raise DictionaryProviderUnavailableError("JMdict contains an entry without an identifier.")

    headwords = tuple(
        written.text
        for written in element.findall("k_ele/keb")
        if written.text is not None and written.text.strip()
    )
    readings = tuple(
        reading.text
        for reading in element.findall("r_ele/reb")
        if reading.text is not None and reading.text.strip()
    )
    senses: list[DictionarySense] = []
    for sense in element.findall("sense"):
        definitions = tuple(
            gloss.text
            for gloss in sense.findall("gloss")
            if gloss.text is not None
            and gloss.text.strip()
            and gloss.attrib.get(_XML_LANGUAGE, "eng") == "eng"
        )
        if not definitions:
            continue
        senses.append(
            DictionarySense(
                definitions=definitions,
                parts_of_speech=tuple(
                    part_of_speech.text
                    for part_of_speech in sense.findall("pos")
                    if part_of_speech.text is not None
                ),
            )
        )

    return DictionaryEntry(
        id=entry_id,
        headwords=headwords,
        readings=readings,
        senses=tuple(senses),
    )
