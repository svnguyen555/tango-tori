"""Verifies local JMdict example sentence XML is parsed without network access."""

from pathlib import Path

import pytest

from app.services.example_sentences import ExampleSentenceProviderUnavailableError
from app.services.jmdict_example_provider import JmdictExampleProvider


def test_jmdict_example_provider_returns_japanese_english_pair(tmp_path: Path) -> None:
    example_path = tmp_path / "JMdict_e_examp.xml"
    example_path.write_text(
        """<?xml version="1.0" encoding="UTF-8"?>
<JMdict>
  <entry>
    <ent_seq>1000000</ent_seq>
    <sense>
      <example>
        <ex_sent xml:lang="jpn">経験を積んだ。</ex_sent>
        <ex_sent xml:lang="eng">I gained experience.</ex_sent>
      </example>
    </sense>
  </entry>
</JMdict>
""",
        encoding="utf-8",
    )

    examples = JmdictExampleProvider(str(example_path)).lookup("1000000")

    assert examples[0].sentence == "経験を積んだ。"
    assert examples[0].translation == "I gained experience."
    assert examples[0].source == "Tatoeba"


def test_jmdict_example_provider_reports_missing_configured_data() -> None:
    provider = JmdictExampleProvider(None)

    with pytest.raises(ExampleSentenceProviderUnavailableError, match="not configured"):
        provider.lookup("1000000")
