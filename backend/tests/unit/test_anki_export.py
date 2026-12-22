"""Verifies Anki package generation keeps reviewed cards valid and deduplicated."""

from io import BytesIO
from pathlib import Path
from sqlite3 import connect
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import pytest

from app.services.anki_export import (
    CARD_CSS,
    CARD_TEMPLATES,
    AnkiExportCard,
    AnkiPackageError,
    _sentence_field,
    create_anki_package,
    validate_export_cards,
)


def test_create_anki_package_generates_a_valid_package_for_unique_cards() -> None:
    package = create_anki_package(
        "Japanese::Reading",
        [
            AnkiExportCard(
                expression="経験",
                sentence="経験を積んだ。",
                reading="けいけん",
                definition="experience",
                source="進撃の巨人",
                sentence_translation="I gained experience.",
                sentence_source="Tatoeba",
            )
        ],
    )

    with ZipFile(BytesIO(package)) as archive:
        assert "collection.anki2" in archive.namelist()


def test_create_anki_package_removes_duplicate_normalized_expressions() -> None:
    package = create_anki_package(
        "Reading",
        [
            AnkiExportCard("経験", "経験を積んだ。", "けいけん", "experience", None),
            AnkiExportCard(" 経験 ", "別の文。", "けいけん", "another experience", None),
        ],
    )

    with TemporaryDirectory() as temporary_directory:
        collection_path = Path(temporary_directory) / "collection.anki2"
        with ZipFile(BytesIO(package)) as archive:
            collection_path.write_bytes(archive.read("collection.anki2"))
        database = connect(collection_path)
        try:
            note_count = database.execute("SELECT COUNT(*) FROM notes").fetchone()[0]
        finally:
            database.close()

    assert note_count == 1


def test_create_anki_package_rejects_cards_without_a_required_reading() -> None:
    with pytest.raises(AnkiPackageError, match="経験 needs a reading"):
        create_anki_package(
            "Reading",
            [AnkiExportCard("経験", "経験を積んだ。", "", "experience", None)],
        )


def test_anki_card_template_centers_the_front_and_supports_night_mode() -> None:
    assert 'class="front"' in CARD_TEMPLATES[0]["qfmt"]
    assert ".front { text-align: center; }" in CARD_CSS
    assert ".nightMode .sentence" in CARD_CSS
    assert "{{#SentenceTranslation}}" in CARD_TEMPLATES[0]["afmt"]
    assert "Example translation:" in CARD_TEMPLATES[0]["afmt"]
    assert "Example source:" in CARD_TEMPLATES[0]["afmt"]
    assert "Word source:" in CARD_TEMPLATES[0]["afmt"]
    assert "{{SentenceSource}}" in CARD_TEMPLATES[0]["afmt"]
    assert ".sentence-translation {" in CARD_CSS
    assert ".example-label" in CARD_CSS
    assert ".nightMode .sentence-translation" in CARD_CSS
    assert ".card {\n  background:" not in CARD_CSS
    assert ".nightMode.card { background:" not in CARD_CSS


def test_validate_export_cards_normalizes_the_legacy_tatoeba_source_label() -> None:
    card = AnkiExportCard(
        expression="経験",
        sentence="経験を積んだ。",
        reading="けいけん",
        definition="experience",
        source=None,
        sentence_source="JMdict example sentence (Tatoeba)",
    )

    assert validate_export_cards([card])[0].sentence_source == "Tatoeba"


def test_sentence_field_highlights_the_first_escaped_expression_match() -> None:
    assert _sentence_field("経験&経験を積んだ。", "経験&") == (
        '<span class="expression-highlight">経験&amp;</span>経験を積んだ。'
    )
