/** Shows extraction counts, words, review needs, and failures for each source page image. */

import type { BatchExtractionResponse } from "@/lib/batch-extraction-api";

type BatchResultsProps = {
  results: BatchExtractionResponse;
};

function statusLabel(status: "completed" | "needs-review" | "failed"): string {
  if (status === "completed") {
    return "Completed";
  }
  if (status === "needs-review") {
    return "Needs review";
  }
  return "Failed";
}

export function BatchResults({ results }: BatchResultsProps) {
  return (
    <section aria-labelledby="batch-results-heading" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--accent-dark)]">Step 2 · Review results</p>
          <h2
            id="batch-results-heading"
            className="mt-1 text-3xl font-bold tracking-[-0.04em] text-[var(--ink)]"
          >
            Batch extraction report
          </h2>
        </div>
        <p className="text-sm font-semibold text-[var(--muted)]">
          {results.summary.extracted_word_count} extracted {results.summary.extracted_word_count === 1 ? "word" : "words"}
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">Pages</dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">{results.summary.image_count}</dd>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">Highlights</dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">{results.summary.detected_region_count}</dd>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">Review</dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">{results.summary.needs_review_image_count}</dd>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4">
          <dt className="text-xs font-bold uppercase tracking-[0.11em] text-[var(--muted)]">Failed</dt>
          <dd className="mt-1 text-2xl font-bold text-[var(--ink)]">{results.summary.failed_image_count}</dd>
        </div>
      </dl>

      <ol className="mt-6 space-y-4">
        {results.images.map((imageResult) => {
          const isFailure = imageResult.status === "failed";
          const extractions = isFailure
            ? []
            : imageResult.extraction.region_matches.filter(
                (regionMatch) => regionMatch.candidate_text !== null,
              );
          return (
            <li
              className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--paper)] p-5"
              key={imageResult.image_id}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--muted)]">Page {imageResult.order}</p>
                  <h3 className="truncate text-lg font-bold text-[var(--ink)]" title={imageResult.file_name}>
                    {imageResult.file_name}
                  </h3>
                </div>
                <span
                  className={
                    isFailure
                      ? "rounded-full bg-[var(--error-soft)] px-3 py-1.5 text-sm font-bold text-[var(--error)]"
                      : imageResult.status === "needs-review"
                        ? "rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-bold text-[var(--accent-dark)]"
                        : "rounded-full bg-[var(--sage-soft)] px-3 py-1.5 text-sm font-bold text-[var(--sage-dark)]"
                  }
                >
                  {statusLabel(imageResult.status)}
                </span>
              </div>

              {isFailure ? (
                <p className="mt-4 rounded-xl bg-[var(--error-soft)] p-3 text-sm leading-6 text-[var(--error)]">
                  {imageResult.error.message}
                </p>
              ) : (
                <>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-[var(--muted)]">Detected regions</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {imageResult.extraction.detected_region_count}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Extracted words</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">{extractions.length}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Needs review</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {imageResult.extraction.uncertain_region_count}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Unmatched</dt>
                      <dd className="mt-1 font-bold text-[var(--ink)]">
                        {imageResult.extraction.unmatched_region_count}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-5 border-t border-[var(--line)] pt-4">
                    <h4 className="font-bold text-[var(--ink)]">Extracted words from this page</h4>
                    {extractions.length > 0 ? (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {extractions.map((regionMatch, index) => (
                          <li
                            className="rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-semibold text-[var(--ink)]"
                            key={`${imageResult.image_id}-${index}-${regionMatch.candidate_text}`}
                          >
                            {regionMatch.candidate_text}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-[var(--muted)]">
                        No confident word was extracted from this page yet.
                      </p>
                    )}
                  </div>

                  {imageResult.extraction.warnings.length > 0 ? (
                    <ul className="mt-4 space-y-1 rounded-xl bg-[var(--accent-soft)] p-3 text-sm leading-6 text-[var(--ink)]">
                      {imageResult.extraction.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}