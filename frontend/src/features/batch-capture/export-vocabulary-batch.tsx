/** Shows the reviewed vocabulary items that belong to the current export batch only. */

export type ExportVocabularyBatchItem = {
  id: string;
  expression: string;
  sentence: string;
  reading: string | null;
  definition: string | null;
  sourceName: string | null;
};

type ExportVocabularyBatchProps = {
  items: ExportVocabularyBatchItem[];
  onRemove: (vocabularyId: string) => void;
};

export function ExportVocabularyBatch({ items, onRemove }: ExportVocabularyBatchProps) {
  return (
    <section aria-labelledby="export-vocabulary-batch-heading" className="mt-10 border-t border-[var(--line)] pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--accent-dark)]">Step 3 · Prepare export</p>
          <h2 id="export-vocabulary-batch-heading" className="mt-1 text-3xl font-bold tracking-[-0.04em] text-[var(--ink)]">
            Export vocabulary batch
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Only newly accepted words from this processed batch will be included when Anki export is added.
          </p>
        </div>
        <p className="rounded-full bg-[var(--sage-soft)] px-3 py-1.5 text-sm font-bold text-[var(--sage-dark)]">
          {items.length} {items.length === 1 ? "word" : "words"} ready
        </p>
      </div>

      {items.length === 0 ? (
        <p className="mt-5 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper)] p-5 text-sm leading-6 text-[var(--muted)]">
          Accept a new reviewed word to add it to this export batch. Words already in your vocabulary library are kept out of future exports.
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {items.map((item) => (
            <li className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4" key={item.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="break-words text-lg font-bold text-[var(--ink)]">{item.expression}</h3>
                  {item.reading ? <p className="mt-1 text-sm text-[var(--muted)]">{item.reading}</p> : null}
                  {item.definition ? <p className="mt-1 text-sm leading-6 text-[var(--ink)]">{item.definition}</p> : null}
                  {item.sentence ? (
                    <p className="mt-2 border-l-2 border-[var(--accent)] pl-3 text-sm leading-6 text-[var(--ink)]">
                      {item.sentence}
                    </p>
                  ) : null}
                  {item.sourceName ? (
                    <p className="mt-3 text-xs font-semibold text-[var(--muted)]">Source: {item.sourceName}</p>
                  ) : null}
                </div>
                <button
                  aria-label={`Remove ${item.expression} from export batch`}
                  className="min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                  onClick={() => onRemove(item.id)}
                  type="button"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}