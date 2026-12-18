"""Verifies the local Japanese morphology adapter returns plain forms for common inflections."""

from app.services.morphology import FugashiMorphologyAnalyzer


def test_fugashi_morphology_resolves_negative_verb_to_plain_form() -> None:
    analyzer = FugashiMorphologyAnalyzer()

    candidates = analyzer.find_lemmas("始まらない")

    assert candidates[0].lemma == "始まる"


def test_fugashi_morphology_resolves_progressive_verb_to_plain_form() -> None:
    analyzer = FugashiMorphologyAnalyzer()

    candidates = analyzer.find_lemmas("食べている")

    assert [candidate.lemma for candidate in candidates] == ["食べる"]
