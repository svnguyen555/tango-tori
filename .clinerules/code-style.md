# Tango Tori code and interface style guide

This document defines the default conventions for new Tango Tori code. Follow automated formatter and linter output when it conflicts with manually formatted examples.

## General principles

- Optimize for clarity and maintainability before cleverness or premature abstraction.
- Keep modules focused on one responsibility and keep public interfaces small.
- Prefer explicit names over abbreviations, except for established terms such as `api`, `ocr`, and `id`.
- Keep functions short enough that their purpose and error paths are easy to understand.
- Remove dead code instead of commenting it out.
- Do not introduce an abstraction until it has a current use or protects a known external boundary.
- Preserve uncertainty in names and data models. Do not label an OCR or highlight result as confirmed unless it has actually been confirmed.
- Write comments to explain intent, constraints, or non-obvious tradeoffs—not to restate the code.
- Use UTF-8 and preserve Japanese text directly rather than replacing it with escaped Unicode.

## File description comments

- Every new human-authored file that supports comments must begin with a short description of what the file is for.
- Write the description in plain language that a college-level software development student can understand without needing detailed project knowledge.
- Keep the description brief—normally one sentence and no more than two short sentences.
- Describe the file's responsibility, not a line-by-line summary of its implementation.
- Keep the description accurate when the file's primary responsibility changes.
- Place the description before imports and ordinary code. If a file format requires a shebang, encoding declaration, framework directive, or other syntax to appear first, place the description immediately after that required syntax.
- A Python module docstring at the beginning of a file satisfies this requirement.
- Use the file format's normal comment syntax. Examples:

```tsx
/** Provides the mobile interface for selecting and organizing page photos. */
```

```python
"""Defines API routes for checking the backend service's health."""
```

```css
/* Defines shared visual tokens and global styles for the frontend. */
```

```toml
# Configures backend dependencies and Python development tools.
```

```markdown
<!-- Explains how to set up and work with the Tango Tori repository. -->
```

- Do not add comments to formats that do not support them, such as strict JSON. Use a clear filename and surrounding documentation instead.
- Do not manually edit generated files, lockfiles, framework-generated declarations, binary assets, or third-party files merely to add a description.
- Test files must describe the behavior or module they verify, not simply state that they contain tests.

## Naming

Use names that reflect domain concepts from the project brief.

| Context | Convention | Example |
|---|---|---|
| TypeScript variables and functions | `camelCase` | `normalizedExpression` |
| React components and TypeScript types | `PascalCase` | `HighlightedRegionCard` |
| React hooks | `useCamelCase` | `useProcessingBatch` |
| TypeScript constants | `UPPER_SNAKE_CASE` for true module constants | `MAX_BATCH_IMAGES` |
| Frontend files and route segments | lowercase `kebab-case` | `highlighted-region-card.tsx` |
| Python modules, variables, and functions | `snake_case` | `extract_sentence_context` |
| Python classes and Pydantic models | `PascalCase` | `HealthResponse` |
| Python constants | `UPPER_SNAKE_CASE` | `DEFAULT_CONFIDENCE_THRESHOLD` |
| API paths | plural, lowercase `kebab-case` where practical | `/api/v1/batches` |

- Name booleans as predicates, such as `isReviewed`, `hasUsableText`, or `shouldRetry`.
- Include units in names when they are not obvious, such as `timeout_seconds` or `file_size_bytes`.
- Avoid vague names such as `data`, `item`, `result`, or `process` when a domain-specific name is available.

## Frontend conventions

### Components and modules

- Use Next.js App Router and React Server Components by default.
- Add `"use client"` only when a component requires browser APIs, event handlers, React state, effects, or client-only libraries.
- Keep route-level `page.tsx` and `layout.tsx` files focused on composition. Extract substantial reusable UI into feature or shared components.
- Use named exports for reusable components, hooks, utilities, and types. Use default exports only where Next.js requires or conventionally expects them.
- Define props with a descriptive `type`, such as `HighlightedRegionCardProps`.
- Prefer composition over large components controlled by many boolean props.
- Keep browser persistence and HTTP access behind dedicated modules rather than calling IndexedDB or `fetch` throughout UI components.
- Keep API response types distinct from editable UI state when their needs differ.

### TypeScript and React

- Keep TypeScript strict mode enabled.
- Avoid `any`. Use `unknown` at untrusted boundaries and narrow it before use.
- Prefer discriminated unions for finite UI and processing states.
- Represent expected loading, empty, success, uncertain, and failure states explicitly.
- Do not use non-null assertions unless the invariant is local and evident.
- Derive values during render when possible instead of duplicating them in state.
- Use effects only for synchronization with an external system, not for ordinary data derivation.
- Use functional state updates when the next value depends on the previous value.
- Keep list keys stable and domain-based; do not use array indexes when order can change.

### Imports

- Group imports in this order: platform/framework, third-party packages, `@/` application imports, then relative imports.
- Use the `@/*` alias for imports across frontend feature boundaries.
- Use relative imports for files in the same small module when that is clearer.
- Avoid barrel files that hide dependencies or introduce circular imports.

### Styling and user interface

- Use Tailwind CSS utilities for component styling and CSS custom properties for shared design tokens.
- Keep the visual direction calm, paper-inspired, and readable: warm neutral surfaces, dark green-gray text, restrained yellow highlights, and soft green status accents.
- Reuse semantic tokens such as background, surface, ink, muted text, border, highlight, success, warning, and error rather than scattering unrelated color values.
- Do not rely on color alone to communicate extraction confidence or review state; pair color with text, icons, or shape.
- Maintain sufficient text contrast and respect user zoom and text resizing.
- Use semantic HTML before adding ARIA. Add ARIA only when native semantics are insufficient.
- Ensure interactive targets are at least 44 by 44 CSS pixels and have visible keyboard focus.
- Give images meaningful alternative text when they convey content and empty alternative text when they are decorative.
- Honor reduced-motion preferences for non-essential animation.
- Avoid adding a general-purpose component library until repeated interface needs justify one.

### Responsive and mobile requirements

- Treat mobile responsiveness as an acceptance requirement for every browser-facing feature, including loading, empty, success, uncertain, validation, and error states.
- Start layout design at a narrow mobile viewport around 390 CSS pixels wide, then use responsive Tailwind breakpoints to progressively enhance tablet and desktop layouts.
- Do not require horizontal page scrolling at supported mobile widths. When content is intrinsically wide, provide a deliberate mobile treatment rather than allowing accidental overflow.
- Ensure navigation, forms, dialogs, cards, image previews, review controls, and action areas remain usable without clipped content or overlapping controls.
- Prefer fluid widths, wrapping, stacking, and constrained maximum widths over fixed dimensions. Use fixed dimensions only when the content has a genuine fixed-size requirement.
- Do not hide required information or primary actions merely to make a narrow layout fit. Reorganize or progressively disclose content instead.
- Keep interactive targets at least 44 by 44 CSS pixels and leave enough spacing to avoid accidental adjacent taps.
- Account for mobile browser safe areas when placing persistent controls near screen edges.
- Support browser zoom and text resizing without loss of content, functionality, or access to controls.
- Use responsive images, preserve aspect ratios, and avoid serving unnecessarily large assets to mobile devices.
- Do not solve desktop layout requirements in a way that weakens or removes the mobile workflow. Desktop enhancements are progressive additions to the mobile experience.
- Review responsive behavior whenever a shared component or design token changes, because the effects may extend beyond the feature being edited.

## Backend conventions

### Architecture

- Keep FastAPI route handlers thin: parse and validate input, call a service, and translate the result into an API response.
- Put highlight detection, OCR, sentence extraction, dictionary lookup, and Anki export in separate service modules.
- Keep framework-specific objects out of core processing functions where possible.
- Use Pydantic models for API requests and responses; use internal dataclasses or typed models when API schemas are not appropriate.
- Define provider interfaces around replaceable external boundaries such as OCR and dictionary data.
- Pass dependencies explicitly rather than reading global state throughout the application.
- Keep image processing independent per image before batch aggregation.

### Python

- Target Python 3.12 and add type hints to public functions and methods.
- Use built-in generic syntax such as `list[str]` and unions such as `str | None`.
- Prefer small pure functions for transformations and matching logic.
- Use `pathlib.Path` instead of manual path-string manipulation.
- Use timezone-aware datetimes for stored or transmitted timestamps.
- Use async functions only for genuinely asynchronous I/O. Do not make CPU-bound image processing async merely to match a route handler.
- Never use a mutable object as a function default.
- Catch specific exceptions. Do not use a bare `except` or silently suppress processing failures.
- Raise domain-specific exceptions in services and translate them to HTTP errors at the API boundary.
- Use structured logging for operational events; do not use `print` in application code.
- Never log image contents, extracted private text, secrets, or unnecessary user data.

### API contracts

- Place public endpoints under `/api/v1`.
- Use nouns for resources and HTTP methods for actions where practical.
- Return consistent, documented response schemas, including errors.
- Use appropriate status codes and do not return a successful response for a failed operation.
- Preserve per-image and per-region errors in batch responses rather than discarding partial results.
- Validate file type, file size, and processing limits at the boundary once upload work is introduced.

## Formatting and automated checks

- `.editorconfig` defines shared whitespace and line-ending rules.
- Frontend code must pass ESLint and TypeScript checks.
- Backend code must pass Ruff linting and formatting.
- Do not manually fight formatter output; change configuration only when there is a project-wide reason.
- Keep generated files and dependency lockfiles generated by their owning tools.