"""Processes page images independently and preserves batch-level partial successes."""

from dataclasses import dataclass
from typing import Literal

from app.services.fallback_ocr import FallbackOcrConfig
from app.services.highlight_detection import HighlightDetectionConfig, ImageDecodingError
from app.services.ocr import OcrProcessingError, OcrProvider, OcrProviderUnavailableError
from app.services.region_matching import RegionMatchingConfig
from app.services.text_extraction import TextExtractionResult, extract_highlighted_text


@dataclass(frozen=True)
class BatchExtractionSuccess:
    image_id: str
    file_name: str
    order: int
    status: Literal["completed", "needs-review"]
    extraction: TextExtractionResult


@dataclass(frozen=True)
class BatchExtractionFailure:
    image_id: str
    file_name: str
    order: int
    status: Literal["failed"]
    error_code: str
    error_message: str


BatchExtractionImageResult = BatchExtractionSuccess | BatchExtractionFailure


def extract_batch_images(
    images: list[tuple[str, str, bytes]],
    ocr_provider: OcrProvider,
    highlight_config: HighlightDetectionConfig,
    matching_config: RegionMatchingConfig,
    fallback_config: FallbackOcrConfig,
) -> list[BatchExtractionImageResult]:
    results: list[BatchExtractionImageResult] = []
    for order, (image_id, file_name, image_bytes) in enumerate(images, start=1):
        try:
            extraction = extract_highlighted_text(
                image_bytes,
                ocr_provider,
                highlight_config=highlight_config,
                matching_config=matching_config,
                fallback_config=fallback_config,
            )
        except OcrProviderUnavailableError:
            results.append(
                BatchExtractionFailure(
                    image_id=image_id,
                    file_name=file_name,
                    order=order,
                    status="failed",
                    error_code="ocr-provider-unavailable",
                    error_message="The local OCR provider is unavailable for this page.",
                )
            )
            continue
        except (ImageDecodingError, OcrProcessingError):
            results.append(
                BatchExtractionFailure(
                    image_id=image_id,
                    file_name=file_name,
                    order=order,
                    status="failed",
                    error_code="image-processing-failed",
                    error_message="This page could not be processed. You can retry it later.",
                )
            )
            continue

        needs_review = any(match.status != "matched" for match in extraction.region_matches)
        results.append(
            BatchExtractionSuccess(
                image_id=image_id,
                file_name=file_name,
                order=order,
                status="needs-review" if needs_review else "completed",
                extraction=extraction,
            )
        )
    return results
