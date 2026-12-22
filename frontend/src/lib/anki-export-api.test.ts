/** Verifies Anki package requests trigger timestamped downloads and surface export errors. */

import { afterEach, describe, expect, it, vi } from "vitest";

import { createAnkiPackageFileName, downloadAnkiPackage } from "./anki-export-api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createAnkiPackageFileName", () => {
  it("includes a filesystem-safe deck name and timestamp", () => {
    expect(createAnkiPackageFileName("Japanese::Reading", new Date(2026, 11, 18, 14, 35))).toBe(
      "Tango Tori Japanese--Reading 2026-12-18 14-35.apkg",
    );
  });
});

describe("downloadAnkiPackage", () => {
  it("sends reviewed cards and starts an apkg download", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("anki-package", { status: 200 }));
    const createObjectUrl = vi.fn<(blob: Blob) => string>().mockReturnValue("blob:anki-package");
    const revokeObjectUrl = vi.fn();
    const click = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl });
    vi.spyOn(document, "createElement").mockReturnValue({ click } as unknown as HTMLAnchorElement);

    const result = await downloadAnkiPackage({
      deckName: "Reading",
      cards: [
        {
          expression: "経験",
          sentence: "経験を積んだ。",
          sentence_translation: "I gained experience.",
          sentence_source: "Tatoeba",
          reading: "けいけん",
          definition: "experience",
          source: null,
        },
      ],
      now: new Date(2026, 11, 18, 14, 35),
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/anki-packages",
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"deck_name":"Reading"') }),
    );
    expect(fetchMock.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        body: expect.stringContaining('"sentence_translation":"I gained experience."'),
      }),
    );
    expect(result.fileName).toBe("Tango Tori Reading 2026-12-18 14-35.apkg");
    expect(createObjectUrl).toHaveBeenCalledWith(
      expect.objectContaining({ size: 12, type: "application/x-apkg" }),
    );
    expect(click).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:anki-package");
  });

  it("reports an actionable API error without a download", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Card data is incomplete." } }), { status: 422 })));

    await expect(downloadAnkiPackage({ deckName: "Reading", cards: [] })).rejects.toThrow(
      "Card data is incomplete.",
    );
  });
});