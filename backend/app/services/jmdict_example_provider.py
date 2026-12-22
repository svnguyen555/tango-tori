"""Loads example sentence pairs from an optional local JMdict example XML file."""

from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

from app.services.example_sentences import (
    ExampleSentence,
    ExampleSentenceProviderUnavailableError,
)

_XML_LANGUAGE = "{http://www.w3.org/XML/1998/namespace}lang"
_EXAMPLE_SOURCE = "Tatoeba"


class JmdictExampleProvider:
    """Provides offline Japanese-English examples keyed by legacy JMdict entry identifiers."""

    def __init__(self, example_path: str | None) -> None:
        self._example_path = Path(example_path) if example_path else None
        self._examples_by_entry_id: dict[str, tuple[ExampleSentence, ...]] | None = None

    def lookup(self, entry_id: str) -> list[ExampleSentence]:
        self._ensure_loaded()
        assert self._examples_by_entry_id is not None
        return list(self._examples_by_entry_id.get(entry_id, ()))

    def _ensure_loaded(self) -> None:
        if self._examples_by_entry_id is not None:
            return
        if self._example_path is None:
            raise ExampleSentenceProviderUnavailableError(
                "Local JMdict example data is not configured. "
                "Set APP_JMDICT_EXAMPLE_PATH to a JMdict_e_examp XML file."
            )
        if not self._example_path.is_file():
            raise ExampleSentenceProviderUnavailableError(
                "Configured local JMdict example data could not be found. "
                "Check APP_JMDICT_EXAMPLE_PATH."
            )

        examples_by_entry_id: defaultdict[str, list[ExampleSentence]] = defaultdict(list)
        try:
            for _event, element in ElementTree.iterparse(self._example_path, events=("end",)):
                if element.tag != "entry":
                    continue
                entry_id = element.findtext("ent_seq")
                if entry_id is not None:
                    examples_by_entry_id[entry_id].extend(_parse_examples(element))
                element.clear()
        except ElementTree.ParseError as error:
            raise ExampleSentenceProviderUnavailableError(
                "Configured local JMdict example data could not be parsed as JMdict XML."
            ) from error

        self._examples_by_entry_id = {
            entry_id: tuple(examples) for entry_id, examples in examples_by_entry_id.items()
        }


def _parse_examples(entry: ElementTree.Element) -> list[ExampleSentence]:
    examples = []
    for example in entry.findall("sense/example"):
        sentences_by_language = {
            sentence.attrib.get(_XML_LANGUAGE): sentence.text.strip()
            for sentence in example.findall("ex_sent")
            if sentence.text is not None and sentence.text.strip()
        }
        japanese_sentence = sentences_by_language.get("jpn")
        english_translation = sentences_by_language.get("eng")
        if japanese_sentence and english_translation:
            examples.append(
                ExampleSentence(
                    sentence=japanese_sentence,
                    translation=english_translation,
                    source=_EXAMPLE_SOURCE,
                )
            )
    return examples
