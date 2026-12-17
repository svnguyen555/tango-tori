# Tango Tori testing conventions

Tests are part of each feature, not a separate cleanup phase. Test behavior and contracts that protect user-visible outcomes, processing correctness, privacy, and recoverable error states.

## Testing principles

- Add or update tests whenever production behavior changes.
- Prefer the lowest test level that gives meaningful confidence.
- Test observable behavior and public contracts instead of private implementation details.
- Keep tests deterministic, isolated, and runnable without internet access.
- A test must not depend on execution order or data left by another test.
- Every reported bug fix should include a regression test when the failure can be reproduced automatically.
- Do not reduce assertions merely to make a failing test pass; confirm whether the code or expectation is wrong.
- Do not introduce a coverage percentage target until both frontend and backend suites are mature enough for the metric to be useful.

## Test categories

### Backend unit tests

Location: `backend/tests/unit/`

Test pure functions and individual services without HTTP or real external providers. Likely subjects include:

- Highlight color masking and region matching
- OCR text normalization
- Reading-order reconstruction
- Sentence-boundary extraction
- Vocabulary normalization and duplicate detection
- Dictionary-provider mapping
- Anki field and template preparation

Unit tests should be fast and should use small in-memory inputs whenever possible.

### Backend API tests

Location: `backend/tests/api/`

Exercise FastAPI routes through an HTTP test client and verify:

- Status codes
- Request validation
- Response bodies and schemas
- Error response contracts
- CORS or headers when they are behaviorally important
- Preservation of partial per-image or per-region failures

API tests may replace service dependencies with controlled fakes, but should not mock FastAPI internals.

### Backend integration tests

Location: `backend/tests/integration/`

Test collaboration between real project modules, such as preprocessing followed by highlight detection or OCR output followed by sentence extraction. Replace slow or nondeterministic external boundaries, but keep the internal pipeline real.

Mark unusually slow tests once such tests exist so the fast suite can remain convenient during development.

### Frontend unit and component tests

Co-locate tests with the code under `frontend/src/` using `*.test.ts` or `*.test.tsx`.

When the first interactive frontend behavior is introduced, use:

- Vitest as the test runner
- React Testing Library for components
- `@testing-library/user-event` for user interaction

Test the interface as a user experiences it. Prefer accessible queries such as role, label, and visible text over CSS selectors or internal component state.

Good subjects include:

- Image selection, removal, and reordering
- Review status and confidence presentation
- Vocabulary correction and deletion
- Empty, loading, error, and partial-success states
- Duplicate warnings
- Keyboard and accessible-name behavior

Do not add the frontend testing dependencies until the first behavior requiring them is implemented.

### Responsive behavior checks

Every browser-facing UI change must be checked at both mobile and wider viewports. At minimum:

- Check a narrow mobile viewport around `390 × 844` CSS pixels.
- Check a wider desktop viewport around `1440 × 900` CSS pixels.
- Verify there is no unintended horizontal page overflow, clipped content, overlapping controls, or unreachable action.
- Verify navigation, forms, dialogs, image previews, loading states, empty states, validation messages, errors, and partial-success states at the sizes relevant to the feature.
- Verify touch targets and spacing remain usable on mobile and keyboard focus remains visible.
- Verify browser zoom or increased text size does not remove access to content or primary actions.

Use browser responsive mode for manual checks until automated browser tests exist. Once a component test or Playwright suite can protect the behavior reliably, add an automated regression test for responsive failures that are practical to reproduce.

### End-to-end tests

Location when introduced: `frontend/e2e/`

Use Playwright for a small set of critical mobile-oriented workflows after the frontend and API are integrated. Prioritize:

1. Creating a batch from multiple images
2. Reordering or removing an image
3. Processing a batch with mixed success and review states
4. Correcting or removing vocabulary
5. Downloading an Anki package

Use a mobile viewport in the primary project configuration. Keep end-to-end tests focused on high-value journeys rather than reproducing every unit test.

## Naming and structure

- Name Python test files `test_<subject>.py` and test functions `test_<condition>_<expected_behavior>`.
- Name TypeScript test files `<subject>.test.ts` or `<subject>.test.tsx`.
- Use descriptive names that explain the scenario and outcome.
- Group tests by behavior only when grouping improves readability.
- Follow Arrange–Act–Assert, separated by blank lines when the phases are not already obvious.
- Keep one primary behavior per test. Multiple assertions are appropriate when they describe one response or state.

Example backend test:

```python
def test_health_check_returns_service_status() -> None:
    # Arrange
    client = TestClient(app)

    # Act
    response = client.get("/api/v1/health")

    # Assert
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "tango-tori-api"}
```

Comments naming Arrange, Act, and Assert are optional when the structure is clear.

## Fixtures and test data

- Put broadly reusable backend fixtures in `backend/tests/conftest.py`; keep narrow fixtures close to the tests that use them.
- Prefer factories or builders when tests need variations of a domain object.
- Keep fixture inputs minimal and make the property under test obvious.
- Use synthetic Japanese text and synthetic or explicitly licensed images.
- Never commit photographs of real copyrighted book pages, user uploads, generated decks, secrets, or local databases.
- Store committed binary fixtures only when they test behavior that cannot reasonably be represented in code, and document their source and license.
- Keep large or optional evaluation datasets outside Git and document how a developer can obtain or generate them.

## Fakes, mocks, and external boundaries

- Prefer a small fake implementation over a complex mock when testing provider behavior.
- Replace external boundaries such as OCR engines, dictionary providers, clocks, random identifiers, filesystem writes, and network calls when determinism requires it.
- Do not mock the function or service whose behavior the test is intended to verify.
- Assert externally meaningful calls or outcomes, not incidental internal call order.
- No default test suite may call a live third-party service.

## Image-processing and OCR tests

- Separate algorithm correctness tests from quality evaluation datasets.
- Test bounding boxes, confidence values, reading order, and uncertain states explicitly.
- Include cases with no highlights, multiple words in one region, one word split across regions, vertical text metadata, and unusable OCR output as those modules are introduced.
- Use tolerances for floating-point or image-coordinate comparisons where exact equality is not meaningful.
- Preserve and assert detected-but-unmatched regions; tests must prevent silent data loss.

## Required checks

Before frontend work is complete, run:

```powershell
cd frontend
npm run lint
npm run typecheck
npm run build
```

Run frontend tests as part of this set after a test runner is introduced.

For changes that affect browser-visible UI, complete the responsive behavior checks above before considering the work finished. A successful production build does not replace viewport testing.

Before backend work is complete, run:

```powershell
cd backend
ruff check .
ruff format --check .
pytest
```

Run the full relevant suite after shared contracts, schemas, or processing behavior changes. During development, a focused test command is acceptable for feedback, but it does not replace final validation.