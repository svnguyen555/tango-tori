/** Verifies local image selection and explicit multi-image extraction on the batch capture page. */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_IMAGE_SIZE_BYTES } from "@/lib/image-validation";
import type {
  BatchExtractionProgress,
  BatchExtractionResponse,
} from "@/lib/batch-extraction-api";

import { BatchCaptureView } from "./batch-capture-view";

const { extractBatchImagesSequentially, lookupDictionaryExpression } = vi.hoisted(() => ({
  extractBatchImagesSequentially: vi.fn(),
  lookupDictionaryExpression: vi.fn(),
}));

vi.mock("@/lib/batch-extraction-api", () => ({ extractBatchImagesSequentially }));
vi.mock("@/lib/dictionary-api", () => ({ lookupDictionaryExpression }));

const createObjectUrl = vi.fn<(file: Blob) => string>();
const revokeObjectUrl = vi.fn<(url: string) => void>();
const scrollIntoView = vi.fn();

const successfulBatchResult: BatchExtractionResponse = {
  summary: {
    image_count: 2,
    completed_image_count: 1,
    needs_review_image_count: 0,
    failed_image_count: 1,
    detected_region_count: 1,
    extracted_word_count: 1,
    uncertain_region_count: 0,
    unmatched_region_count: 0,
  },
  images: [
    {
      image_id: "first-image",
      file_name: "page-one.jpg",
      order: 1,
      status: "completed" as const,
      extraction: {
        detected_region_count: 1,
        matched_region_count: 1,
        uncertain_region_count: 0,
        unmatched_region_count: 0,
        region_matches: [
          {
            status: "matched" as const,
            candidate_text: "経験",
            reading_text: null,
            confidence: 0.96,
            used_fallback_ocr: false,
            review_reasons: [],
            sentence_context: {
              text: "経験を積んだ。",
              status: "high-confidence" as const,
              review_reasons: [],
            },
          },
        ],
        warnings: [],
      },
    },
    {
      image_id: "second-image",
      file_name: "page-two.jpg",
      order: 2,
      status: "failed" as const,
      error: {
        code: "image-processing-failed",
        message: "This page could not be processed. You can retry it later.",
      },
    },
  ],
};

const reviewBatchResult: BatchExtractionResponse = {
  summary: {
    image_count: 1,
    completed_image_count: 0,
    needs_review_image_count: 1,
    failed_image_count: 0,
    detected_region_count: 2,
    extracted_word_count: 1,
    uncertain_region_count: 1,
    unmatched_region_count: 0,
  },
  images: [
    {
      image_id: "review-image",
      file_name: "review-page.jpg",
      order: 1,
      status: "needs-review",
      extraction: {
        detected_region_count: 2,
        matched_region_count: 1,
        uncertain_region_count: 1,
        unmatched_region_count: 0,
        region_matches: [
          {
            status: "matched",
            candidate_text: "厭わずにも",
            reading_text: "いと",
            confidence: 0.987,
            used_fallback_ocr: true,
            review_reasons: [],
            sentence_context: {
              text: "彼女は厭わずにも進んだ。",
              status: "needs-review" as const,
              review_reasons: ["The source word or OCR confidence needs review."],
            },
          },
          {
            status: "uncertain",
            candidate_text: null,
            reading_text: null,
            confidence: 0.24,
            used_fallback_ocr: false,
            review_reasons: ["low-ocr-confidence"],
            sentence_context: {
              text: null,
              status: "not-found" as const,
              review_reasons: ["The highlighted word could not be located in full-page OCR text."],
            },
          },
        ],
        warnings: ["1 highlighted region needs OCR review."],
      },
    },
  ],
};

function createImageFile(name: string, type = "image/jpeg", size = 1024): File {
  const file = new File(["image"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function getFileInput(): HTMLInputElement {
  return screen.getByLabelText(/select photos/i);
}

function getSelectedImageNames(): string[] {
  const selectedPagesHeading = screen.getByRole("heading", { name: "Selected pages" });
  const selectedPagesSection = selectedPagesHeading.closest("section");

  if (!selectedPagesSection) {
    throw new Error("Selected pages section was not found.");
  }

  return within(selectedPagesSection)
    .getAllByRole("listitem")
    .map((listItem) => within(listItem).getByTitle(/\.(jpg|png)$/i).textContent ?? "");
}

beforeEach(() => {
  createObjectUrl.mockReset();
  revokeObjectUrl.mockReset();
  scrollIntoView.mockReset();
  extractBatchImagesSequentially.mockReset();
  lookupDictionaryExpression.mockReset();
  createObjectUrl.mockImplementation((file) => `blob:${(file as File).name}`);

  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: createObjectUrl,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revokeObjectUrl,
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
});

describe("BatchCaptureView", () => {
  it("starts with an empty local batch and disabled extraction", () => {
    render(<BatchCaptureView />);

    expect(screen.getByRole("heading", { name: "No page photos selected yet" })).toBeVisible();
    expect(screen.getByText("0", { selector: "p" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Extract highlighted words" })).toBeDisabled();
    expect(screen.getByText(/stay in this browser until you explicitly start extraction/i)).toBeVisible();
  });

  it("selects multiple images and displays them in selection order", async () => {
    const user = userEvent.setup();
    render(<BatchCaptureView />);
    const files = [createImageFile("page-one.jpg"), createImageFile("page-two.png", "image/png")];

    await user.upload(getFileInput(), files);

    expect(getSelectedImageNames()).toEqual(["page-one.jpg", "page-two.png"]);
    expect(screen.getByText("2 of 10")).toBeVisible();
    expect(createObjectUrl).toHaveBeenCalledTimes(2);
  });

  it("allows selected images to be reordered with accessible buttons", async () => {
    const user = userEvent.setup();
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), [
      createImageFile("page-one.jpg"),
      createImageFile("page-two.jpg"),
    ]);

    await user.click(screen.getByRole("button", { name: "Move page-two.jpg up" }));

    expect(getSelectedImageNames()).toEqual(["page-two.jpg", "page-one.jpg"]);
    expect(screen.getByRole("button", { name: "Move page-two.jpg up" })).toBeDisabled();
  });

  it("removes an image and releases its local preview URL", async () => {
    const user = userEvent.setup();
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));

    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(screen.queryByText("page-one.jpg")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No page photos selected yet" })).toBeVisible();
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:page-one.jpg");
  });

  it("shows recoverable validation feedback without rejecting valid files", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<BatchCaptureView />);
    const oversizedImage = createImageFile(
      "large-page.jpg",
      "image/jpeg",
      MAX_IMAGE_SIZE_BYTES + 1,
    );

    await user.upload(getFileInput(), [
      createImageFile("page-one.jpg"),
      createImageFile("notes.txt", "text/plain"),
      oversizedImage,
    ]);

    expect(screen.getByText("page-one.jpg")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("notes.txt is not a supported image");
    expect(screen.getByRole("alert")).toHaveTextContent("large-page.jpg is larger than 15 MiB");

    await user.click(screen.getByRole("button", { name: "Dismiss image selection errors" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a selected file when its browser preview cannot be displayed", async () => {
    const user = userEvent.setup();
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));

    fireEvent.error(screen.getByRole("img", { name: "Preview of page-one.jpg" }));

    expect(screen.getByText("Preview unavailable. The file remains selected.")).toBeVisible();
    expect(screen.getByText("page-one.jpg")).toBeVisible();
  });

  it("releases remaining preview URLs when the workflow unmounts", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BatchCaptureView />);
    await user.upload(getFileInput(), [
      createImageFile("page-one.jpg"),
      createImageFile("page-two.jpg"),
    ]);

    unmount();

    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:page-one.jpg");
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:page-two.jpg");
  });

  it("locks batch editing, shows per-page progress, and preserves displayed order", async () => {
    const user = userEvent.setup();
    let finishExtraction: ((result: BatchExtractionResponse) => void) | undefined;
    const pendingResult = new Promise<BatchExtractionResponse>((resolve) => {
      finishExtraction = resolve;
    });
    extractBatchImagesSequentially.mockImplementation(
      (
        images: Array<{ id: string; file: File }>,
        onProgress: (progress: BatchExtractionProgress) => void,
      ) => {
      onProgress({
        completedImageCount: 0,
        totalImageCount: images.length,
        images: images.map((image, index) => ({
          imageId: image.id,
          fileName: image.file.name,
          order: index + 1,
          status: index === 0 ? "processing" : "queued",
        })),
      });
      return pendingResult;
      },
    );
    render(<BatchCaptureView />);
    const firstImage = createImageFile("page-one.jpg");
    const secondImage = createImageFile("page-two.jpg");

    await user.upload(getFileInput(), [firstImage, secondImage]);
    await user.click(screen.getByRole("button", { name: "Move page-two.jpg up" }));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    await waitFor(() => expect(extractBatchImagesSequentially).toHaveBeenCalledTimes(1));
    expect(extractBatchImagesSequentially).toHaveBeenCalledWith([
      expect.objectContaining({ file: secondImage }),
      expect.objectContaining({ file: firstImage }),
    ], expect.any(Function));
    expect(await screen.findByRole("heading", { name: "Processing page 1 of 2" })).toBeVisible();
    expect(screen.getByText("Processing…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Move page-two.jpg down" })).toBeDisabled();
    for (const removeButton of screen.getAllByRole("button", { name: "Remove" })) {
      expect(removeButton).toBeDisabled();
    }
    expect(screen.getByText("Extraction in progress")).toBeVisible();
    finishExtraction?.(successfulBatchResult);
    expect(await screen.findByRole("heading", { name: "Batch extraction report" })).toBeVisible();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    expect(screen.getByText("経験")).toBeVisible();
    expect(screen.getByText("This page could not be processed. You can retry it later.")).toBeVisible();
  });

  it("shows a recoverable error when the processing service cannot be reached", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockRejectedValue(
      new Error("Tango Tori could not reach the local processing service."),
    );
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tango Tori could not reach the local processing service.",
    );
  });

  it("preserves original OCR text when a user corrects an extracted word", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(reviewBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("review-page.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    await user.click(within(resultsSection).getByRole("button", { name: "Edit 厭わずにも" }));
    const correctionInput = screen.getByRole("textbox", { name: "Correct extracted word" });
    await user.clear(correctionInput);
    await user.type(correctionInput, "厭わずに");
    await user.click(screen.getByRole("button", { name: "Save corrected word" }));

    expect(screen.getByText("厭わずに")).toBeVisible();
    expect(screen.getByText("Original OCR: 厭わずにも")).toBeVisible();
  });

  it("updates a page report when a user removes a result and manually adds a word", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(reviewBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("review-page.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    await user.click(within(resultsSection).getByRole("button", { name: "Remove 厭わずにも" }));

    expect(screen.getByText("Dismissed region")).toBeVisible();
    expect(screen.getByText("0 extracted words")).toBeVisible();

    await user.type(
      within(resultsSection).getByRole("textbox", { name: "Manually add a word for review-page.jpg" }),
      "反射的",
    );
    await user.click(within(resultsSection).getByRole("button", { name: "Add word" }));

    expect(screen.getByText("反射的")).toBeVisible();
    expect(screen.getByText("1 extracted word")).toBeVisible();
    expect(screen.getByText("Manually added")).toBeVisible();
  });

  it("labels sentence context as manually edited when a user corrects it", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(reviewBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("review-page.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    await user.click(
      within(resultsSection).getByRole("button", { name: "Edit context for 厭わずにも" }),
    );
    const contextInput = screen.getByRole("textbox", { name: "Correct sentence context" });
    await user.clear(contextInput);
    await user.type(contextInput, "彼女は厭わずに進んだ。");
    await user.click(screen.getByRole("button", { name: "Save corrected sentence context" }));

    expect(screen.getByText("彼女は厭わずに進んだ。")).toBeVisible();
    expect(screen.getByText("Original context: 彼女は厭わずにも進んだ。")).toBeVisible();
    expect(screen.getByText("Context: manually edited")).toBeVisible();
  });

  it("shows a plain-form dictionary entry while preserving the reviewed source expression", async () => {
    const user = userEvent.setup();
    const inflectedBatchResult: BatchExtractionResponse = {
      summary: {
        image_count: 1,
        completed_image_count: 1,
        needs_review_image_count: 0,
        failed_image_count: 0,
        detected_region_count: 1,
        extracted_word_count: 1,
        uncertain_region_count: 0,
        unmatched_region_count: 0,
      },
      images: [
        {
          image_id: "dictionary-image",
          file_name: "dictionary-page.jpg",
          order: 1,
          status: "completed",
          extraction: {
            detected_region_count: 1,
            matched_region_count: 1,
            uncertain_region_count: 0,
            unmatched_region_count: 0,
            region_matches: [
              {
                status: "matched",
                candidate_text: "始まらない",
                reading_text: null,
                confidence: 0.98,
                used_fallback_ocr: false,
                review_reasons: [],
                sentence_context: {
                  text: "会議はまだ始まらない。",
                  status: "high-confidence",
                  review_reasons: [],
                },
              },
            ],
            warnings: [],
          },
        },
      ],
    };
    extractBatchImagesSequentially.mockResolvedValue(inflectedBatchResult);
    lookupDictionaryExpression.mockResolvedValue({
      source_expression: "始まらない",
      status: "matched",
      candidates: [
        {
          entry_id: "1000000",
          source_expression: "始まらない",
          headword: "始まる",
          reading: "はじまる",
          definitions: ["to begin", "to start"],
          parts_of_speech: ["intransitive verb"],
          match_kind: "lemma",
        },
      ],
    });
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("dictionary-page.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    await user.click(
      within(resultsSection).getByRole("button", {
        name: "Look up dictionary entry for 始まらない",
      }),
    );

    expect(await screen.findByText("Dictionary match")).toBeVisible();
    expect(screen.getByText(/Dictionary form:/)).toHaveTextContent("始まる");
    expect(screen.getByText("Reading: はじまる")).toBeVisible();
    expect(screen.getByText("Definition: to begin; to start")).toBeVisible();
    expect(screen.getByText("始まらない")).toBeVisible();
    expect(lookupDictionaryExpression).toHaveBeenCalledWith("始まらない");
  });
});