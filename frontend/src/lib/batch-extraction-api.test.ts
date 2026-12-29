/** Verifies sequential browser extraction preserves page order and reports progress. */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  extractBatchImage,
  extractBatchImagesSequentially,
  summarizeBatchExtractionResults,
} from "./batch-extraction-api";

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

  it("reprocesses one failed image without changing its batch order", async () => {
    const file = new File(["retry"], "retry-page.jpg", { type: "image/jpeg" });
    const fetchMock = vi.fn().mockResolvedValue(successfulResponse("retry-page.jpg"));
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractBatchImage(
      { id: "retry-image", file, previewUrl: "blob:retry", previewStatus: "ready" },
      2,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      image_id: "retry-image",
      file_name: "retry-page.jpg",
      order: 2,
      status: "completed",
    });
  });

  it("returns a failed image result when a retry request is unsuccessful", async () => {
    const file = new File(["retry"], "retry-page.jpg", { type: "image/jpeg" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "OCR service timed out." } }), {
          status: 504,
        }),
      ),
    );

    const result = await extractBatchImage(
      { id: "retry-image", file, previewUrl: "blob:retry", previewStatus: "ready" },
      2,
    );

    expect(result).toEqual({
      image_id: "retry-image",
      file_name: "retry-page.jpg",
      order: 2,
      status: "failed",
      error: { code: "image-processing-failed", message: "OCR service timed out." },
    });
  });

  it("recalculates batch totals after a failed image succeeds on retry", () => {
    const summary = summarizeBatchExtractionResults([
      {
        image_id: "completed-image",
        file_name: "completed.jpg",
        order: 1,
        status: "completed",
        extraction: {
          detected_region_count: 1,
          matched_region_count: 1,
          uncertain_region_count: 0,
          unmatched_region_count: 0,
          region_matches: [],
          warnings: [],
        },
      },
      {
        image_id: "retried-image",
        file_name: "retried.jpg",
        order: 2,
        status: "needs-review",
        extraction: {
          detected_region_count: 2,
          matched_region_count: 1,
          uncertain_region_count: 1,
          unmatched_region_count: 0,
          region_matches: [],
          warnings: [],
        },
      },
    ]);

    expect(summary).toEqual({
      image_count: 2,
      completed_image_count: 1,
      needs_review_image_count: 1,
      failed_image_count: 0,
      detected_region_count: 3,
      extracted_word_count: 0,
      uncertain_region_count: 1,
      unmatched_region_count: 0,
    });
  });
});