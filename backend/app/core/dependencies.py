"""Provides replaceable backend service dependencies for API route handlers."""

from functools import lru_cache

from app.core.config import get_settings
from app.services.ocr import OcrProvider
from app.services.paddle_ocr import PaddleOcrProvider


@lru_cache
def get_ocr_provider() -> OcrProvider:
    settings = get_settings()
    return PaddleOcrProvider(
        language=settings.ocr_language,
        device=settings.ocr_device,
    )
