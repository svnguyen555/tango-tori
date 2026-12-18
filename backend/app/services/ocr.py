"""Defines provider-independent models and behavior for full-page OCR."""

from dataclasses import dataclass
from typing import Literal, Protocol

from numpy.typing import NDArray

from app.services.highlight_detection import BoundingBox

TextOrientation = Literal["horizontal", "vertical", "unknown"]


@dataclass(frozen=True)
class OcrPoint:
    x: int
    y: int


@dataclass(frozen=True)
class OcrTextBlock:
    id: str
    text: str
    confidence: float
    bounding_box: BoundingBox
    polygon: tuple[OcrPoint, ...]
    orientation: TextOrientation
    text_units: tuple["OcrTextUnit", ...] = ()


@dataclass(frozen=True)
class OcrTextUnit:
    id: str
    parent_block_id: str
    text: str
    confidence: float
    bounding_box: BoundingBox


@dataclass(frozen=True)
class OcrPageResult:
    blocks: list[OcrTextBlock]
    warnings: list[str]


class OcrProvider(Protocol):
    def recognize(self, image: NDArray) -> OcrPageResult:
        """Recognize text across one complete decoded page image."""


class OcrProviderUnavailableError(Exception):
    """Raised when the configured local OCR provider cannot be initialized."""


class OcrProcessingError(Exception):
    """Raised when the OCR provider fails while processing a page."""
