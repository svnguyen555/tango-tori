/** Shows truthful per-page progress while the browser processes a selected image batch. */

import type {
  BatchExtractionProgress,
  ExtractionProgressStatus,
} from "@/lib/batch-extraction-api";

type BatchProgressProps = {
  progress: BatchExtractionProgress;
};

function statusLabel(status: ExtractionProgressStatus): string {
  switch (status) {
    case "queued":
      return "Waiting";
    case "processing":
      return "Processing";
    case "completed":
      return "Completed";
    case "needs-review":
      return "Needs review";
    case "failed":
      return "Failed";
  }
}

function statusClassName(status: ExtractionProgressStatus): string {
  switch (status) {
    case "processing":
      return "bg-[var(--accent-soft)] text-[var(--accent-dark)]";
    case "completed":
      return "bg-[var(--sage-soft)] text-[var(--sage-dark)]";
    case "needs-review":
      return "bg-[var(--accent-soft)] text-[var(--accent-dark)]";
    case "failed":
      return "bg-[var(--error-soft)] text-[var(--error)]";
    case "queued":
      return "bg-stone-100 text-[var(--muted)]";
  }
}

export function BatchProgress({ progress }: BatchProgressProps) {
  const activeImage = progress.images.find((image) => image.status === "processing");

  return (
    <section
      aria-labelledby="batch-progress-heading"
      aria-live="polite"
      className="mt-8 rounded-[1.5rem] border border-[var(--line)] bg-[var(--paper)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[var(--accent-dark)]">Processing batch</p>
          <h2 id="batch-progress-heading" className="mt-1 text-2xl font-bold text-[var(--ink)]">
            {activeImage
              ? `Processing page ${activeImage.order} of ${progress.totalImageCount}`
              : `${progress.completedImageCount} of ${progress.totalImageCount} pages complete`}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            Full-page Japanese OCR can take a moment. Completed pages remain available even if
            another page fails.
          </p>
        </div>
        <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-bold text-[var(--accent-dark)]">
          {progress.completedImageCount} / {progress.totalImageCount}
        </span>
      </div>

      <ol className="mt-5 space-y-2">
        {progress.images.map((image) => (
          <li
            className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-white/60 px-3 py-2"
            key={image.imageId}
          >
            <span className="min-w-0 truncate text-sm font-semibold text-[var(--ink)]">
              Page {image.order}: {image.fileName}
            </span>
            {image.status === "processing" ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-dark)]">
                <span
                  aria-hidden="true"
                  className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
                />
                Processing…
              </span>
            ) : (
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${statusClassName(image.status)}`}
              >
                {statusLabel(image.status)}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}