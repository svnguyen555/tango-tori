<!-- Describes the backend service and its currently available API operations. -->

# Tango Tori backend

FastAPI service for Tango Tori. See the repository root `README.md` for setup and development instructions.

## Available endpoints

- `GET /api/v1/health` reports whether the service is running.
- `POST /api/v1/images/highlight-detection` accepts one JPEG, PNG, or WebP image and returns candidate yellow-highlight regions. The image is processed in memory and is not permanently retained.
- `POST /api/v1/images/text-extraction` runs full-page Japanese OCR and spatially matches OCR boxes to detected highlights. It returns matched, uncertain, and unmatched regions without discarding failed matches.
- `POST /api/v1/batches/text-extractions` processes multiple submitted page images independently. It preserves image order and stable source IDs, returns per-image extraction reports, and preserves successful images when another image fails validation or processing.
- `POST /api/v1/dictionary-lookups` resolves a reviewed expression through local Japanese morphology and configured local JMdict data. It preserves the source expression while returning a dictionary form, reading, definitions, and explicit ambiguous/no-match states.
- `POST /api/v1/example-sentences` returns one optional Japanese-English example pair from configured local `JMdict_e_examp` data for a selected dictionary entry.
- `POST /api/v1/anki-packages` accepts reviewed vocabulary cards and an Anki deck name, then returns a temporary `.apkg` download. Package artifacts are generated in a temporary directory and are not retained after the response is prepared.

Text extraction keeps PaddleOCR's fine-grained text units so a highlight can select part of a long vertical column. A match returns `candidate_text` only when the primary expression is sufficiently trustworthy. Possible furigana is returned separately as `reading_text`, rejected guesses remain in `alternatives`, and `review_reasons` explain why a region needs correction. An inferred reading is not considered user-confirmed.

When full-page OCR cannot resolve a highlighted region, the service retries OCR on an expanded and upscaled crop around that highlight. A successful retry sets `used_fallback_ocr` on the match, while a failed retry preserves the original uncertain result instead of failing the complete image.

The highlight detector does not perform OCR or claim that a detected region contains a particular word. Its HSV color range and cleanup settings can be adjusted through the variables in `.env.example`.

## Anki package export

Anki packages contain separate `Expression`, `Sentence`, `SentenceTranslation`, `SentenceSource`, `Reading`, `Definition`, and `Source` fields with a Tango Tori note type and recognition card template. The caller provides the internal deck name. Importing the package into an existing Anki deck with the same name adds the exported notes to that deck; a new name creates a new deck during import.

The frontend creates a user-visible filename in the form `Tango Tori [deck name] [date and time].apkg`. This download filename is separate from the internal deck name used by Anki.

## Local Japanese OCR setup

Install the optional PaddleOCR dependencies into the backend virtual environment:

```powershell
python -m pip install -e ".[ocr,dev]"
```

The first real OCR request may download Japanese recognition models into PaddleOCR's user cache. The models and uploaded page image are not stored in this repository. Keep `APP_OCR_DEVICE=cpu` unless a supported Paddle device is deliberately configured.

## Local dictionary setup

Dictionary lookup uses the installed Fugashi and UniDic-lite morphology resources plus a local JMdict XML file. The browser sends only the reviewed expression to Tango Tori's backend; it never downloads or parses JMdict.

1. Download the UTF-8 JMdict XML file from the Electronic Dictionary Research and Development Group (EDRDG).
2. Store it outside this repository, for example at `C:\Users\your-name\AppData\Local\TangoTori\JMdict_e.xml`.
3. Set `APP_JMDICT_PATH` in `backend/.env` to that absolute path.

JMdict is copyrighted data distributed subject to EDRDG's license conditions. Keep its license and required attribution with any deployment or redistributed dictionary copy. Tango Tori does not commit the dictionary data file to Git.

## Optional local example sentence setup

To use external Japanese-English examples in the review interface, download the legacy `JMdict_e_examp` XML file from EDRDG, keep it outside this repository, and set `APP_JMDICT_EXAMPLE_PATH` in `backend/.env`. These examples are linked to dictionary entries and are labeled as `Example source: Tatoeba` in Tango Tori; they never replace the original photographed-page context automatically. See the repository [third-party notices](../THIRD_PARTY_NOTICES.md) before redistributing dictionary or example data.

## Local detection overlay

Use the local overlay tool to draw green boxes around likely highlights and orange boxes around uncertain candidates. Keep private book photos outside the repository and provide explicit input and output paths:

```powershell
python -m app.tools.highlight_overlay `
  "C:\Users\your-name\Pictures\page.jpg" `
  "C:\Users\your-name\Pictures\page-overlay.jpg"
```

The tool prints likely and uncertain region counts plus calibration warnings. It does not copy the source image into the project.

## Local OCR repeatability check

Use the local repeatability tool when one page image produces different extraction results. It processes the same private image repeatedly, hashes each complete extraction result, and can write a detailed local JSON report for comparing detected regions, OCR blocks, fallback results, and final matches.

```powershell
python -m app.tools.ocr_repeatability `
  "C:\Users\your-name\Pictures\page.jpg" `
  --runs 10 `
  --report-path "C:\Users\your-name\Pictures\page-ocr-repeatability.json"
```

Keep the optional report outside the repository because it contains extracted page text and coordinates.

Extraction confidence combines OCR character recognition with highlight containment. Containment is a bounded adjustment rather than a full multiplier, so a short word with a slightly oversized OCR box is not heavily penalized. Results whose OCR box substantially extends beyond the highlight are still marked for review.