"use client";

/** Shows current-batch vocabulary and downloads it as a reviewed Anki deck package. */

import { useEffect, useMemo, useState } from "react";

import {
  downloadAnkiPackage,
  type AnkiExportCard,
} from "@/lib/anki-export-api";
import {
  listAnkiDecks,
  recordAnkiExport,
  type AnkiDeck,
} from "@/lib/vocabulary-repository";

export type ExportVocabularyBatchItem = {
  id: string;
  expression: string;
  sentence: string;
  reading: string | null;
  definition: string | null;
  sourceName: string | null;
  sentenceTranslation?: string;
  sentenceSource?: string | null;
};

type ExportVocabularyBatchProps = {
  items: ExportVocabularyBatchItem[];
};

type ExportState =
  | { kind: "idle" }
  | { kind: "exporting" }
  | { kind: "success"; fileName: string }
  | { kind: "failed"; message: string };

function missingRequiredFieldLabels(item: ExportVocabularyBatchItem): string[] {
  const labels: string[] = [];
  if (!item.expression.trim()) labels.push("expression");
  if (!item.reading?.trim()) labels.push("reading");
  if (!item.definition?.trim()) labels.push("definition");
  return labels;
}

function missingOptionalFieldLabels(item: ExportVocabularyBatchItem): string[] {
  const labels: string[] = [];
  if (!item.sentence.trim()) labels.push("example sentence");
  if (!item.sourceName?.trim()) labels.push("source");
  return labels;
}

function toAnkiExportCard(item: ExportVocabularyBatchItem): AnkiExportCard {
  return {
    expression: item.expression,
    sentence: item.sentence,
    sentence_translation: item.sentenceTranslation ?? "",
    sentence_source: item.sentenceSource ?? null,
    reading: item.reading ?? "",
    definition: item.definition ?? "",
    source: item.sourceName,
  };
}

export function ExportVocabularyBatch({ items }: ExportVocabularyBatchProps) {
  const [deckName, setDeckName] = useState("");
  const [savedDecks, setSavedDecks] = useState<AnkiDeck[]>([]);
  const [deckLoadError, setDeckLoadError] = useState<string | null>(null);
  const [exportState, setExportState] = useState<ExportState>({ kind: "idle" });

  useEffect(() => {
    let isCurrent = true;
    void listAnkiDecks()
      .then((decks) => {
        if (isCurrent) setSavedDecks(decks);
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setDeckLoadError(
            error instanceof Error
              ? error.message
              : "Tango Tori could not load your saved Anki deck names.",
          );
        }
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  const invalidItems = useMemo(
    () => items.filter((item) => missingRequiredFieldLabels(item).length > 0),
    [items],
  );
  const optionalDetailWarningItems = useMemo(
    () => items.filter((item) => missingOptionalFieldLabels(item).length > 0),
    [items],
  );
  const canExport =
    items.length > 0 &&
    invalidItems.length === 0 &&
    deckName.trim().length > 0 &&
    exportState.kind !== "exporting";

  async function handleExport() {
    if (!canExport) return;

    setExportState({ kind: "exporting" });
    try {
      const { fileName } = await downloadAnkiPackage({
        deckName: deckName.trim(),
        cards: items.map(toAnkiExportCard),
      });
      await recordAnkiExport({
        deckName: deckName.trim(),
        fileName,
        vocabularyIds: items.map((item) => item.id),
      });
      setSavedDecks(await listAnkiDecks());
      setExportState({ kind: "success", fileName });
    } catch (error) {
      setExportState({
        kind: "failed",
        message:
          error instanceof Error
            ? error.message
            : "Tango Tori could not export this Anki package.",
      });
    }
  }

  return (
    <section
      aria-labelledby="export-vocabulary-batch-heading"
      className="mt-10 border-t border-[var(--line)] pt-10"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--accent-dark)]">
            Step 3 · Export to Anki
          </p>
          <h2
            id="export-vocabulary-batch-heading"
            className="mt-1 text-3xl font-bold tracking-[-0.04em] text-[var(--ink)]"
          >
            Export vocabulary batch
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Download one Anki package for this reviewed batch. Use an existing
            Anki deck name to add these cards to it, or enter a new name to
            create a deck during import.
          </p>
        </div>
        <p className="rounded-full bg-[var(--sage-soft)] px-3 py-1.5 text-sm font-bold text-[var(--sage-dark)]">
          {items.length} {items.length === 1 ? "word" : "words"} ready
        </p>
      </div>

      {items.length === 0 ? (
        <p className="mt-5 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper)] p-5 text-sm leading-6 text-[var(--muted)]">
          Words from the extraction report appear here automatically. Add, edit,
          remove, or restore them there to update this export batch.
        </p>
      ) : (
        <>
          <div className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
            <label className="block">
              <span className="text-sm font-bold text-[var(--ink)]">
                Anki deck name
              </span>
              <span className="mt-1 block text-sm leading-6 text-[var(--muted)]">
                This must exactly match an existing Anki deck name if you want
                to import into it. Saved names appear as suggestions.
              </span>
              <input
                className="mt-3 min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 text-base text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                list="saved-anki-deck-names"
                onChange={(event) => {
                  setDeckName(event.target.value);
                  if (exportState.kind !== "idle")
                    setExportState({ kind: "idle" });
                }}
                placeholder="For example: Reading or Japanese::Reading"
                value={deckName}
              />
            </label>
            <datalist id="saved-anki-deck-names">
              {savedDecks.map((deck) => (
                <option key={deck.id} value={deck.name} />
              ))}
            </datalist>
            {deckLoadError ? (
              <p
                className="mt-3 text-sm leading-6 text-[var(--error)]"
                role="alert"
              >
                {deckLoadError}
              </p>
            ) : null}
            <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
              Your download will be named{" "}
              <strong>Tango Tori [deck name] [date and time].apkg</strong>.
            </p>
          </div>

          {invalidItems.length > 0 ? (
            <section
              className="mt-5 rounded-2xl border border-[var(--error-line)] bg-[var(--error-soft)] p-4"
              role="alert"
            >
              <h3 className="font-bold text-[var(--error)]">
                Complete required card details before exporting
              </h3>
              <ul className="mt-2 space-y-1 text-sm leading-6 text-[var(--error)]">
                {invalidItems.map((item) => (
                  <li key={item.id}>
                    {item.expression || "Untitled card"} needs{" "}
                    {missingRequiredFieldLabels(item).join(", ")}.
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {optionalDetailWarningItems.length > 0 ? (
            <section
              aria-labelledby="optional-card-details-heading"
              className="mt-5 rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4"
              role="status"
            >
              <h3
                id="optional-card-details-heading"
                className="font-bold text-[var(--accent-dark)]"
              >
                Card details missing
              </h3>
              <p className="mt-1 text-sm leading-6 text-[var(--accent-dark)]">
                These cards can still be exported and edited in anki later, but
                an example sentence and source can make them easier to study.
              </p>
              <ul className="mt-2 space-y-1 text-sm leading-6 text-[var(--accent-dark)]">
                {optionalDetailWarningItems.map((item) => (
                  <li key={item.id}>
                    {item.expression || "Untitled card"} has no{" "}
                    {missingOptionalFieldLabels(item).join(" or ")}.
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {exportState.kind === "success" ? (
            <p
              className="mt-5 rounded-2xl bg-[var(--sage-soft)] p-4 text-sm leading-6 text-[var(--sage-dark)]"
              role="status"
            >
              Download started for {exportState.fileName}. On Anki Desktop, open
              or import the file. On iPhone, open the downloaded file from Files
              in AnkiMobile.
            </p>
          ) : null}
          {exportState.kind === "failed" ? (
            <p
              className="mt-5 rounded-2xl border border-[var(--error-line)] bg-[var(--error-soft)] p-4 text-sm leading-6 text-[var(--error)]"
              role="alert"
            >
              {exportState.message} Your cards are still here, so you can
              correct the problem and try again.
            </p>
          ) : null}

          <button
            className="mt-5 min-h-11 w-full rounded-xl bg-[var(--ink)] px-4 py-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            disabled={!canExport}
            onClick={() => void handleExport()}
            type="button"
          >
            {exportState.kind === "exporting"
              ? "Preparing Anki package"
              : "Download Anki package (.apkg)"}
          </button>

          <ul className="mt-5 space-y-3">
            {items.map((item) => (
              <li
                className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4"
                key={item.id}
              >
                <div className="min-w-0">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-lg font-bold text-[var(--ink)]">
                      {item.expression}
                    </h3>
                    {item.reading ? (
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        {item.reading}
                      </p>
                    ) : null}
                    {item.definition ? (
                      <p className="mt-1 text-sm leading-6 text-[var(--ink)]">
                        {item.definition}
                      </p>
                    ) : null}
                    {item.sentence ? (
                      <p className="mt-2 border-l-2 border-[var(--accent)] pl-3 text-sm leading-6 text-[var(--ink)]">
                        {item.sentence}
                      </p>
                    ) : null}
                    {item.sentenceTranslation ? (
                      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                        {item.sentenceTranslation}
                      </p>
                    ) : null}
                    {item.sentenceSource ? (
                      <p className="mt-2 text-xs font-semibold text-[var(--muted)]">
                        Example: {item.sentenceSource}
                      </p>
                    ) : null}
                    {item.sourceName ? (
                      <p className="mt-3 text-xs font-semibold text-[var(--muted)]">
                        Source: {item.sourceName}
                      </p>
                    ) : null}
                    {missingRequiredFieldLabels(item).length > 0 ? (
                      <p className="mt-3 text-sm font-semibold text-[var(--error)]">
                        Missing required details:{" "}
                        {missingRequiredFieldLabels(item).join(", ")}.
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
