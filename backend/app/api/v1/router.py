from fastapi import APIRouter

from app.api.v1.routes.health import router as health_router
from app.api.v1.routes.highlight_detection import router as highlight_detection_router

api_router = APIRouter()
api_router.include_router(health_router, tags=["health"])
api_router.include_router(highlight_detection_router, prefix="/images", tags=["images"])
