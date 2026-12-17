type BatchSummaryProps = {
  imageCount: number;
};

export function BatchSummary({ imageCount }: BatchSummaryProps) {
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
        <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">
          Local only
        </span>
      </div>

      <div className="my-5 h-px bg-white/15" />

      <button
        aria-describedby="extract-description"
        className="min-h-12 w-full cursor-not-allowed rounded-2xl bg-[var(--accent)] px-5 py-3 font-bold text-[var(--ink)] opacity-60"
        disabled
        type="button"
      >
        Extract highlighted words
      </button>
      <p id="extract-description" className="mt-3 text-sm leading-6 text-white/65">
        Upload and extraction are not enabled in this phase. Your selected files have not
        left this browser.
      </p>
    </aside>
  );
}