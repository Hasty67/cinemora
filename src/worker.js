
async function callAI(env, system, prompt, maxTokens = 4000) {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("AI service is not configured.");
  }

  const model =
    env.OPENROUTER_MODEL ||
    "nvidia/nemotron-3.5-super-vl:free";

  let response;

  try {
    response = await fetch(OPENROUTER_URL, {
      method: "POST",

      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "X-Title": "CINEMORA AI Film Studio"
      },

      body: JSON.stringify({
        model,

        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt }
        ],

        temperature: 0.7,
        max_tokens: maxTokens,

        reasoning: {
          effort: "low"
        },

        response_format: {
          type: "json_object"
        }
      }),

      signal: AbortSignal.timeout(60000)
    });

  } catch (error) {
    console.error("OpenRouter connection failed:", {
      name: error.name,
      message: error.message,
      model
    });

    if (
      error.name === "TimeoutError" ||
      error.name === "AbortError"
    ) {
      const timeoutError = new Error(
        "AI provider timed out after 60 seconds."
      );

      timeoutError.name = "TimeoutError";
      throw timeoutError;
    }

    throw new Error(
      `Could not connect to OpenRouter: ${error.message}`
    );
  }

  const raw = await response.text();

  let result;

  try {
    result = JSON.parse(raw);
  } catch {
    console.error("OpenRouter invalid response:", {
      status: response.status,
      response: raw.slice(0, 1000)
    });

    throw new Error(
      `AI provider returned unreadable data (HTTP ${response.status}).`
    );
  }

  if (!response.ok) {
    const providerError =
      result.error?.message || "Unknown provider error";

    console.error("OpenRouter API error:", {
      status: response.status,
      model,
      error: providerError
    });

    if (response.status === 401) {
      throw new Error("OpenRouter API key is invalid.");
    }

    if (response.status === 402) {
      throw new Error("OpenRouter requires credits.");
    }

    if (response.status === 429) {
      throw new Error(
        "AI usage limit reached. Please try again later."
      );
    }

    throw new Error(
      `OpenRouter error ${response.status}: ${providerError}`
    );
  }

  const choice = result.choices?.[0];
  const content = choice?.message?.content;

  let text = typeof content === "string"
    ? content.trim()
    : Array.isArray(content)
      ? content.map(part =>
          typeof part === "string"
            ? part
            : part.text || ""
        ).join("").trim()
      : "";

  if (!text) {
    console.error("OpenRouter empty response:", {
      model,
      finish_reason: choice?.finish_reason,
      response_id: result.id,
      usage: result.usage,
      message: choice?.message
    });

    throw new Error(
      `AI returned empty content. Finish reason: ${choice?.finish_reason || "unknown"}.`
    );
  }

  text = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(text);

  } catch (error) {
    console.error("AI JSON parsing failed:", {
      model,
      error: error.message,
      response: text.slice(0, 1000)
    });

    throw new Error(
      "AI generated content but returned invalid JSON."
    );
  }
}


