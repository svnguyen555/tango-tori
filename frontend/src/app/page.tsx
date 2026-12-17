const workflow = [
  {
    number: "01",
    title: "Capture pages",
    description: "Select photos of highlighted Japanese text from your phone.",
  },
  {
    number: "02",
    title: "Review words",
    description: "Check extracted vocabulary, context, readings, and definitions.",
  },
  {
    number: "03",
    title: "Export to Anki",
    description: "Download one clean deck ready to open in AnkiMobile.",
  },
];

export default function Home() {
  return (
    <main className="min-h-dvh overflow-hidden bg-[var(--background)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-8 pt-5 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between" aria-label="Primary">
          <a className="flex items-center gap-3" href="#top" aria-label="Tango Tori home">
            <span className="grid size-11 place-items-center rounded-2xl bg-[var(--ink)] text-xl text-white shadow-[0_8px_24px_rgba(40,51,45,0.18)]">
              鳥
            </span>
            <span className="text-lg font-bold tracking-[-0.03em] text-[var(--ink)]">
              Tango Tori
            </span>
          </a>
          <span className="rounded-full border border-[var(--line)] bg-white/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
            Foundation
          </span>
        </header>

        <section
          id="top"
          className="grid flex-1 items-center gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:py-20"
        >
          <div className="max-w-2xl">
            <p className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-dark)]">
              <span className="size-2 rounded-full bg-[var(--accent)]" />
              Japanese vocabulary, from page to deck
            </p>
            <h1 className="text-balance text-5xl font-bold leading-[0.98] tracking-[-0.055em] text-[var(--ink)] sm:text-6xl lg:text-7xl">
              Keep the words that stopped you.
            </h1>
            <p className="mt-6 max-w-xl text-pretty text-lg leading-8 text-[var(--muted)] sm:text-xl">
              Photograph highlighted passages from Japanese books, review the
              vocabulary in its original context, and turn it into Anki cards.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <button
                className="min-h-12 cursor-not-allowed rounded-2xl bg-[var(--accent)] px-6 py-3.5 font-bold text-[var(--ink)] opacity-70 shadow-[0_12px_28px_rgba(235,189,74,0.22)]"
                disabled
                type="button"
              >
                Start a batch — coming soon
              </button>
              <a
                className="grid min-h-12 place-items-center rounded-2xl border border-[var(--line)] bg-white/60 px-6 py-3.5 font-semibold text-[var(--ink)] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-dark)]"
                href="#workflow"
              >
                See the workflow
              </a>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:mr-0">
            <div className="absolute -left-8 top-12 size-32 rounded-full bg-[var(--accent-soft)] blur-2xl" />
            <div className="absolute -right-8 bottom-12 size-36 rounded-full bg-[var(--sage-soft)] blur-2xl" />
            <div className="relative rotate-2 rounded-[2rem] border border-white/80 bg-white/85 p-4 shadow-[0_28px_80px_rgba(40,51,45,0.14)] backdrop-blur">
              <div className="rounded-[1.4rem] bg-[var(--paper)] p-5 sm:p-7">
                <div className="mb-6 flex items-center justify-between text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  <span>Page 42</span>
                  <span className="rounded-full bg-[var(--sage-soft)] px-3 py-1 text-[var(--sage-dark)]">
                    3 highlights
                  </span>
                </div>
                <div className="space-y-4 text-[15px] leading-8 tracking-[0.08em] text-stone-700 sm:text-base">
                  <p>
                    旅を続けるうちに、彼女は少しずつ新しい生活に
                    <mark>慣れて</mark>いった。
                  </p>
                  <p>
                    それでも故郷の景色を思い出すと、胸に
                    <mark>懐かしい</mark>気持ちが広がった。
                  </p>
                  <p>
                    明日のことはまだ分からない。ただ、この
                    <mark>経験</mark>を大切にしたかった。
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="workflow"
          aria-labelledby="workflow-title"
          className="border-t border-[var(--line)] py-10"
        >
          <h2 id="workflow-title" className="sr-only">
            Tango Tori workflow
          </h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {workflow.map((step) => (
              <li
                className="rounded-2xl border border-[var(--line)] bg-white/45 p-5"
                key={step.number}
              >
                <span className="text-xs font-bold tracking-[0.14em] text-[var(--accent-dark)]">
                  {step.number}
                </span>
                <h3 className="mt-3 font-bold text-[var(--ink)]">{step.title}</h3>
                <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
