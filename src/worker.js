import { createProviderManager } from "./providers/provider-manager.js";


/* =========================================
   CINEMORA — CLOUDFLARE AI FILM ENGINE
   OpenRouter secure backend
========================================= */

const OPENROUTER_URL =
  "https://openrouter.ai/api/v1/chat/completions";

const SCENE_COUNTS = {
  "1 minute": 3,
  "2 minutes": 4,
  "5 minutes": 6,
  "10 minutes": 8,
  "15 minutes": 10,
  "30 minutes": 12
};

// =========================================
// JSON RESPONSE
// =========================================

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

// =========================================
// SAFE AI JSON PARSER
// =========================================

function parseAIJson(content) {
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("AI returned an empty response.");
  }

  let text = content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  // First try parsing the entire response.
  try {
    return JSON.parse(text);
  } catch {
    // Continue and extract the first complete JSON object.
  }

  const start = text.indexOf("{");

  if (start === -1) {
    throw new Error("AI did not return a valid JSON object.");
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth++;
    } else if (char === "}") {
      depth--;

      if (depth === 0) {
        return JSON.parse(text.slice(start, i + 1));
      }
    }
  }

  throw new Error("AI returned incomplete JSON.");
}

// =========================================
// OPENROUTER AI ENGINE
// =========================================

async function callAI(env, system, prompt, maxTokens = 4000) {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("AI service is not configured.");
  }

  const model =
    env.OPENROUTER_MODEL ||
    "nvidia/nemotron-3.5-lightning:free";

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
          {
            role: "system",
            content: system
          },
          {
            role: "user",
            content: prompt
          }
        ],

        temperature: 0.7,
        max_tokens: maxTokens,

      reasoning: {
  effort: "none"
},
        // response_format intentionally omitted.
        // The free model does not support it.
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

  const text = typeof content === "string"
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

  try {
    return parseAIJson(text);

  } catch (error) {
    console.warn("AI returned malformed JSON. Retrying once:", {
      model,
      error: error.message,
      finish_reason: choice?.finish_reason,
      response_length: text.length
    });

    // Free models occasionally wrap JSON in commentary or stop mid-object.
    // Regenerate the same result once with stricter, compact JSON instructions.
    let retryResponse;

    try {
      retryResponse = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "X-Title": "CINEMORA AI Film Studio"
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: `${system}

IMPORTANT RETRY INSTRUCTIONS:
Return one complete, syntactically valid JSON object only.
Do not use Markdown, code fences, comments, or text outside the JSON.
Keep the required fields and make the wording concise enough to finish the object.`
            },
            {
              role: "user",
              content: prompt
            }
          ],
          temperature: 0.2,
          max_tokens: maxTokens,
          reasoning: { effort: "none" }
        }),
        signal: AbortSignal.timeout(60000)
      });
    } catch (retryError) {
      console.error("AI JSON retry request failed:", retryError);
      throw new Error("The AI response was incomplete and the retry could not connect. Please try again.");
    }

    const retryRaw = await retryResponse.text();
    let retryResult;

    try {
      retryResult = JSON.parse(retryRaw);
    } catch {
      throw new Error("The AI retry returned an unreadable response. Please try again.");
    }

    if (!retryResponse.ok) {
      const retryMessage = retryResult.error?.message || "Unknown provider error";
      throw new Error(`AI retry failed (${retryResponse.status}): ${retryMessage}`);
    }

    const retryContent = retryResult.choices?.[0]?.message?.content;
    const retryText = typeof retryContent === "string"
      ? retryContent.trim()
      : Array.isArray(retryContent)
        ? retryContent.map(part => typeof part === "string" ? part : part.text || "").join("").trim()
        : "";

    if (!retryText) {
      throw new Error("The AI retry returned an empty response. Please try again.");
    }

    try {
      return parseAIJson(retryText);
    } catch (retryParseError) {
      console.error("AI JSON retry also failed:", {
        model,
        error: retryParseError.message,
        finish_reason: retryResult.choices?.[0]?.finish_reason,
        response_length: retryText.length,
        response: retryText.slice(-1000)
      });
      throw new Error("CINEMORA couldn't get a complete story response after two attempts. Please try again, or shorten the story idea.");
    }
  }
}

// =========================================
// VALIDATE FILM REQUEST
// =========================================

function validateFilm(body) {
  if (!body || typeof body.prompt !== "string") {
    return "Please provide a film idea.";
  }

  if (
    body.prompt.trim().length < 10 ||
    body.prompt.length > 3000
  ) {
    return "Your film idea must contain between 10 and 3000 characters.";
  }

  const genres = [
    "Drama",
    "Action",
    "Horror",
    "Thriller",
    "Romance",
    "Science Fiction",
    "Fantasy",
    "Comedy",
    "Documentary",
    "Adventure",
    "Animation"
  ];

  const styles = [
    "Cinematic Realism",
    "Anime",
    "3D Animation",
    "Fantasy Cinematic",
    "Documentary",
    "Vintage Film",
    "Photorealistic"
  ];

  if (!genres.includes(body.genre)) {
    return "Invalid film genre.";
  }

  if (!styles.includes(body.visualStyle)) {
    return "Invalid visual style.";
  }

  if (!SCENE_COUNTS[body.duration]) {
    return "Invalid film duration.";
  }

  if (
    !["16:9", "9:16", "1:1", "2.39:1"].includes(body.format)
  ) {
    return "Invalid video format.";
  }

  if (
    typeof body.extraDetails !== "undefined" &&
    typeof body.extraDetails !== "string"
  ) {
    return "Additional directions must be text.";
  }

  if ((body.extraDetails || "").length > 2000) {
    return "Additional directions are too long.";
  }

  return null;
}

// =========================================
// GENERATE FILM OUTLINE
// =========================================

async function generateOutline(body, env) {
  const error = validateFilm(body);

  if (error) {
    return json({ error }, 400);
  }

  const totalScenes = SCENE_COUNTS[body.duration];

  const system = `
You are CINEMORA, an expert film director and screenwriter.

Create the foundation for an original film.

Return valid JSON only:

{
  "title": "Film title",
  "tagline": "Film tagline",
  "logline": "One sentence describing the story",
  "synopsis": "Complete story summary including ending",
  "characters": [
    {
      "name": "Character name",
      "description": "Personality and role",
      "appearance": "Consistent physical appearance"
    }
  ],
  "scenePlan": [
    {
      "title": "Scene title",
      "description": "What happens",
      "purpose": "Why it matters",
      "duration": "Approximate duration"
    }
  ]
}

Create exactly ${totalScenes} scenes.

Establish a clear beginning, middle and ending.
Keep character appearances consistent.
Make the final scene resolve the main conflict.
Do not write dialogue yet.
Return JSON only.

Do not use Markdown code fences.
Do not add explanations outside the JSON.
`;

  const prompt = `
FILM IDEA:
${body.prompt.trim()}

GENRE: ${body.genre}
VISUAL STYLE: ${body.visualStyle}
DURATION: ${body.duration}
FORMAT: ${body.format}

ADDITIONAL DIRECTION:
${body.extraDetails || "Use your creative judgment."}
`;

  const outline = await callAI(env, system, prompt, 4000);

  if (
    !outline.title ||
    !Array.isArray(outline.characters) ||
    !Array.isArray(outline.scenePlan) ||
    outline.scenePlan.length !== totalScenes
  ) {
    throw new Error("The AI returned an incomplete film outline.");
  }

  return json({
    success: true,
    outline,
    totalScenes
  });
}

// =========================================
// GENERATE INDIVIDUAL SCENE
// =========================================

async function generateScene(body, env) {
  const {
    outline,
    sceneIndex,
    totalScenes,
    settings,
    previousScenes
  } = body;

  if (
    !outline ||
    !Array.isArray(outline.characters) ||
    !Array.isArray(outline.scenePlan) ||
    !Number.isInteger(sceneIndex) ||
    !Number.isInteger(totalScenes) ||
    sceneIndex < 0 ||
    sceneIndex >= totalScenes ||
    !outline.scenePlan[sceneIndex] ||
    outline.scenePlan.length !== totalScenes
  ) {
    return json({
      error: "Invalid scene-generation request."
    }, 400);
  }

  const system = `
You are CINEMORA's professional screenwriter and cinematographer.

Write exactly ONE complete screenplay scene.

Return valid JSON:

{
  "title": "Scene title",
  "description": "Detailed visual action",
  "dialogue": "Natural dialogue with speaker names",
  "camera": "Camera angles and movements",
  "lighting": "Lighting and atmosphere",
  "duration": "Approximate duration",
  "videoPrompt": "Detailed standalone AI video prompt"
}

Preserve character appearances and personalities.
Maintain continuity with previous scenes.
Follow the supplied scene plan.
Make dialogue natural and meaningful.
Return JSON only.

Do not use Markdown code fences.
Do not add explanations outside the JSON.
`;

  const prompt = `
FILM: ${outline.title}
SYNOPSIS: ${outline.synopsis}

GENRE: ${settings?.genre || "Drama"}
VISUAL STYLE: ${settings?.visualStyle || "Cinematic Realism"}
FORMAT: ${settings?.format || "16:9"}

CHARACTERS:
${JSON.stringify(outline.characters)}

SCENE: ${sceneIndex + 1} of ${totalScenes}

SCENE PLAN:
${JSON.stringify(outline.scenePlan[sceneIndex])}

PREVIOUS SCENES:
${JSON.stringify(previousScenes || [])}

Write this scene now.
`;

  const scene = await callAI(env, system, prompt, 2500);

  if (!scene.title || !scene.description) {
    throw new Error("The AI returned an incomplete scene.");
  }

  return json({
    success: true,
    scene,
    sceneIndex
  });
}

// =========================================
// IMPROVE EXISTING SCENE
// =========================================

async function improveScene(body, env) {
  if (
    !body.scene ||
    typeof body.scene !== "object" ||
    typeof body.instruction !== "string" ||
    !body.instruction.trim() ||
    body.instruction.length > 1000
  ) {
    return json({
      error: "A scene and valid improvement instruction are required."
    }, 400);
  }

  const system = `
You are CINEMORA's professional scene editor.

Improve only the supplied scene.

Preserve the story, character identities,
appearances, continuity, genre and visual style.

Return valid JSON:

{
  "title": "Scene title",
  "description": "Improved scene action",
  "dialogue": "Improved dialogue",
  "camera": "Camera directions",
  "lighting": "Lighting directions",
  "duration": "Approximate duration",
  "videoPrompt": "Detailed standalone video prompt"
}

Do not return a complete screenplay.
Return JSON only.

Do not use Markdown code fences.
Do not add explanations outside the JSON.
`;

  const prompt = `
FILM: ${body.film?.title || "Untitled Film"}
GENRE: ${body.film?.genre || "Not specified"}

CHARACTERS:
${JSON.stringify(body.film?.characters || [])}

CURRENT SCENE:
${JSON.stringify(body.scene)}

IMPROVEMENT REQUEST:
${body.instruction.trim()}
`;

  const scene = await callAI(env, system, prompt, 2500);

  if (!scene.title || !scene.description) {
    throw new Error("The improved scene is incomplete.");
  }

  return json({
    success: true,
    scene
  });
}


// =========================================
// HUGGING FACE VIDEO GENERATION
// Browser talks only to this secure Worker route.
// =========================================

const HF_VIDEO_SPACE =
  "https://upsampler-wan-2-2-5b-video.hf.space";

function getVideoDimensions(format) {
  switch (format) {
    case "9:16": return { height: 768, width: 448 };
    case "1:1": return { height: 512, width: 512 };
    case "2.39:1": return { height: 384, width: 896 };
    default: return { height: 448, width: 768 };
  }
}

async function generateVideo(body, env) {
  if (!env.HF_TOKEN) {
    throw new Error("Video engine is not configured. Add the HF_TOKEN secret in Cloudflare.");
  }

  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${env.HF_TOKEN}`,
    "X-HF-Authorization": `Bearer ${env.HF_TOKEN}`
  };

  if (body.action === "start") {
    const prompt = String(body.prompt || "").trim();

    if (prompt.length < 5 || prompt.length > 3000) {
      return json({ error: "Please provide a video prompt between 5 and 3000 characters." }, 400);
    }

    const dimensions = getVideoDimensions(body.format || "16:9");

    const response = await fetch(
      `${HF_VIDEO_SPACE}/gradio_api/call/generate_video`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          data: [
            null,
            prompt,
            dimensions.height,
            dimensions.width,
            "blurry, distorted, low quality, flickering, malformed anatomy",
            2,
            0,
            4,
            44,
            true
          ]
        }),
        signal: AbortSignal.timeout(30000)
      }
    );

    const raw = await response.text();
    let result;

    try {
      result = JSON.parse(raw);
    } catch {
      throw new Error("Hugging Face returned an unreadable queue response.");
    }

    if (!response.ok || !result.event_id) {
      throw new Error(result.error || result.detail || `Video queue request failed (HTTP ${response.status}).`);
    }

    return json({
      success: true,
      eventId: result.event_id,
      message: "Your video has joined the generation queue."
    });
  }

  if (body.action === "poll") {
    const eventId = String(body.eventId || "").trim();

    if (!/^[a-zA-Z0-9_-]{5,200}$/.test(eventId)) {
      return json({ error: "Invalid video job identifier." }, 400);
    }

    const response = await fetch(
      `${HF_VIDEO_SPACE}/gradio_api/call/generate_video/${encodeURIComponent(eventId)}`,
      {
        method: "GET",
        headers: {
          "X-HF-Authorization": `Bearer ${env.HF_TOKEN}`,
          "Accept": "text/event-stream"
        },
        signal: AbortSignal.timeout(240000)
      }
    );

    const raw = await response.text();

    if (!response.ok) {
      throw new Error(`Hugging Face video request failed (HTTP ${response.status}). ${raw.slice(0, 300)}`);
    }

    let completedData = null;
    let streamError = null;

    for (const block of raw.split(/\r?\n\r?\n/)) {
      const lines = block.split(/\r?\n/);
      const eventLine = lines.find(line => line.startsWith("event:"));
      const eventName = eventLine ? eventLine.slice(6).trim() : "";
      const dataText = lines
        .filter(line => line.startsWith("data:"))
        .map(line => line.slice(5).trim())
        .join("\n");

      if (!dataText) continue;

      if (eventName === "error") {
        streamError = dataText;
      }

      if (eventName === "complete") {
        try {
          completedData = JSON.parse(dataText);
        } catch {
          throw new Error("The video engine returned an invalid completion response.");
        }
      }
    }

    if (streamError) {
      throw new Error(`Video generation failed: ${streamError}`);
    }

    if (!Array.isArray(completedData) || !completedData[0]) {
      throw new Error("The video engine did not return a completed video. Please try again.");
    }

    const output = completedData[0];
    const videoFile = output.video || output;
    let videoUrl = videoFile.url || videoFile.path || null;

    if (videoUrl && videoUrl.startsWith("/")) {
      videoUrl = `${HF_VIDEO_SPACE}/gradio_api/file=${videoUrl}`;
    }

    if (!videoUrl) {
      throw new Error("The video was generated, but Hugging Face did not return a playable file URL.");
    }

    return json({
      success: true,
      clip: {
        url: videoUrl,
        seed: completedData[1] ?? null,
        duration: 2,
        format: body.format || "16:9"
      }
    });
  }

  return json({ error: "Unknown video action." }, 400);
}

// =========================================
// VIDEO PROVIDER REGISTRY
// =========================================

// Hugging Face remains the default during Phase 1. Additional providers can
// be registered here without changing the Studio's existing API contract.
const providerManager = createProviderManager({
  defaultVideoProvider: "huggingface",
  videoProviders: {
    huggingface: {
      name: "Hugging Face — Wan 2.2",
      capabilities: {
        textToVideo: true,
        imageToVideo: false,
        audioGeneration: false,
        hostedInference: true,
        pricing: "Free-tier availability and queue times depend on the host."
      },
      generate: generateVideo
    }
  }
});

// =========================================
// CLOUDFLARE WORKER ROUTER
// =========================================

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/providers" && request.method === "GET") {
      return json(providerManager.getStatus(env));
    }

    if (url.pathname.startsWith("/api/")) {
      if (request.method !== "POST") {
        return json({
          error: "Method not allowed."
        }, 405);
      }

      if (url.pathname !== "/api/generate-film" && url.pathname !== "/api/generate-video") {
        return json({
          error: "API route not found."
        }, 404);
      }

      try {
        const body = await request.json();

        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body)
        ) {
          return json({
            error: "Invalid request body."
          }, 400);
        }

        if (url.pathname === "/api/generate-video") {
          return await providerManager.generateVideo(body, env);
        }

        switch (body.action) {
          case "generate-outline":
            return await generateOutline(body, env);

          case "generate-scene":
            return await generateScene(body, env);

          case "improve-scene":
            return await improveScene(body, env);

          default:
            return json({
              error: "Unknown CINEMORA action."
            }, 400);
        }

      } catch (error) {
        console.error("CINEMORA backend error:", error);

        const timeout =
          error.name === "TimeoutError" ||
          error.name === "AbortError";

        return json({
          error: timeout
            ? "This AI stage took too long. Please retry."
            : error.message || "Film generation failed."
        }, timeout ? 504 : 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};