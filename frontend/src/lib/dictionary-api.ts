/** Retrieves local dictionary enrichment candidates for reviewed vocabulary expressions. */

export type DictionaryLookupCandidate = {
  entry_id: string;
  source_expression: string;
  headword: string;
  reading: string | null;
  definitions: string[];
  parts_of_speech: string[];
  match_kind: "exact" | "lemma";
};

export type DictionaryLookupResponse = {
  source_expression: string;
  status: "matched" | "needs-review" | "not-found";
  candidates: DictionaryLookupCandidate[];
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

export async function lookupDictionaryExpression(expression: string): Promise<DictionaryLookupResponse> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/dictionary-lookups`, {
      body: JSON.stringify({ expression }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  } catch {
    throw new Error("Tango Tori could not reach the local dictionary service.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorResponse(body) && typeof body.error?.message === "string") {
      throw new Error(body.error.message);
    }
    throw new Error("Tango Tori could not look up this word.");
  }

  return body as DictionaryLookupResponse;
}