/** Provides a separate page for browsing and managing the local vocabulary library. */

import Link from "next/link";

import { VocabularyLibrary } from "@/features/vocabulary-library/vocabulary-library";

export default function VocabularyPage() {
  return (
    <main className="min-h-dvh bg-[var(--background)]">
      <div className="mx-auto w-full max-w-5xl px-4 pb-12 pt-4 sm:px-8 sm:pt-6 lg:px-12">
        <header className="flex items-center justify-between gap-4" aria-label="Primary">
          <Link
            className="flex min-h-11 items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
            href="/"
          >
            <span className="grid size-11 place-items-center rounded-2xl bg-[var(--ink)] text-xl text-white shadow-[0_8px_24px_rgba(40,51,45,0.18)]">鳥</span>
            <span className="text-lg font-bold tracking-[-0.03em] text-[var(--ink)]">Tango Tori</span>
          </Link>
          <Link
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line-strong)] px-4 text-sm font-bold text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
            href="/"
          >
            New batch
          </Link>
        </header>
        <VocabularyLibrary />
      </div>
    </main>
  );
}