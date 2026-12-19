# Tango Tori project guidelines

These guidelines define product and architecture boundaries. Also follow:

- `code-style.md` for naming, implementation, API, accessibility, and interface conventions.
- `testing.md` for test structure, fixtures, mocking boundaries, and required validation.

## Product boundaries

- Build a mobile-first web application for processing photographs of highlighted Japanese text.
- Keep vocabulary data local-first and do not add accounts or a permanent centralized user database unless requested.
- Treat uploaded images as temporary processing inputs and design for deletion after processing.
- Do not add paid AI or vision-language-model dependencies to the core workflow.
- Do not implement OCR, Anki export, authentication, or persistence until the relevant phase is requested.

## Architecture

- Keep `frontend/` and `backend/` independently runnable.
- Begin every new human-authored file that supports comments with the plain-language file description required by `code-style.md`.
- Use versioned API routes under `/api/v1` and document request/response contracts.
- Keep highlight detection, OCR, sentence extraction, dictionary lookup, and Anki export in separate backend modules.
- Process images independently before aggregating results at the batch level.
- Preserve uncertainty and error states; never silently discard a detected highlighted region.

## Frontend conventions

- Use Next.js App Router, TypeScript strict mode, and Tailwind CSS.
- Treat mobile responsiveness as a requirement for every browser-facing page, component, state, and interaction—not as a one-time foundation task.
- Design for an iPhone-sized viewport first, then progressively enhance wider layouts without degrading the mobile experience.
- Prefer accessible semantic HTML, visible focus states, and touch targets of at least 44 pixels.
- Keep browser-only persistence behind a dedicated abstraction when IndexedDB/Dexie is introduced.
- Use mock data while building review interfaces before the OCR pipeline is complete.

## Backend conventions

- Target Python 3.12 and FastAPI.
- Add type hints to public functions and use Pydantic models at API boundaries.
- Keep configuration in environment variables represented in `.env.example`.
- Add tests for services and API behavior as modules are introduced.
- Run Ruff and pytest before considering backend work complete.

## Repository hygiene

- Do not commit secrets, real uploaded page images, generated Anki decks, local databases, caches, or virtual environments.
- The entire `project-context/` directory is intentionally ignored by Git.
- Avoid dependencies and infrastructure that are not required for the current phase.
- Explain new files, dependencies, and meaningful tradeoffs before implementing a feature.
- Prefer focused, reviewable changes and descriptive commit messages.
- Treat changes to the shared conventions as deliberate project decisions and update the relevant guide when a new recurring pattern is adopted.

## Secret-file protection

- Do not read, search, print, modify, or request contents of `.env`, `.env.*`,
  credential files, private keys, token files, or secret-manager exports.
- Treat environment-variable values as secrets unless the user explicitly provides
  a specific non-sensitive value in chat and asks to use it.
- When configuration diagnosis is needed, inspect only `.env.example` and ask the
  user to confirm variable names or whether values are configured; never inspect
  local `.env` values.
