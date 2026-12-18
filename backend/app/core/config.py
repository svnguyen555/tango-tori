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
    highlight_saturation_min: int = 45
    highlight_value_min: int = 110
    highlight_min_region_area_pixels: int = 80
    highlight_morphology_kernel_size: int = 5


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
