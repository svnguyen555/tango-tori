/** Verifies browser requests preserve each selected image and its stable source ID. */

import { afterEach, describe, expect, it, vi } from "vitest";

import { extractBatchImages } from "./batch-extraction-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("extractBatchImages", () => {
  it("posts source IDs and files in selected batch order", async () => {
    const firstFile = new File(["first"], "first-page.jpg", { type: "image/jpeg" });
    const secondFile = new File(["second"], "second-page.jpg", { type: "image/jpeg" });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          summary: {
            image_count: 2,
            completed_image_count: 2,
            needs_review_image_count: 0,
            failed_image_count: 0,
            detected_region_count: 0,
            extracted_word_count: 0,
            uncertain_region_count: 0,
            unmatched_region_count: 0,
          },
          images: [],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await extractBatchImages([
      { id: "image-one", file: firstFile, previewUrl: "blob:first", previewStatus: "ready" },
      { id: "image-two", file: secondFile, previewUrl: "blob:second", previewStatus: "ready" },
    ]);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/batches/text-extractions",
      expect.objectContaining({ method: "POST" }),
    );
    const requestOptions = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestOptions.body).toBeInstanceOf(FormData);
    const formData = requestOptions.body as FormData;
    expect(formData.getAll("image_ids")).toEqual(["image-one", "image-two"]);
    expect(formData.getAll("images")).toEqual([firstFile, secondFile]);
  });
});