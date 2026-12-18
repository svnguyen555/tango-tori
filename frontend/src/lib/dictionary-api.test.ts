/** Verifies browser dictionary lookup sends reviewed vocabulary and surfaces service errors. */

import { afterEach, describe, expect, it, vi } from "vitest";

import { lookupDictionaryExpression } from "./dictionary-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lookupDictionaryExpression", () => {
  it("sends a reviewed source expression and returns dictionary candidates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          source_expression: "始まらない",
          status: "matched",
          candidates: [
            {
              entry_id: "1000000",
              source_expression: "始まらない",
              headword: "始まる",
              reading: "はじまる",
              definitions: ["to begin"],
              parts_of_speech: ["intransitive verb"],
              match_kind: "lemma",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await lookupDictionaryExpression("始まらない");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/dictionary-lookups",
      expect.objectContaining({
        body: JSON.stringify({ expression: "始まらない" }),
        method: "POST",
      }),
    );
    expect(response.candidates[0]).toMatchObject({
      headword: "始まる",
      definitions: ["to begin"],
    });
  });

  it("reports a recoverable dictionary-service error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { message: "Local JMdict data is not configured." } }),
          { status: 503 },
        ),
      ),
    );

    await expect(lookupDictionaryExpression("始まらない")).rejects.toThrow(
      "Local JMdict data is not configured.",
    );
  });
});