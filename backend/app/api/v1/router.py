"""Combines the versioned API route modules into one router."""

from fastapi import APIRouter

from app.api.v1.routes.anki_export import router as anki_export_router
from app.api.v1.routes.batch_extraction import router as batch_extraction_router
from app.api.v1.routes.dictionary import router as dictionary_router
from app.api.v1.routes.example_sentences import router as example_sentences_router
from app.api.v1.routes.health import router as health_router
from app.api.v1.routes.highlight_detection import router as highlight_detection_router
from app.api.v1.routes.text_extraction import router as text_extraction_router

api_router = APIRouter()
api_router.include_router(health_router, tags=["health"])
api_router.include_router(highlight_detection_router, prefix="/images", tags=["images"])
api_router.include_router(text_extraction_router, prefix="/images", tags=["images"])
api_router.include_router(batch_extraction_router, prefix="/batches", tags=["batches"])
api_router.include_router(dictionary_router, tags=["dictionary"])
api_router.include_router(example_sentences_router, tags=["examples"])
api_router.include_router(anki_export_router, tags=["anki"])
