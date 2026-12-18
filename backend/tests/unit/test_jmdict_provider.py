"""Verifies local JMdict XML entries are indexed without requiring a network request."""

from pathlib import Path

import pytest

from app.services.dictionary import DictionaryProviderUnavailableError
from app.services.jmdict_provider import JmdictProvider


def test_jmdict_provider_looks_up_written_forms_and_readings(tmp_path: Path) -> None:
    dictionary_path = tmp_path / "JMdict_e.xml"
    dictionary_path.write_text(
        """<?xml version="1.0" encoding="UTF-8"?>
<JMdict>
  <entry>
    <ent_seq>1000000</ent_seq>
    <k_ele><keb>始まる</keb></k_ele>
    <r_ele><reb>はじまる</reb></r_ele>
    <sense><pos>intransitive verb</pos><gloss xml:lang="eng">to begin</gloss></sense>
  </entry>
</JMdict>
""",
        encoding="utf-8",
    )
    provider = JmdictProvider(str(dictionary_path))

    written_match = provider.lookup("始まる")
    reading_match = provider.lookup("はじまる")

    assert written_match == reading_match
    assert written_match[0].headwords == ("始まる",)
    assert written_match[0].readings == ("はじまる",)
    assert written_match[0].senses[0].definitions == ("to begin",)


def test_jmdict_provider_reports_missing_configured_data() -> None:
    provider = JmdictProvider(None)

    with pytest.raises(DictionaryProviderUnavailableError, match="not configured"):
        provider.lookup("始まる")
