"""Builds Anki package files from reviewed Tango Tori vocabulary cards."""

from dataclasses import dataclass
from html import escape
from pathlib import Path
from tempfile import TemporaryDirectory
from unicodedata import normalize
from zlib import crc32

import genanki

ANKI_MODEL_ID = 1_702_145_901
ANKI_DECK_ID_OFFSET = 1_000_000_000
_LEGACY_EXAMPLE_SOURCE = "JMdict example sentence (Tatoeba)"
_EXAMPLE_SOURCE = "Tatoeba"

CARD_FIELDS = (
    "Expression",
    "Sentence",
    "SentenceTranslation",
    "SentenceSource",
    "Reading",
    "Definition",
    "Source",
)

CARD_TEMPLATES = [
    {
        "name": "Recognition",
        "qfmt": (
            '<div class="front"><div class="expression">{{Expression}}</div>'
            '<div class="sentence">{{Sentence}}</div></div>'
        ),
        "afmt": (
            '{{FrontSide}}<hr id=answer><div class="reading">{{Reading}}</div>'
            '<div class="definition">{{Definition}}</div>{{#SentenceTranslation}}'
            '<div class="sentence-translation"><span class="example-label">'
            "Example translation:</span> "
            "{{SentenceTranslation}}</div>"
            "{{/SentenceTranslation}}"
            '{{#SentenceSource}}<div class="sentence-source">Example source: {{SentenceSource}}'
            "</div>{{/SentenceSource}}{{#Source}}"
            '<div class="source">Word source: {{Source}}</div>{{/Source}}'
        ),
    }
]

CARD_CSS = """
.card {
  color: #28332d;
  font-family: -apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic ProN",
    "Yu Gothic", sans-serif;
  font-size: 22px;
  line-height: 1.55;
  padding: 24px;
  text-align: left;
}
.front { text-align: center; }
.expression { font-size: 26px; font-weight: 700; }
.sentence { color: #46564d; font-size: 18px; margin-top: 18px; }
.reading { color: #315b3d; font-size: 20px; font-weight: 600; }
.definition { margin-top: 14px; }
.sentence-translation {
  border-left: 3px solid #8cad92;
  color: #46564d;
  font-size: 16px;
  margin-top: 18px;
  padding-left: 12px;
}
.example-label { color: #315b3d; font-weight: 700; }
.sentence-source { color: #46564d; font-size: 14px; margin-top: 8px; }
.source { color: #46564d; font-size: 14px; margin-top: 20px; }
.expression-highlight {
  background: #f4d36a;
  border-radius: 0.2em;
  color: #28332d;
  padding: 0 0.12em;
}
.nightMode.card { color: #f8f4e9; }
.nightMode .sentence,
.nightMode .reading,
.nightMode .sentence-translation,
.nightMode .sentence-source,
.nightMode .source { color: #e1e9df; }
.nightMode .definition { color: #fffdf7; }
.nightMode .example-label { color: #b7d6b9; }
.nightMode .expression-highlight { background: #c79826; color: #1e2420; }
"""


class AnkiPackageError(ValueError):
    """Raised when reviewed vocabulary cannot be converted into an Anki package."""


@dataclass(frozen=True)
class AnkiExportCard:
    """Represents one reviewed vocabulary note ready for Anki export."""

    expression: str
    sentence: str
    reading: str
    definition: str
    source: str | None
    sentence_translation: str = ""
    sentence_source: str | None = None


def normalize_expression(expression: str) -> str:
    """Normalize an expression for duplicate detection within an export."""
    return normalize("NFKC", expression).strip().casefold()


def _normalized_sentence_source(source: str | None) -> str | None:
    if source is None:
        return None
    normalized_source = source.strip()
    if not normalized_source:
        return None
    return _EXAMPLE_SOURCE if normalized_source == _LEGACY_EXAMPLE_SOURCE else normalized_source


def validate_export_cards(cards: list[AnkiExportCard]) -> list[AnkiExportCard]:
    """Validate required note fields and remove duplicate expressions in input order."""
    validated_cards: list[AnkiExportCard] = []
    seen_expressions: set[str] = set()
    for card in cards:
        expression = card.expression.strip()
        reading = card.reading.strip()
        definition = card.definition.strip()
        if not expression:
            raise AnkiPackageError("Every card needs a Japanese expression before export.")
        if not reading:
            raise AnkiPackageError(f"{expression} needs a reading before export.")
        if not definition:
            raise AnkiPackageError(f"{expression} needs a definition before export.")

        normalized_expression = normalize_expression(expression)
        if normalized_expression in seen_expressions:
            continue
        seen_expressions.add(normalized_expression)
        validated_cards.append(
            AnkiExportCard(
                expression=expression,
                sentence=card.sentence.strip(),
                sentence_translation=card.sentence_translation.strip(),
                sentence_source=_normalized_sentence_source(card.sentence_source),
                reading=reading,
                definition=definition,
                source=card.source.strip() if card.source and card.source.strip() else None,
            )
        )
    if not validated_cards:
        raise AnkiPackageError("Add at least one reviewed vocabulary card before exporting.")
    return validated_cards


def _deck_id(deck_name: str) -> int:
    return ANKI_DECK_ID_OFFSET + (crc32(deck_name.encode("utf-8")) & 0x3FFFFFFF)


def _model() -> genanki.Model:
    return genanki.Model(
        ANKI_MODEL_ID,
        "Tango Tori Vocabulary",
        fields=[{"name": field_name} for field_name in CARD_FIELDS],
        templates=CARD_TEMPLATES,
        css=CARD_CSS,
    )


def _html_field(value: str) -> str:
    return escape(value, quote=False).replace("\n", "<br>")


def _sentence_field(sentence: str, expression: str) -> str:
    escaped_sentence = _html_field(sentence)
    escaped_expression = _html_field(expression)
    if not escaped_expression:
        return escaped_sentence
    return escaped_sentence.replace(
        escaped_expression,
        f'<span class="expression-highlight">{escaped_expression}</span>',
        1,
    )


def create_anki_package(deck_name: str, cards: list[AnkiExportCard]) -> bytes:
    """Create an APKG payload without retaining any generated package on the server."""
    cleaned_deck_name = deck_name.strip()
    if not cleaned_deck_name:
        raise AnkiPackageError("Enter an Anki deck name before exporting.")

    validated_cards = validate_export_cards(cards)
    deck = genanki.Deck(_deck_id(cleaned_deck_name), cleaned_deck_name)
    model = _model()
    for card in validated_cards:
        deck.add_note(
            genanki.Note(
                model=model,
                fields=[
                    _html_field(card.expression),
                    _sentence_field(card.sentence, card.expression),
                    _html_field(card.sentence_translation),
                    _html_field(card.sentence_source or ""),
                    _html_field(card.reading),
                    _html_field(card.definition),
                    _html_field(card.source or ""),
                ],
            )
        )

    with TemporaryDirectory(prefix="tango-tori-anki-") as temporary_directory:
        package_path = Path(temporary_directory) / "vocabulary.apkg"
        genanki.Package(deck).write_to_file(str(package_path))
        return package_path.read_bytes()
