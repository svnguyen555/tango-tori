/** Verifies local image selection and explicit multi-image extraction on the batch capture page. */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_IMAGE_SIZE_BYTES } from "@/lib/image-validation";
import {
  clearVocabularyLibrary,
  listSources,
  listVocabulary,
  saveSource,
  saveVocabulary,
} from "@/lib/vocabulary-repository";
import type {
  BatchExtractionImageResult,
  BatchExtractionProgress,
  BatchExtractionResponse,
} from "@/lib/batch-extraction-api";

import { BatchCaptureView } from "./batch-capture-view";

const {
  extractBatchImage,
  extractBatchImagesSequentially,
  summarizeBatchExtractionResults,
  lookupDictionaryExpression,
  lookupExampleSentence,
} = vi.hoisted(() => ({
  extractBatchImagesSequentially: vi.fn(),
  extractBatchImage: vi.fn(),
  summarizeBatchExtractionResults: vi.fn(),
  lookupDictionaryExpression: vi.fn(),
  lookupExampleSentence: vi.fn(),
}));

vi.mock("@/lib/batch-extraction-api", () => ({
  extractBatchImage,
  extractBatchImagesSequentially,
  summarizeBatchExtractionResults,
}));
vi.mock("@/lib/dictionary-api", () => ({ lookupDictionaryExpression }));
vi.mock("@/lib/example-sentence-api", () => ({ lookupExampleSentence }));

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
            candidate_text: "厭わず",
            reading_text: "いと",
            confidence: 0.987,
            used_fallback_ocr: true,
            review_reasons: [],
            sentence_context: {
              text: "彼女は厭わず進んだ。",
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
            alternatives: [
              {
                text: "複雑",
                confidence: 0.24,
                source: "main-text",
              },
            ],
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
  extractBatchImage.mockReset();
  summarizeBatchExtractionResults.mockReset();
  summarizeBatchExtractionResults.mockImplementation((images: BatchExtractionImageResult[]) => ({
    image_count: images.length,
    completed_image_count: images.filter((image) => image.status === "completed").length,
    needs_review_image_count: images.filter((image) => image.status === "needs-review").length,
    failed_image_count: images.filter((image) => image.status === "failed").length,
    detected_region_count: 0,
    extracted_word_count: 0,
    uncertain_region_count: 0,
    unmatched_region_count: 0,
  }));
  lookupDictionaryExpression.mockReset();
  lookupDictionaryExpression.mockResolvedValue({
    source_expression: "",
    status: "not-found",
    candidates: [],
  });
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

  return clearVocabularyLibrary();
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
    await waitFor(() =>
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" }),
    );
    const batchResultsHeading = await screen.findByRole("heading", {
      name: "Batch extraction report",
    });
    const batchResultsSection = batchResultsHeading.closest("section")!;
    expect(within(batchResultsSection).getByText("経験")).toBeVisible();
    expect(within(batchResultsSection).queryByText(/Extraction confidence:/)).not.toBeInTheDocument();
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

  it("retries only a failed page and preserves completed page results", async () => {
    const user = userEvent.setup();
    const retriedImageResult: BatchExtractionResponse["images"][number] = {
      image_id: "second-image",
      file_name: "page-two.jpg",
      order: 2,
      status: "completed",
      extraction: {
        detected_region_count: 1,
        matched_region_count: 1,
        uncertain_region_count: 0,
        unmatched_region_count: 0,
        region_matches: [
          {
            status: "matched",
            candidate_text: "再試行",
            reading_text: null,
            confidence: 0.95,
            used_fallback_ocr: false,
            review_reasons: [],
          },
        ],
        warnings: [],
      },
    };
    extractBatchImagesSequentially.mockImplementation(
      async (images: Array<{ id: string; file: File }>) => ({
        ...successfulBatchResult,
        images: successfulBatchResult.images.map((image, index) => ({
          ...image,
          file_name: images[index].file.name,
          image_id: images[index].id,
        })),
      }),
    );
    extractBatchImage.mockImplementation(async (image: { id: string; file: File }, order: number) => ({
      ...retriedImageResult,
      image_id: image.id,
      file_name: image.file.name,
      order,
    }));
    render(<BatchCaptureView />);
    const firstFile = createImageFile("page-one.jpg");
    const secondFile = createImageFile("page-two.jpg");
    await user.upload(getFileInput(), [firstFile, secondFile]);
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    await user.click(
      within(resultsSection).getByRole("button", { name: "Retry processing page-two.jpg" }),
    );

    await waitFor(() => expect(extractBatchImage).toHaveBeenCalledTimes(1));
    expect(extractBatchImage).toHaveBeenCalledWith(
      expect.objectContaining({ file: secondFile }),
      2,
    );
    expect(await within(resultsSection).findByText("再試行")).toBeVisible();
    expect(within(resultsSection).getByText("経験")).toBeVisible();
    expect(
      within(resultsSection).queryByRole("button", { name: "Retry processing page-two.jpg" }),
    ).not.toBeInTheDocument();
  });

  it("returns a failed page to an actionable state when its retry fails", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockImplementation(
      async (images: Array<{ id: string; file: File }>) => ({
        ...successfulBatchResult,
        images: successfulBatchResult.images.map((image, index) => ({
          ...image,
          file_name: images[index].file.name,
          image_id: images[index].id,
        })),
      }),
    );
    extractBatchImage.mockImplementation(async (image: { id: string; file: File }, order: number) => ({
      image_id: image.id,
      file_name: image.file.name,
      order,
      status: "failed" as const,
      error: { code: "image-processing-failed", message: "OCR service timed out." },
    }));
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), [
      createImageFile("page-one.jpg"),
      createImageFile("page-two.jpg"),
    ]);
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    const retryButton = await screen.findByRole("button", {
      name: "Retry processing page-two.jpg",
    });
    await user.click(retryButton);

    expect(await screen.findByText("OCR service timed out.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Retry processing page-two.jpg" }),
    ).toBeEnabled();
  });

  it("opens matching source-page thumbnails from completed and failed reports", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockImplementation(
      async (images: Array<{ id: string; file: File }>) => ({
        ...successfulBatchResult,
        images: successfulBatchResult.images.map((image, index) => ({
          ...image,
          file_name: images[index].file.name,
          image_id: images[index].id,
        })),
      }),
    );
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), [
      createImageFile("page-one.jpg"),
      createImageFile("page-two.jpg"),
    ]);

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    const completedThumbnail = await screen.findByRole("button", {
      name: "View source page for page-one.jpg",
    });
    expect(screen.getByRole("button", { name: "View source page for page-two.jpg" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Source page thumbnail for page-one.jpg" })).toHaveAttribute(
      "src",
      "blob:page-one.jpg",
    );

    await user.click(completedThumbnail);

    const viewer = screen.getByRole("dialog", { name: "Source page for page-one.jpg" });
    expect(within(viewer).getByRole("img", { name: "Source page for page-one.jpg" })).toHaveAttribute(
      "src",
      "blob:page-one.jpg",
    );
    const closeButton = within(viewer).getByRole("button", { name: "Close source page viewer" });
    expect(closeButton).toHaveFocus();

    await user.tab();
    expect(closeButton).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Source page for page-one.jpg" })).not.toBeInTheDocument();
    expect(completedThumbnail).toHaveFocus();
  });

  it("shows source-preview fallback text when a report image preview is unavailable", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockImplementation(
      async (images: Array<{ id: string; file: File }>) => ({
        ...successfulBatchResult,
        images: successfulBatchResult.images.map((image, index) => ({
          ...image,
          file_name: images[index].file.name,
          image_id: images[index].id,
        })),
      }),
    );
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), [
      createImageFile("page-one.jpg"),
      createImageFile("page-two.jpg"),
    ]);
    fireEvent.error(screen.getByRole("img", { name: "Preview of page-one.jpg" }));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    expect(await screen.findByText("Source preview unavailable")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "View source page for page-one.jpg" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View source page for page-two.jpg" })).toBeVisible();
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
    expect(within(resultsSection).queryByText("Highlight crop retry")).not.toBeInTheDocument();
    expect(within(resultsSection).queryByText(/Extraction confidence:/)).not.toBeInTheDocument();
    expect(within(resultsSection).queryByText(/Possible reading:/)).not.toBeInTheDocument();
    await user.click(within(resultsSection).getByRole("button", { name: "Edit word 厭わず" }));
    const correctionInput = screen.getByRole("textbox", { name: "Correct extracted word" });
    await user.clear(correctionInput);
    await user.type(correctionInput, "厭わずに");
    await user.click(screen.getByRole("button", { name: "Save corrected word" }));

    expect(within(resultsSection).getByText("厭わずに")).toBeVisible();
    expect(within(resultsSection).getByText("Original OCR: 厭わず")).toBeVisible();
  });

  it("does not show OCR suggestions for uncertain extracted text", async () => {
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

    expect(within(resultsSection).getByText("No word entered")).toBeVisible();
    expect(within(resultsSection).queryByText("OCR suggestions")).not.toBeInTheDocument();
    expect(
      within(resultsSection).queryByRole("button", { name: "Use 複雑 (24%)" }),
    ).not.toBeInTheDocument();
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
    await user.click(within(resultsSection).getByRole("button", { name: "Remove 厭わず" }));

    expect(within(resultsSection).getByText("Dismissed region")).toBeVisible();
    expect(screen.getByText("0 extracted words")).toBeVisible();

    await user.type(
      within(resultsSection).getByRole("textbox", { name: "Manually add a word for review-page.jpg" }),
      "反射的",
    );
    await user.click(within(resultsSection).getByRole("button", { name: "Add word" }));

    expect(within(resultsSection).getByText("反射的")).toBeVisible();
    expect(screen.getByText("1 extracted word")).toBeVisible();
    expect(screen.getByText("Manually added")).toBeVisible();
    expect(within(resultsSection).getByText("Manually entered")).toBeVisible();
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
        within(resultsSection).getByRole("button", { name: "Edit sentence for 厭わず" }),
    );
    const contextInput = screen.getByRole("textbox", { name: "Correct sentence context" });
    await user.clear(contextInput);
    await user.type(contextInput, "彼女は厭わずに進んだ。");
    await user.click(screen.getByRole("button", { name: "Save corrected sentence context" }));

    expect(within(resultsSection).getByText("彼女は厭わずに進んだ。")).toBeVisible();
    expect(within(resultsSection).queryByText("Original context: 彼女は厭わず進んだ。")).toBeNull();
    expect(within(resultsSection).getByText("Context: manually edited")).toBeVisible();
  });

  it("orders word editing before sentence editing and uses word-source labels", async () => {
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
    const editSentenceButton = within(resultsSection).getByRole("button", {
      name: "Edit sentence for 厭わず",
    });
    const editWordButton = within(resultsSection).getByRole("button", {
      name: "Edit word 厭わず",
    });

    expect(
      editWordButton.compareDocumentPosition(editSentenceButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(
      within(resultsSection).getByRole("button", { name: "Set word source for 厭わず" }),
    ).toBeVisible();
  });

  it("explains why an external example is unavailable without a dictionary match", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("no-dictionary-match.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    const exampleButton = await within(resultsSection).findByRole("button", {
      name: "Use external example sentence for 経験",
    });

    expect(exampleButton).toBeDisabled();
    expect(
      within(resultsSection).getByText(
        "A matching dictionary entry is required before using an external example.",
      ),
    ).toBeVisible();
  });

  it("explains that an external example waits for dictionary lookup", async () => {
    const user = userEvent.setup();
    let resolveDictionaryLookup: ((response: unknown) => void) | undefined;
    lookupDictionaryExpression.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDictionaryLookup = resolve;
        }),
    );
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("dictionary-loading.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    const exampleButton = await within(resultsSection).findByRole("button", {
      name: "Use external example sentence for 経験",
    });

    expect(exampleButton).toBeDisabled();
    expect(
      within(resultsSection).getByText(
        "Wait for dictionary lookup to finish before using an external example.",
      ),
    ).toBeVisible();

    resolveDictionaryLookup?.({
      source_expression: "経験",
      status: "not-found",
      candidates: [],
    });
  });

  it("replaces context with a confirmed external example and includes its English translation", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirm);
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    lookupDictionaryExpression.mockResolvedValue({
      source_expression: "経験",
      status: "matched",
      candidates: [
        {
          entry_id: "1000000",
          source_expression: "経験",
          headword: "経験",
          reading: "けいけん",
          definitions: ["experience"],
          parts_of_speech: ["noun"],
          match_kind: "exact",
        },
      ],
    });
    lookupExampleSentence.mockResolvedValue({
      status: "found",
      sentence: "経験を積んだ。",
      translation: "I gained experience.",
      source: "Tatoeba",
    });
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("example-page.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    const exampleButton = await within(resultsSection).findByRole("button", {
      name: "Use external example sentence for 経験",
    });
    await user.click(exampleButton);

    expect(confirm).toHaveBeenCalledOnce();
    expect(lookupExampleSentence).not.toHaveBeenCalled();
    expect(within(resultsSection).getByText("経験を積んだ。")).toBeVisible();

    confirm.mockReturnValue(true);
    await user.click(exampleButton);

    expect(await within(resultsSection).findByText("English: I gained experience.")).toBeVisible();
    expect(within(resultsSection).getByText("Example source: Tatoeba")).toBeVisible();
    const exportHeading = screen.getByRole("heading", { name: "Export vocabulary batch" });
    const exportSection = exportHeading.closest("section");
    if (!exportSection) {
      throw new Error("Export vocabulary batch section was not found.");
    }
    expect(await within(exportSection).findByText("I gained experience.")).toBeVisible();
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
    expect(await within(resultsSection).findByText(/Dictionary form:/)).toBeVisible();
    expect(within(resultsSection).queryByText("Dictionary match")).not.toBeInTheDocument();
    expect(within(resultsSection).queryByText("Context: high confidence")).not.toBeInTheDocument();
    expect(within(resultsSection).getByText(/Dictionary form:/)).toHaveTextContent("始まる");
    expect(within(resultsSection).getByText("Reading: はじまる")).toBeVisible();
    expect(within(resultsSection).getByText("Definition: to begin; to start")).toBeVisible();
    expect(within(resultsSection).getByText("始まらない")).toBeVisible();
    expect(within(resultsSection).getByText("会議はまだ始まらない。")).toBeVisible();
    const exportHeading = screen.getByRole("heading", { name: "Export vocabulary batch" });
    const exportSection = exportHeading.closest("section");
    if (!exportSection) {
      throw new Error("Export vocabulary batch section was not found.");
    }
    expect(await within(exportSection).findByText("始まる")).toBeVisible();
    expect(within(exportSection).queryByText("始まらない")).not.toBeInTheDocument();
    expect(within(exportSection).getByText("会議はまだ始まらない。")).toBeVisible();
    expect(lookupDictionaryExpression).toHaveBeenCalledWith("始まらない");
    expect(
      within(resultsSection).queryByRole("button", {
        name: "Look up dictionary entry for 始まらない",
      }),
    ).not.toBeInTheDocument();
  });

  it("automatically enriches manually added and corrected words", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    lookupDictionaryExpression.mockImplementation(async (expression: string) => ({
      source_expression: expression,
      status: "matched" as const,
      candidates: [
        {
          entry_id: `entry-${expression}`,
          source_expression: expression,
          headword: expression,
          reading: `${expression}-reading`,
          definitions: [`${expression}-definition`],
          parts_of_speech: ["noun"],
          match_kind: "exact" as const,
        },
      ],
    }));
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }

    await screen.findByText("Definition: 経験-definition");
    await user.type(
      within(resultsSection).getByRole("textbox", {
        name: "Manually add a word for page-one.jpg",
      }),
      "手動語",
    );
    await user.click(within(resultsSection).getByRole("button", { name: "Add word" }));
    await waitFor(() => expect(lookupDictionaryExpression).toHaveBeenCalledWith("手動語"));
    expect(await screen.findByText("Definition: 手動語-definition")).toBeVisible();

    await user.click(within(resultsSection).getByRole("button", { name: "Edit word 経験" }));
    const correctionInput = screen.getByRole("textbox", { name: "Correct extracted word" });
    await user.clear(correctionInput);
    await user.type(correctionInput, "経験値");
    await user.click(screen.getByRole("button", { name: "Save corrected word" }));

    expect(await screen.findByText("Definition: 経験値-definition")).toBeVisible();
    expect(lookupDictionaryExpression).toHaveBeenCalledWith("手動語");
    expect(lookupDictionaryExpression).toHaveBeenCalledWith("経験値");
  });

  it("adds report cards to the current export batch and synchronizes a saved source", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    lookupDictionaryExpression.mockResolvedValue({
      source_expression: "経験",
      status: "matched",
      candidates: [
        {
          entry_id: "1000001",
          source_expression: "経験",
          headword: "経験",
          reading: "けいけん",
          definitions: ["experience"],
          parts_of_speech: ["noun"],
          match_kind: "exact",
        },
      ],
    });
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }

    await screen.findByText("Definition: experience");
    expect(within(resultsSection).queryByText("Dictionary match")).not.toBeInTheDocument();
    await user.click(within(resultsSection).getByRole("button", { name: "Set word source for 経験" }));
    const sourceInput = within(resultsSection).getByPlaceholderText(
      "Enter a book or word source title here",
    );
    expect(sourceInput).toHaveAttribute("placeholder", "Enter a book or word source title here");
    await user.type(sourceInput, "進撃の巨人");
    await user.click(screen.getByRole("button", { name: "Save Word Source" }));
    await waitFor(() =>
      expect(listSources()).resolves.toEqual([expect.objectContaining({ name: "進撃の巨人" })]),
    );
    const exportHeading = screen.getByRole("heading", { name: "Export vocabulary batch" });
    const exportSection = exportHeading.closest("section");
    if (!exportSection) {
      throw new Error("Export vocabulary batch section was not found.");
    }

    expect(await within(exportSection).findByText("けいけん")).toBeVisible();
    expect(within(exportSection).getByText("experience")).toBeVisible();
    expect(within(exportSection).getByText(/Word source: 進撃の巨人/)).toBeVisible();
    expect((await listVocabulary())[0]).toEqual(
      expect.objectContaining({ expression: "経験", sources: [expect.objectContaining({ name: "進撃の巨人" })] }),
    );
    expect(within(resultsSection).queryByRole("button", { name: "Accept 経験" })).not.toBeInTheDocument();
  });

  it("synchronizes automatic dictionary enrichment to the current export batch", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    let resolveLookup: ((response: {
      source_expression: string;
      status: "matched";
      candidates: {
        entry_id: string;
        source_expression: string;
        headword: string;
        reading: string;
        definitions: string[];
        parts_of_speech: string[];
        match_kind: "exact";
      }[];
    }) => void) | undefined;
    lookupDictionaryExpression.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }

    const lookingUpBadge = await within(resultsSection).findByText("Looking up");
    expect(lookingUpBadge).toHaveClass("inline-flex");
    expect(lookingUpBadge.querySelector("[aria-hidden='true']")).toHaveClass("animate-spin");

    resolveLookup?.({
      source_expression: "経験",
      status: "matched",
      candidates: [
        {
          entry_id: "1000001",
          source_expression: "経験",
          headword: "経験",
          reading: "けいけん",
          definitions: ["experience"],
          parts_of_speech: ["noun"],
          match_kind: "exact",
        },
      ],
    });

    const exportHeading = screen.getByRole("heading", { name: "Export vocabulary batch" });
    const exportSection = exportHeading.closest("section");
    if (!exportSection) {
      throw new Error("Export vocabulary batch section was not found.");
    }
    expect(await within(exportSection).findByText("experience")).toBeVisible();
    expect(await listVocabulary()).toEqual([]);
  });

  it("synchronizes manual additions and explicit word, context, and source saves", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }

    const exportHeading = screen.getByRole("heading", { name: "Export vocabulary batch" });
    const exportSection = exportHeading.closest("section");
    if (!exportSection) {
      throw new Error("Export vocabulary batch section was not found.");
    }

    await user.type(
      screen.getByRole("textbox", {
        name: "Word source for all current vocabulary cards",
      }),
      "練習帳",
    );
    await user.type(
      within(resultsSection).getByRole("textbox", { name: "Manually add a word for page-one.jpg" }),
      "手動語",
    );
    await user.click(within(resultsSection).getByRole("button", { name: "Add word" }));
    expect(await within(exportSection).findByText("手動語")).toBeVisible();

    await user.click(within(resultsSection).getByRole("button", { name: "Edit word 経験" }));
    const wordInput = screen.getByRole("textbox", { name: "Correct extracted word" });
    await user.clear(wordInput);
    await user.type(wordInput, "経験値");
    await user.click(screen.getByRole("button", { name: "Save corrected word" }));
    expect(await within(exportSection).findByText("経験値")).toBeVisible();

    await user.click(within(resultsSection).getByRole("button", { name: "Edit sentence for 経験値" }));
    const contextInput = screen.getByRole("textbox", { name: "Correct sentence context" });
    await user.clear(contextInput);
    await user.type(contextInput, "経験値を積んだ。");
    await user.click(screen.getByRole("button", { name: "Save corrected sentence context" }));
    expect(await within(exportSection).findByText("経験値を積んだ。")).toBeVisible();
    await user.click(within(resultsSection).getByRole("button", { name: "Set word source for 経験値" }));
    await user.type(
      within(resultsSection).getByPlaceholderText("Enter a book or word source title here"),
      "練習帳",
    );
    await user.click(screen.getByRole("button", { name: "Save Word Source" }));

    expect(await within(exportSection).findByText("Word source: 練習帳")).toBeVisible();
    expect((await listVocabulary())[0]).toEqual(
      expect.objectContaining({
        expression: "経験値",
        sentence: "経験値を積んだ。",
        sources: [expect.objectContaining({ name: "練習帳" })],
      }),
    );
  });

  it("applies one source to all current extracted and manually added export cards", async () => {
    const user = userEvent.setup();
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }
    const exportHeading = screen.getByRole("heading", { name: "Export vocabulary batch" });
    const exportSection = exportHeading.closest("section");
    if (!exportSection) {
      throw new Error("Export vocabulary batch section was not found.");
    }

    await user.type(
      screen.getByRole("textbox", {
        name: "Word source for all current vocabulary cards",
      }),
      "練習帳",
    );
    await user.type(
      within(resultsSection).getByRole("textbox", { name: "Manually add a word for page-one.jpg" }),
      "手動語",
    );
    await user.click(within(resultsSection).getByRole("button", { name: "Add word" }));
    const updatedResultsHeading = await screen.findByRole("heading", {
      name: "Batch extraction report",
    });
    const updatedResultsSection = updatedResultsHeading.closest("section");
    if (!updatedResultsSection) {
      throw new Error("Updated batch results section was not found.");
    }
    const applySourceButton = screen.getByRole("button", { name: "Apply Word Source to All" });
    expect(applySourceButton).toBeEnabled();
    await user.click(applySourceButton);

    expect(
      await screen.findByText("練習帳 was applied to all current vocabulary cards."),
    ).toBeVisible();
    const updatedExportHeading = screen.getByRole("heading", {
      name: "Export vocabulary batch",
    });
    const updatedExportSection = updatedExportHeading.closest("section");
    if (!updatedExportSection) {
      throw new Error("Updated export vocabulary batch section was not found.");
    }
    expect(await within(updatedExportSection).findAllByText("Word source: 練習帳")).toHaveLength(2);
    expect(await listSources()).toEqual([expect.objectContaining({ name: "練習帳" })]);
    expect(await listVocabulary()).toEqual([]);
  });

  it("keeps an existing library word in the current export batch while linking a new source", async () => {
    const user = userEvent.setup();
    await saveVocabulary({
      expression: "経験",
      sentence: "最初の文。",
      reading: "けいけん",
      definition: "experience",
      sourceName: "以前の本",
    });
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }

    await user.click(within(resultsSection).getByRole("button", { name: "Set word source for 経験" }));
    await user.type(
      within(resultsSection).getByPlaceholderText("Enter a book or word source title here"),
      "新しい本",
    );
    await user.click(screen.getByRole("button", { name: "Save Word Source" }));

    expect(screen.getByText("1 word ready")).toBeVisible();
    expect((await listVocabulary())[0]).toEqual(
      expect.objectContaining({
        sentence: "最初の文。",
        sources: [
          expect.objectContaining({ name: "以前の本" }),
          expect.objectContaining({ name: "新しい本" }),
        ],
      }),
    );
  });

  it("shows matching saved sources in a styled picker and lets the user choose one", async () => {
    const user = userEvent.setup();
    await saveSource("進撃の巨人");
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));

    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));
    const resultsHeading = await screen.findByRole("heading", { name: "Batch extraction report" });
    const resultsSection = resultsHeading.closest("section");
    if (!resultsSection) {
      throw new Error("Batch results section was not found.");
    }

    await user.click(within(resultsSection).getByRole("button", { name: "Set word source for 経験" }));
    const savedSourceButton = await screen.findByRole("button", {
      name: "Use saved word source 進撃の巨人",
    });
    await user.click(savedSourceButton);

    expect(
      within(resultsSection).getByPlaceholderText("Enter a book or word source title here"),
    ).toHaveValue("進撃の巨人");
  });

  it("shows saved-source buttons for the batch-wide source control", async () => {
    const user = userEvent.setup();
    await saveSource("進撃の巨人");
    extractBatchImagesSequentially.mockResolvedValue(successfulBatchResult);
    render(<BatchCaptureView />);
    await user.upload(getFileInput(), createImageFile("page-one.jpg"));
    await user.click(screen.getByRole("button", { name: "Extract highlighted words" }));

    await user.click(
      await screen.findByRole("button", {
        name: "Use saved word source for all cards 進撃の巨人",
      }),
    );

    expect(
      screen.getByRole("textbox", {
        name: "Word source for all current vocabulary cards",
      }),
    ).toHaveValue("進撃の巨人");
  });
});