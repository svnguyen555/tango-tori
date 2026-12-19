/** Verifies reviewed batch vocabulary can be exported to a named, remembered Anki deck. */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadAnkiPackage } from "@/lib/anki-export-api";
import {
  listAnkiDecks,
  recordAnkiExport,
  resetVocabularyDatabaseForTests,
} from "@/lib/vocabulary-repository";

import { ExportVocabularyBatch } from "./export-vocabulary-batch";

vi.mock("@/lib/anki-export-api", () => ({ downloadAnkiPackage: vi.fn() }));

const exportItem = {
  id: "vocabulary-1",
  expression: "経験",
  sentence: "経験を積んだ。",
  reading: "けいけん",
  definition: "experience",
  sourceName: "進撃の巨人",
};

afterEach(async () => {
  await resetVocabularyDatabaseForTests();
  vi.clearAllMocks();
});

describe("ExportVocabularyBatch", () => {
  it("exports a complete card and remembers the entered deck name after success", async () => {
    const user = userEvent.setup();
    vi.mocked(downloadAnkiPackage).mockResolvedValue({ fileName: "Tango Tori Reading 2026-12-18 14-35.apkg" });
    render(<ExportVocabularyBatch items={[exportItem]} />);

    await user.type(screen.getByRole("combobox", { name: /anki deck name/i }), "Reading");
    await user.click(screen.getByRole("button", { name: "Download Anki package (.apkg)" }));

    expect(downloadAnkiPackage).toHaveBeenCalledWith(expect.objectContaining({ deckName: "Reading" }));
    expect(await screen.findByText(/Download started for Tango Tori Reading/)).toBeVisible();
    await waitFor(async () => expect(await listAnkiDecks()).toEqual([expect.objectContaining({ name: "Reading" })]));
    expect(recordAnkiExport).toBeDefined();
  });

  it("retains cards and reports a recoverable export failure", async () => {
    const user = userEvent.setup();
    vi.mocked(downloadAnkiPackage).mockRejectedValue(new Error("Export service is unavailable."));
    render(<ExportVocabularyBatch items={[exportItem]} />);

    await user.type(screen.getByRole("combobox", { name: /anki deck name/i }), "Reading");
    await user.click(screen.getByRole("button", { name: "Download Anki package (.apkg)" }));

    expect(await screen.findByText(/Export service is unavailable/)).toBeVisible();
    expect(screen.getByText("経験")).toBeVisible();
    expect(await listAnkiDecks()).toEqual([]);
  });

  it("blocks export and identifies cards with missing required details", async () => {
    const incompleteItem = { ...exportItem, definition: null };
    render(<ExportVocabularyBatch items={[incompleteItem]} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Complete required card details before exporting");
    expect(screen.getByRole("alert")).toHaveTextContent("経験 needs definition.");
    expect(screen.getByText("Missing required details: definition.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download Anki package (.apkg)" })).toBeDisabled();
  });

  it("warns about optional sentence and source details without blocking export", async () => {
    const user = userEvent.setup();
    const incompleteOptionalItem = { ...exportItem, sentence: "", sourceName: null };
    const { rerender } = render(<ExportVocabularyBatch items={[incompleteOptionalItem]} />);

    expect(screen.getByRole("status")).toHaveTextContent("Optional card details missing");
    expect(screen.getByRole("status")).toHaveTextContent("経験 has no example sentence or source.");
    expect(screen.getByText("Optional details missing: example sentence and source.")).toBeVisible();
    await user.type(screen.getByRole("combobox", { name: /anki deck name/i }), "Reading");
    expect(screen.getByRole("button", { name: "Download Anki package (.apkg)" })).toBeEnabled();

    rerender(<ExportVocabularyBatch items={[exportItem]} />);

    expect(screen.queryByText("Optional card details missing")).not.toBeInTheDocument();
    expect(screen.queryByText("Optional details missing: example sentence and source.")).not.toBeInTheDocument();
  });
});