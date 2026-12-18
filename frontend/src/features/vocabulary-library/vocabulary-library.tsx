"use client";

/** Displays locally saved export vocabulary with source filtering and deletion controls. */

import { useEffect, useState } from "react";

import {
  clearVocabularyLibrary,
  deleteSource,
  deleteVocabulary,
  listSources,
  listVocabulary,
  type SavedVocabularyWithSources,
  type VocabularySource,
} from "@/lib/vocabulary-repository";

type VocabularyLibraryProps = {
  refreshKey?: number;
};

type VocabularyLibraryState =
  | { kind: "loading" }
  | { kind: "ready"; vocabulary: SavedVocabularyWithSources[]; sources: VocabularySource[] }
  | { kind: "failed"; message: string };

function storageMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Tango Tori could not access your local vocabulary library.";
}

export function VocabularyLibrary({ refreshKey = 0 }: VocabularyLibraryProps) {
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [libraryState, setLibraryState] = useState<VocabularyLibraryState>({ kind: "loading" });
  const [isClearing, setIsClearing] = useState(false);

  async function loadLibrary(sourceId: string | null = selectedSourceId) {
    setLibraryState({ kind: "loading" });
    try {
      const [vocabulary, sources] = await Promise.all([listVocabulary(sourceId ?? undefined), listSources()]);
      setLibraryState({ kind: "ready", vocabulary, sources });
    } catch (error) {
      setLibraryState({ kind: "failed", message: storageMessage(error) });
    }
  }

  useEffect(() => {
    let isCurrent = true;
    void Promise.all([listVocabulary(selectedSourceId ?? undefined), listSources()])
      .then(([vocabulary, sources]) => {
        if (isCurrent) {
          setLibraryState({ kind: "ready", vocabulary, sources });
        }
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setLibraryState({ kind: "failed", message: storageMessage(error) });
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [refreshKey, selectedSourceId]);

  async function handleSourceChange(sourceId: string) {
    const nextSourceId = sourceId || null;
    setSelectedSourceId(nextSourceId);
    await loadLibrary(nextSourceId);
  }

  async function handleDeleteVocabulary(vocabularyId: string) {
    try {
      await deleteVocabulary(vocabularyId);
      await loadLibrary();
    } catch (error) {
      setLibraryState({ kind: "failed", message: storageMessage(error) });
    }
  }

  async function handleDeleteSource(sourceId: string) {
    try {
      await deleteSource(sourceId);
      const nextSourceId = selectedSourceId === sourceId ? null : selectedSourceId;
      setSelectedSourceId(nextSourceId);
      await loadLibrary(nextSourceId);
    } catch (error) {
      setLibraryState({ kind: "failed", message: storageMessage(error) });
    }
  }

  async function handleClearLibrary() {
    setIsClearing(true);
    try {
      await clearVocabularyLibrary();
      setSelectedSourceId(null);
      await loadLibrary(null);
    } catch (error) {
      setLibraryState({ kind: "failed", message: storageMessage(error) });
    } finally {
      setIsClearing(false);
    }
  }

  return (
    <section aria-labelledby="vocabulary-library-heading" className="mt-10 border-t border-[var(--line)] pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--accent-dark)]">Local vocabulary</p>
          <h2 id="vocabulary-library-heading" className="mt-1 text-3xl font-bold tracking-[-0.04em] text-[var(--ink)]">
            Vocabulary library
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Saved words stay in this browser. Original page photos and OCR data are not stored.
          </p>
        </div>
        {libraryState.kind === "ready" && libraryState.vocabulary.length > 0 ? (
          <button
            className="min-h-11 rounded-xl border border-[var(--error-line)] px-4 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)] disabled:opacity-60"
            disabled={isClearing}
            onClick={() => void handleClearLibrary()}
            type="button"
          >
            {isClearing ? "Clearing" : "Clear vocabulary library"}
          </button>
        ) : null}
      </div>

      {libraryState.kind === "failed" ? (
        <div className="mt-5 rounded-2xl border border-[var(--error-line)] bg-[var(--error-soft)] p-4" role="alert">
          <p className="font-bold text-[var(--error)]">Local vocabulary could not be updated</p>
          <p className="mt-1 text-sm leading-6 text-[var(--error)]">{libraryState.message}</p>
          <button
            className="mt-3 min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
            onClick={() => void loadLibrary()}
            type="button"
          >
            Try again
          </button>
        </div>
      ) : null}

      {libraryState.kind === "loading" ? (
        <p className="mt-5 text-sm text-[var(--muted)]" role="status">
          Loading local vocabulary…
        </p>
      ) : null}

      {libraryState.kind === "ready" ? (
        <>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="block sm:min-w-72">
              <span className="text-sm font-bold text-[var(--ink)]">Filter by source</span>
              <select
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-white px-3 text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                onChange={(event) => void handleSourceChange(event.target.value)}
                value={selectedSourceId ?? ""}
              >
                <option value="">All sources</option>
                {libraryState.sources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.name}
                  </option>
                ))}
              </select>
            </label>
            {selectedSourceId ? (
              <button
                className="min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                onClick={() => void handleDeleteSource(selectedSourceId)}
                type="button"
              >
                Remove selected source
              </button>
            ) : null}
          </div>

          {libraryState.vocabulary.length === 0 ? (
            <p className="mt-5 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper)] p-5 text-sm leading-6 text-[var(--muted)]">
              {selectedSourceId
                ? "No saved words are linked to this source."
                : "Accepted vocabulary from earlier batches appears here. This page is separate from the current export batch."}
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {libraryState.vocabulary.map((vocabulary) => (
                <li className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4" key={vocabulary.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-lg font-bold text-[var(--ink)]">{vocabulary.expression}</h3>
                      {vocabulary.reading ? <p className="mt-1 text-sm text-[var(--muted)]">{vocabulary.reading}</p> : null}
                      {vocabulary.definition ? (
                        <p className="mt-1 text-sm leading-6 text-[var(--ink)]">{vocabulary.definition}</p>
                      ) : null}
                      {vocabulary.sentence ? (
                        <p className="mt-2 border-l-2 border-[var(--accent)] pl-3 text-sm leading-6 text-[var(--ink)]">
                          {vocabulary.sentence}
                        </p>
                      ) : null}
                      {vocabulary.sources.length > 0 ? (
                        <p className="mt-3 text-xs font-semibold text-[var(--muted)]">
                          Source{vocabulary.sources.length === 1 ? "" : "s"}: {vocabulary.sources.map(({ name }) => name).join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <button
                      aria-label={`Delete ${vocabulary.expression} from local vocabulary`}
                      className="min-h-11 rounded-xl border border-[var(--error-line)] px-3 text-sm font-bold text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                      onClick={() => void handleDeleteVocabulary(vocabulary.id)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}