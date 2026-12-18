/** Verifies sequential browser extraction preserves page order and reports progress. */

import { afterEach, describe, expect, it, vi } from "vitest";

import { extractBatchImagesSequentially } from "./batch-extraction-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function successfulResponse(fileName: string): Response {
  return new Response(
    JSON.stringify({
      file_name: fileName,
      detected_region_count: 1,
      matched_region_count: 1,
      uncertain_region_count: 0,
      unmatched_region_count: 0,
      region_matches: [
        {
          status: "matched",
          candidate_text: "経験",
          reading_text: null,
          confidence: 0.96,
          used_fallback_ocr: false,
          review_reasons: [],
        },
      ],
      warnings: [],
    }),
    { status: 200 },
  );
}

describe("extractBatchImagesSequentially", () => {
  it("processes selected images in order and reports truthful per-page progress", async () => {
    const firstFile = new File(["first"], "first-page.jpg", { type: "image/jpeg" });
    const secondFile = new File(["second"], "second-page.jpg", { type: "image/jpeg" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(successfulResponse("first-page.jpg"))
      .mockResolvedValueOnce(successfulResponse("second-page.jpg"));
    vi.stubGlobal("fetch", fetchMock);
    const progressSnapshots: string[] = [];

    const result = await extractBatchImagesSequentially(
      [
        { id: "image-one", file: firstFile, previewUrl: "blob:first", previewStatus: "ready" },
        { id: "image-two", file: secondFile, previewUrl: "blob:second", previewStatus: "ready" },
      ],
      (progress) => {
        progressSnapshots.push(progress.images.map((image) => image.status).join(","));
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:8000/api/v1/images/text-extraction",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:8000/api/v1/images/text-extraction",
      expect.objectContaining({ method: "POST" }),
    );
    const firstRequest = fetchMock.mock.calls[0][1] as RequestInit;
    const secondRequest = fetchMock.mock.calls[1][1] as RequestInit;
    expect((firstRequest.body as FormData).get("image")).toBe(firstFile);
    expect((secondRequest.body as FormData).get("image")).toBe(secondFile);
    expect(progressSnapshots).toEqual([
      "queued,queued",
      "processing,queued",
      "completed,queued",
      "completed,processing",
      "completed,completed",
    ]);
    expect(result.summary.completed_image_count).toBe(2);
    expect(result.summary.extracted_word_count).toBe(2);
  });

  it("keeps completed pages when a later image request fails", async () => {
    const firstFile = new File(["first"], "first-page.jpg", { type: "image/jpeg" });
    const secondFile = new File(["second"], "second-page.jpg", { type: "image/jpeg" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(successfulResponse("first-page.jpg"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Unsupported image." } }), { status: 415 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractBatchImagesSequentially(
      [
        { id: "image-one", file: firstFile, previewUrl: "blob:first", previewStatus: "ready" },
        { id: "image-two", file: secondFile, previewUrl: "blob:second", previewStatus: "ready" },
      ],
      () => undefined,
    );

    expect(result.summary.completed_image_count).toBe(1);
    expect(result.summary.failed_image_count).toBe(1);
    expect(result.images[0].status).toBe("completed");
    expect(result.images[1]).toMatchObject({
      status: "failed",
      error: { message: "Unsupported image." },
    });
  });
});