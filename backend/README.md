<!-- Describes the backend service and its currently available API operations. -->

# Tango Tori backend

FastAPI service for Tango Tori. See the repository root `README.md` for setup and development instructions.

## Available endpoints

- `GET /api/v1/health` reports whether the service is running.
- `POST /api/v1/images/highlight-detection` accepts one JPEG, PNG, or WebP image and returns candidate yellow-highlight regions. The image is processed in memory and is not permanently retained.

The highlight detector does not perform OCR or claim that a detected region contains a particular word. Its HSV color range and cleanup settings can be adjusted through the variables in `.env.example`.

## Local detection overlay

Use the local overlay tool to draw green boxes around likely highlights and orange boxes around uncertain candidates. Keep private book photos outside the repository and provide explicit input and output paths:

```powershell
python -m app.tools.highlight_overlay `
  "C:\Users\your-name\Pictures\page.jpg" `
  "C:\Users\your-name\Pictures\page-overlay.jpg"
```

The tool prints likely and uncertain region counts plus calibration warnings. It does not copy the source image into the project.