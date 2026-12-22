/** Retrieves optional local Japanese-English example sentence pairs for dictionary entries. */

export type ExampleSentenceResponse = {
  status: "found" | "not-found";
  sentence: string | null;
  translation: string | null;
  source: string | null;
};

type ApiErrorResponse = {
  error?: { message?: unknown };
};

function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  return typeof value === "object" && value !== null && "error" in value;
}

export async function lookupExampleSentence(entryId: string): Promise<ExampleSentenceResponse> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/example-sentences`, {
      body: JSON.stringify({ entry_id: entryId }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  } catch {
    throw new Error("Tango Tori could not reach the local example sentence service.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorResponse(body) && typeof body.error?.message === "string") {
      throw new Error(body.error.message);
    }
    throw new Error("Tango Tori could not find an external example sentence.");
  }
  return body as ExampleSentenceResponse;
}