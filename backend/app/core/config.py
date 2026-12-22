"""Loads environment-based settings used throughout the backend application."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="APP_",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Tango Tori API"
    app_env: Literal["development", "test", "production"] = "development"
    app_debug: bool = False
    api_v1_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:3000"]
    highlight_hue_min: int = 18
    highlight_hue_max: int = 42
    highlight_saturation_min: int = 65
    highlight_value_min: int = 110
    highlight_min_region_area_pixels: int = 80
    highlight_min_region_area_ratio: float = 0.00008
    highlight_morphology_kernel_size: int = 5
    highlight_merge_gap_ratio: float = 0.008
    highlight_detected_confidence_threshold: float = 0.7
    ocr_language: str = "japan"
    ocr_device: str = "cpu"
    ocr_minimum_match_overlap: float = 0.2
    ocr_minimum_confirmed_unit_overlap: float = 0.75
    ocr_confident_match_overlap: float = 0.45
    ocr_confident_text_score: float = 0.75
    ocr_maximum_text_outside_highlight: float = 0.5
    ocr_fallback_horizontal_padding_ratio: float = 1.0
    ocr_fallback_vertical_padding_ratio: float = 0.75
    ocr_fallback_target_short_side_pixels: int = 640
    ocr_fallback_maximum_scale: float = 3.0
    jmdict_path: str | None = None
    jmdict_example_path: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
