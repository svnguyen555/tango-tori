# Tango Tori

Tango Tori is a mobile-first web application for turning highlighted vocabulary from physical Japanese books into reviewed Anki flashcards. Users will photograph highlighted pages, process several images as a batch, review OCR results and sentence context, and download an `.apkg` deck for AnkiMobile.

Mobile responsiveness is an ongoing product requirement: every browser-facing feature and state must remain usable on an iPhone-sized viewport, with wider layouts treated as progressive enhancements.

> **Project status:** Mobile batch selection, calibrated yellow-highlight detection, Japanese OCR matching, sentence-context review, local vocabulary persistence, local JMdict-backed dictionary lookup, and downloadable Anki package export are implemented.

## Technology stack

- **Frontend:** Next.js App Router, React, TypeScript, and Tailwind CSS
- **Backend:** Python 3.12, FastAPI, Uvicorn, and Pydantic
- **Image processing:** OpenCV
- **OCR:** PaddleOCR behind a replaceable local provider interface
- **Planned browser persistence:** IndexedDB through Dexie.js
- **Dictionary source:** Local JMdict data behind a provider abstraction
- **Example sentences:** Optional local JMdict example data with Japanese-English pairs from Tatoeba
- **Anki output:** Downloadable `.apkg` files for Anki Desktop and AnkiMobile

## Repository structure

```text
.
├── .clinerules/              # Product, code-style, and testing conventions
├── .vscode/                  # Shared editor recommendations and settings
├── backend/
│   ├── app/
│   │   ├── api/v1/           # Versioned API routes
│   │   ├── core/             # Application configuration
│   │   ├── models/           # Future domain/internal models
│   │   ├── schemas/          # API request and response models
│   │   ├── services/         # Image validation and processing modules
│   │   └── main.py           # FastAPI application
│   ├── tests/                # Backend tests
│   └── pyproject.toml        # Python dependencies and tool configuration
├── frontend/
│   ├── public/               # Static assets
│   └── src/app/              # Next.js App Router application
└── project-context/          # Local briefs/context; ignored by Git
```

## Prerequisites

- Node.js 22 LTS-compatible runtime
- npm 10 or newer
- Python 3.12
- Git

Version hints are provided in `.nvmrc` and `.python-version`.

## Frontend setup

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in a browser. To test from a phone on the same network, start Next.js with:

```powershell
npm run dev:network
```

Then open the computer's local network address on port `3000`. The operating system firewall may ask for permission.

## Backend setup

From the repository root on Windows PowerShell:

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".[ocr,dev]"
Copy-Item .env.example .env
uvicorn app.main:app --reload
```

The API will be available at `http://localhost:8000`. Useful development endpoints:

- `GET /api/v1/health` — application health check
- `POST /api/v1/batches/text-extractions` — processes selected page images independently and returns per-image results
- `POST /api/v1/anki-packages` — returns an `.apkg` download for reviewed cards and a chosen deck name
- `/docs` — interactive OpenAPI documentation

## Environment variables

Frontend variables are documented in `frontend/.env.example`; backend variables are documented in `backend/.env.example`. Copy the examples to local environment files before development. Local `.env` files are ignored by Git.

The initial frontend expects the backend at `http://localhost:8000`.

## Quality checks

Project conventions are documented in:

- `.clinerules/project-guidelines.md` — product and architecture boundaries
- `.clinerules/code-style.md` — code, API, accessibility, and visual conventions
- `.clinerules/testing.md` — test levels, naming, fixtures, mocking, and validation

Frontend component tests use Vitest, React Testing Library, and `@testing-library/user-event`.

Frontend:

```powershell
cd frontend
npm run test
npm run lint
npm run typecheck
npm run build
```

Backend:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
ruff check .
ruff format --check .
pytest
```

## Development phases

1. Repository and mobile layout foundation
2. Mobile batch image selection and organization
3. Single-image highlight detection and OCR prototype
4. Independent per-image batch processing and review reports
5. Extraction review and correction interface
6. Original sentence-context extraction and correction
7. Dictionary enrichment, duplicate handling, and local history
8. Local-first browser persistence
9. Anki package generation and download
10. Testing, privacy cleanup, mobile-browser validation, and deployment

## Privacy and data handling

Tango Tori is intended to be local-first for vocabulary history. Accounts and a permanent centralized vocabulary database are outside the initial scope. Page photographs sent to the backend should be treated as temporary inputs and deleted after processing unless the user explicitly opts to retain them.

Do not commit real page photographs, secrets, local databases, generated decks, or user data. The `project-context/` directory is also excluded from Git because it exists only as local implementation context.

## Data sources and attribution

- **JMdict** dictionary data is provided by the Electronic Dictionary Research
  and Development Group (EDRDG) under the Creative Commons
  Attribution-ShareAlike 4.0 International License.
- Optional Japanese-English example sentence pairs are read locally from
  `JMdict_e_examp` and identified in the interface and exported Anki cards as
  **Example source: Tatoeba**.
- Tango Tori does not commit, bundle, or redistribute JMdict or JMdict example
  XML files. Each user configures local copies outside this repository.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for source links,
attribution details, and redistribution considerations.

## Current non-goals

- AI or vision-language-model processing
- Authentication or user accounts
- A native iOS application
- Direct AnkiConnect integration
- A built-in spaced-repetition system

Anki remains responsible for card review; Tango Tori will focus on capture, extraction, correction, and export.