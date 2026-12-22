"""Provides replaceable backend service dependencies for API route handlers."""

from functools import lru_cache

from app.core.config import get_settings
from app.services.dictionary import DictionaryProvider
from app.services.example_sentences import ExampleSentenceProvider
from app.services.jmdict_example_provider import JmdictExampleProvider
from app.services.jmdict_provider import JmdictProvider
from app.services.morphology import FugashiMorphologyAnalyzer, MorphologyAnalyzer
from app.services.ocr import OcrProvider
from app.services.paddle_ocr import PaddleOcrProvider


@lru_cache
def get_ocr_provider() -> OcrProvider:
    settings = get_settings()
    return PaddleOcrProvider(
        language=settings.ocr_language,
        device=settings.ocr_device,
    )


@lru_cache
def get_dictionary_provider() -> DictionaryProvider:
    """Create the configured offline JMdict provider once for the API process."""
    return JmdictProvider(get_settings().jmdict_path)


@lru_cache
def get_example_sentence_provider() -> ExampleSentenceProvider:
    """Create the configured offline JMdict example provider once for the API process."""
    return JmdictExampleProvider(get_settings().jmdict_example_path)


@lru_cache
def get_morphology_analyzer() -> MorphologyAnalyzer:
    """Create the local Japanese morphology analyzer once for the API process."""
    return FugashiMorphologyAnalyzer()
