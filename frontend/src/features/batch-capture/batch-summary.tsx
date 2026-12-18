type BatchSummaryProps = {
  imageCount: number;
  isExtracting: boolean;
  processedImageCount: number;
  onExtract: () => void;
};

export function BatchSummary({
  imageCount,
  isExtracting,
  processedImageCount,
  onExtract,
}: BatchSummaryProps) {
  return (
    <aside className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--ink)] p-5 text-white lg:sticky lg:top-6">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/65">Batch summary</p>
      <div className="mt-4 flex items-end justify-between gap-4">
        <div>
          <p className="text-4xl font-bold tracking-[-0.04em]">{imageCount}</p>
          <p className="mt-1 text-sm text-white/70">
            {imageCount === 1 ? "page photo selected" : "page photos selected"}
          </p>
        </div>
        <span className="inline-flex min-h-9 items-center justify-center rounded-full bg-white/10 px-3 py-1.5 text-center text-xs font-semibold leading-5">
          {isExtracting ? `${processedImageCount} of ${imageCount} complete` : "Ready to process"}
        </span>
      </div>

      <div className="my-5 h-px bg-white/15" />

      <button
        aria-describedby="extract-description"
        className="min-h-12 w-full rounded-2xl bg-[var(--accent)] px-5 py-3 font-bold text-[var(--ink)] transition hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        disabled={imageCount === 0 || isExtracting}
        onClick={onExtract}
        type="button"
      >
        {isExtracting ? "Extracting highlighted words…" : "Extract highlighted words"}
      </button>
      <p id="extract-description" className="mt-3 text-sm leading-6 text-white/65">
        {imageCount === 0
          ? "Select at least one page photo to begin extraction."
          : "Selected files are sent to your configured processing service only when you start extraction."}
      </p>
    </aside>
  );
}