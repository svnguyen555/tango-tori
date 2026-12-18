"""Creates a local image overlay for visually reviewing highlight detection results."""

import argparse
from pathlib import Path

import cv2
from numpy.typing import NDArray

from app.services.highlight_detection import (
    HighlightDetectionResult,
    decode_image,
    detect_highlighted_regions,
)


def draw_detection_overlay(
    image_bytes: bytes, detection_result: HighlightDetectionResult
) -> NDArray:
    image = decode_image(image_bytes).copy()
    for region in detection_result.regions:
        box = region.bounding_box
        color = (67, 139, 45) if region.status == "detected" else (0, 140, 255)
        cv2.rectangle(
            image,
            (box.x, box.y),
            (box.x + box.width, box.y + box.height),
            color,
            thickness=max(2, round(min(image.shape[:2]) * 0.002)),
        )
        cv2.putText(
            image,
            f"{region.id} {region.status} {region.confidence:.2f}",
            (box.x, max(20, box.y - 8)),
            cv2.FONT_HERSHEY_SIMPLEX,
            max(0.5, min(image.shape[:2]) / 1_500),
            color,
            thickness=2,
            lineType=cv2.LINE_AA,
        )
    return image


def write_detection_overlay(input_path: Path, output_path: Path) -> HighlightDetectionResult:
    image_bytes = input_path.read_bytes()
    detection_result = detect_highlighted_regions(image_bytes)
    overlay = draw_detection_overlay(image_bytes, detection_result)
    output_suffix = output_path.suffix.lower()
    if output_suffix not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise ValueError("The overlay output must use a JPEG, PNG, or WebP extension.")

    was_encoded, encoded_overlay = cv2.imencode(output_suffix, overlay)
    if not was_encoded:
        raise ValueError("OpenCV could not encode the requested overlay format.")
    output_path.write_bytes(encoded_overlay.tobytes())
    return detection_result


def _parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Draw detected and uncertain highlight boxes over a local page image."
    )
    parser.add_argument("input_path", type=Path, help="Path to the source page image.")
    parser.add_argument("output_path", type=Path, help="Path for the generated overlay image.")
    return parser.parse_args()


def main() -> None:
    arguments = _parse_arguments()
    detection_result = write_detection_overlay(arguments.input_path, arguments.output_path)
    detected_count = sum(region.status == "detected" for region in detection_result.regions)
    uncertain_count = len(detection_result.regions) - detected_count
    print(f"Detected regions: {detected_count}")
    print(f"Uncertain regions: {uncertain_count}")
    for warning in detection_result.warnings:
        print(f"Warning: {warning}")
    print(f"Overlay written to: {arguments.output_path}")


if __name__ == "__main__":
    main()
