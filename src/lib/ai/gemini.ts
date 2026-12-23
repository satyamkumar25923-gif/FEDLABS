import "server-only";

import { z } from "zod";

import { getSetting } from "@/lib/settings/store";

/**
 * Minimal Gemini client.
 *
 * Deliberately a direct fetch rather than an SDK: one endpoint, one call
 * shape, and the request body is visible in the file so you can see exactly
 * what is sent to a third party. That matters here because the prompt carries
 * the user's trend data.
 *
 * The API key is read from the encrypted settings store or the environment,
 * and never reaches the browser.
 */

export class GeminiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retriable: boolean = false
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

// gemini-2.5-flash is retired for new API keys ("no longer available to new
// users"), so a new key gets a 404 on it. The flash-lite line is the current
// free-tier workhorse and is what new keys can actually call.
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const generateResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional() })) })
          .optional(),
        finishReason: z.string().optional(),
      })
    )
    .optional(),
  promptFeedback: z
    .object({ blockReason: z.string().optional() })
    .optional(),
});

export async function hasGeminiKey(): Promise<boolean> {
  return Boolean(await getSetting("GEMINI_API_KEY"));
}

/**
 * Ask Gemini for JSON matching a schema.
 *
 * responseMimeType + responseSchema put the model in structured-output mode,
 * so we get parseable JSON instead of prose wrapped in code fences. We still
 * validate with zod afterwards: structured output is a strong constraint, not
 * a guarantee, and this is a trust boundary like any other external response.
 */
export async function generateJson<T>(input: {
  prompt: string;
  systemInstruction?: string;
  responseSchema: Record<string, unknown>;
  schema: z.ZodType<T>;
  temperature?: number;
}): Promise<T> {
  const apiKey = await getSetting("GEMINI_API_KEY");
  if (!apiKey) {
    throw new GeminiError("GEMINI_API_KEY is not set.", 0);
  }

  const model = (await getSetting("GEMINI_MODEL")) || DEFAULT_MODEL;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Header, not a query parameter: a key in a URL ends up in logs,
        // proxies and browser history.
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: input.prompt }] }],
        ...(input.systemInstruction
          ? { systemInstruction: { parts: [{ text: input.systemInstruction }] } }
          : {}),
        generationConfig: {
          temperature: input.temperature ?? 0.4,
          responseMimeType: "application/json",
          responseSchema: input.responseSchema,
        },
      }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string; status?: string };
    } | null;

    const message = body?.error?.message ?? `Gemini returned ${response.status}`;

    if (response.status === 404) {
      throw new GeminiError(
        `Model "${model}" was not found for this API key. Set GEMINI_MODEL in Settings to a model your key can use.`,
        404
      );
    }
    if (response.status === 429) {
      throw new GeminiError("Gemini rate limit reached. Try again shortly.", 429, true);
    }
    if (response.status === 400 && /API key/i.test(message)) {
      throw new GeminiError("That Gemini API key was rejected.", 400);
    }

    throw new GeminiError(message, response.status, response.status >= 500);
  }

  const parsed = generateResponseSchema.parse(await response.json());

  if (parsed.promptFeedback?.blockReason) {
    throw new GeminiError(
      `Gemini blocked the request: ${parsed.promptFeedback.blockReason}`,
      400
    );
  }

  const text = parsed.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new GeminiError("Gemini returned an empty response.", 502, true);
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GeminiError("Gemini returned text that was not valid JSON.", 502, true);
  }

  return input.schema.parse(json);
}

/** Models the key can actually use - surfaced in Settings to avoid guessing. */
export async function listModels(): Promise<string[]> {
  const apiKey = await getSetting("GEMINI_API_KEY");
  if (!apiKey) return [];

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models",
    { headers: { "x-goog-api-key": apiKey }, cache: "no-store" }
  );
  if (!response.ok) return [];

  const data = (await response.json()) as {
    models?: { name?: string; supportedGenerationMethods?: string[] }[];
  };

  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => (m.name ?? "").replace(/^models\//, ""))
    .filter(Boolean)
    .sort();
}
