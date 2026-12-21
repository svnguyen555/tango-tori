"""Runs local OCR repeatedly to identify unstable detection, recognition, and text matching."""

import argparse
import hashlib
import json
from dataclasses import asdict, is_dataclass
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.services.fallback_ocr import FallbackOcrConfig
from app.services.ocr import OcrProvider
from app.services.paddle_ocr import PaddleOcrProvider
from app.services.region_matching import RegionMatchingConfig
from app.services.text_extraction import TextExtractionResult, extract_highlighted_text


def _json_value(value: Any) -> Any:
    if is_dataclass(value):
        return {key: _json_value(item) for key, item in asdict(value).items()}
    if isinstance(value, list | tuple):
        return [_json_value(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    return value


def extraction_snapshot(extraction: TextExtractionResult) -> dict[str, Any]:
    return _json_value(
        {
            "highlight_detection": extraction.highlight_detection,
            "ocr_page": extraction.ocr_page,
            "region_matches": extraction.region_matches,
            "warnings": extraction.warnings,
        }
    )


def run_repeatability_check(
    image_bytes: bytes,
    ocr_provider: OcrProvider,
    runs: int,
) -> list[dict[str, Any]]:
    if runs < 2:
        raise ValueError("Repeatability checks require at least two runs.")
    settings = get_settings()
    snapshots = []
    for _ in range(runs):
        extraction = extract_highlighted_text(
            image_bytes,
            ocr_provider,
            matching_config=RegionMatchingConfig(
                minimum_overlap=settings.ocr_minimum_match_overlap,
                minimum_confirmed_unit_overlap=settings.ocr_minimum_confirmed_unit_overlap,
                confident_overlap=settings.ocr_confident_match_overlap,
                confident_text_score=settings.ocr_confident_text_score,
                maximum_text_outside_highlight=settings.ocr_maximum_text_outside_highlight,
            ),
            fallback_config=FallbackOcrConfig(
                horizontal_padding_ratio=settings.ocr_fallback_horizontal_padding_ratio,
                vertical_padding_ratio=settings.ocr_fallback_vertical_padding_ratio,
                target_short_side_pixels=settings.ocr_fallback_target_short_side_pixels,
                maximum_scale=settings.ocr_fallback_maximum_scale,
            ),
        )
        snapshots.append(extraction_snapshot(extraction))
    return snapshots


def _snapshot_hash(snapshot: dict[str, Any]) -> str:
    serialized = json.dumps(snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run local Tango Tori OCR repeatedly and report output stability."
    )
    parser.add_argument(
        "input_path", type=Path, help="Path to a local JPEG, PNG, or WebP page image."
    )
    parser.add_argument(
        "--runs", type=int, default=10, help="Number of extraction runs; defaults to 10."
    )
    parser.add_argument(
        "--report-path",
        type=Path,
        help="Optional local JSON path for detailed OCR text and matching snapshots.",
    )
    return parser.parse_args()


def main() -> None:
    arguments = _parse_arguments()
    image_bytes = arguments.input_path.read_bytes()
    settings = get_settings()
    provider = PaddleOcrProvider(language=settings.ocr_language, device=settings.ocr_device)
    snapshots = run_repeatability_check(image_bytes, provider, arguments.runs)
    snapshot_hashes = [_snapshot_hash(snapshot) for snapshot in snapshots]
    distinct_hashes = sorted(set(snapshot_hashes))
    print(f"Runs: {arguments.runs}")
    print(f"Distinct complete extraction outputs: {len(distinct_hashes)}")
    if len(distinct_hashes) == 1:
        print("Result: stable")
    else:
        print(
            "Result: changed; write a report to compare detection, OCR blocks, and region matches."
        )
    if arguments.report_path is not None:
        report = {
            "input_sha256": hashlib.sha256(image_bytes).hexdigest(),
            "snapshot_hashes": snapshot_hashes,
            "snapshots": snapshots,
        }
        arguments.report_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(f"Detailed local report written to: {arguments.report_path}")


if __name__ == "__main__":
    main()
