/** Requests Anki packages and prepares timestamped download filenames for the browser. */

export type AnkiExportCard = {
  expression: string;
  sentence: string;
  reading: string;
  definition: string;
  source: string | null;
  sentence_translation?: string;
  sentence_source?: string | null;
};

type ApiErrorResponse = {
  error?: {
    message?: unknown;
  };
};

function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  return typeof value === "object" && value !== null && "error" in value;
}

function dateTimeSegment(now: Date): string {
  const parts = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ];
  const time = [String(now.getHours()).padStart(2, "0"), String(now.getMinutes()).padStart(2, "0")];
  return `${parts.join("-")} ${time.join("-")}`;
}

function fileSafeDeckName(deckName: string): string {
  const cleanedName = deckName
    .normalize("NFKC")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "");
  return cleanedName || "Deck";
}

export function createAnkiPackageFileName(deckName: string, now = new Date()): string {
  return `Tango Tori ${fileSafeDeckName(deckName)} ${dateTimeSegment(now)}.apkg`;
}

export async function downloadAnkiPackage(input: {
  deckName: string;
  cards: AnkiExportCard[];
  now?: Date;
}): Promise<{ fileName: string }> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/anki-packages`, {
      body: JSON.stringify({ deck_name: input.deckName, cards: input.cards }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  } catch {
    throw new Error("Tango Tori could not reach the Anki export service.");
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    if (isApiErrorResponse(body) && typeof body.error?.message === "string") {
      throw new Error(body.error.message);
    }
    throw new Error("Tango Tori could not create this Anki package.");
  }

  const packageBlob = new Blob([await response.arrayBuffer()], { type: "application/x-apkg" });
  if (packageBlob.size === 0) {
    throw new Error("Tango Tori received an empty Anki package.");
  }

  const fileName = createAnkiPackageFileName(input.deckName, input.now);
  const downloadUrl = URL.createObjectURL(packageBlob);
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = fileName;
  downloadLink.click();
  URL.revokeObjectURL(downloadUrl);
  return { fileName };
}