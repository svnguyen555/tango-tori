<!-- Describes the backend service and its currently available API operations. -->

# Tango Tori backend

FastAPI service for Tango Tori. See the repository root `README.md` for setup and development instructions.

## Available endpoints

- `GET /api/v1/health` reports whether the service is running.
- `POST /api/v1/images/highlight-detection` accepts one JPEG, PNG, or WebP image and returns candidate yellow-highlight regions. The image is processed in memory and is not permanently retained.
- `POST /api/v1/images/text-extraction` runs full-page Japanese OCR and spatially matches OCR boxes to detected highlights. It returns matched, uncertain, and unmatched regions without discarding failed matches.
- `POST /api/v1/batches/text-extractions` processes multiple submitted page images independently. It preserves image order and stable source IDs, returns per-image extraction reports, and preserves successful images when another image fails validation or processing.

Text extraction keeps PaddleOCR's fine-grained text units so a highlight can select part of a long vertical column. A match returns `candidate_text` only when the primary expression is sufficiently trustworthy. Possible furigana is returned separately as `reading_text`, rejected guesses remain in `alternatives`, and `review_reasons` explain why a region needs correction. An inferred reading is not considered user-confirmed.

When full-page OCR cannot resolve a highlighted region, the service retries OCR on an expanded and upscaled crop around that highlight. A successful retry sets `used_fallback_ocr` on the match, while a failed retry preserves the original uncertain result instead of failing the complete image.

The highlight detector does not perform OCR or claim that a detected region contains a particular word. Its HSV color range and cleanup settings can be adjusted through the variables in `.env.example`.

## Local Japanese OCR setup

Install the optional PaddleOCR dependencies into the backend virtual environment:

```powershell
python -m pip install -e ".[ocr,dev]"
```

The first real OCR request may download Japanese recognition models into PaddleOCR's user cache. The models and uploaded page image are not stored in this repository. Keep `APP_OCR_DEVICE=cpu` unless a supported Paddle device is deliberately configured.

## Local detection overlay

Use the local overlay tool to draw green boxes around likely highlights and orange boxes around uncertain candidates. Keep private book photos outside the repository and provide explicit input and output paths:

```powershell
python -m app.tools.highlight_overlay `
  "C:\Users\your-name\Pictures\page.jpg" `
  "C:\Users\your-name\Pictures\page-overlay.jpg"
```

The tool prints likely and uncertain region counts plus calibration warnings. It does not copy the source image into the project.