
/* =========================================
   CINEMORA — SECURE AI FILM ENGINE
   OpenRouter + Netlify Functions
   Staged screenplay generation
========================================= */

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

const OPENROUTER_MODEL =
  process.env.OPENROUTER_MODEL ||
  "nvidia/nemotron-3.5-lightning:free";

const OPENROUTER_URL =
  "https://openrouter.ai/api/v1/chat/completions";

const JSON_HEADERS = {
  "Content-Type": "application/json"
};

// =========================================
// 1. RESPONSE HELPER
// =========================================

function respond(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: JSON_HEADERS
  });
}

// =========================================
// 2. VALIDATE FILM REQUEST
// =========================================

function validateFilmRequest(body) {
  if (!body || typeof body !== "object") {
    return "Invalid request.";
  }

  if (typeof body.prompt !== "string") {
    return "Please provide a film idea.";
  }

  const prompt = body.prompt.trim();

  if (prompt.length < 10 || prompt.length > 3000) {
    return "Your film idea must contain between 10 and 3000 characters.";
  }

  const allowedGenres = [
    "Drama", "Action", "Horror", "Thriller",
    "Romance", "Science Fiction", "Fantasy",
    "Comedy", "Documentary", "Adventure", "Animation"
  ];

  const allowedStyles = [
    "Cinematic Realism", "Anime", "3D Animation", "Roblox 3D Animation",
    "Fantasy Cinematic", "Documentary",
    "Vintage Film", "Photorealistic"
  ];

  const allowedDurations = [
    "1 minute", "2 minutes", "5 minutes",
    "10 minutes", "15 minutes", "30 minutes"
  ];

  const allowedFormats = [
    "16:9", "9:16", "1:1", "2.39:1"
  ];

  if (!allowedGenres.includes(body.genre)) {
    return "Invalid film genre.";
  }

  if (!allowedStyles.includes(body.visualStyle)) {
    return "Invalid visual style.";
  }

  if (!allowedDurations.includes(body.duration)) {
    return "Invalid film duration.";
  }

  if (!allowedFormats.includes(body.format)) {
    return "Invalid video format.";
  }

  if (
    typeof body.extraDetails === "string" &&
    body.extraDetails.length > 2000
  ) {
    return "Additional directions are too long.";
  }

  return null;
}

// =========================================
// 3. AI REQUEST
// =========================================

async function callAI(systemInstruction, userPrompt, maxTokens = 1200) {
  if (!OPENROUTER_API_KEY) {
    throw new Error("AI service is not configured yet.");
  }

  console.log("Sending staged request to OpenRouter...");

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",

    headers: {
      "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "X-Title": "CINEMORA AI Film Studio"
    },

    body: JSON.stringify({
      model: OPENROUTER_MODEL,

      messages: [
        {
          role: "system",
          content: systemInstruction
        },
        {
          role: "user",
          content: userPrompt
        }
      ],

      temperature: 0.7,
      max_tokens: maxTokens
    }),

    signal: AbortSignal.timeout(25000)
  });

  const rawResponse = await response.text();

  let result;

  try {
    result = JSON.parse(rawResponse);
  } catch {
    throw new Error(
      "The AI provider returned an unreadable response. Please retry."
    );
  }

  if (!response.ok) {
    const providerMessage =
      result?.error?.message || "Unknown provider error";

    console.error(
      "OpenRouter error:",
      response.status,
      providerMessage
    );

    if (response.status === 401) {
      throw new Error("OpenRouter API key is invalid. Check your Netlify environment variable.");
    }

    if (response.status === 429) {
      throw new Error("The free AI usage limit has been reached. Please try again later.");
    }

    if (response.status === 402) {
      throw new Error("The AI provider requires credits or cannot process this free request.");
    }

    throw new Error("The AI service could not complete this stage. Please retry.");
  }

  const content = result.choices?.[0]?.message?.content;

  let text = typeof content === "string"
    ? content.trim()
    : Array.isArray(content)
      ? content.map(part => part.text || "").join("").trim()
      : "";

  if (!text) {
    throw new Error("The AI returned an empty response.");
  }

  text = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      "The AI returned incomplete JSON. Please retry this stage."
    );
  }
}

// =========================================
// 4. DETERMINE SCENE COUNT
// =========================================

function getSceneCount(duration) {
  const counts = {
    "1 minute": 3,
    "2 minutes": 4,
    "5 minutes": 6,
    "10 minutes": 8,
    "15 minutes": 10,
    "30 minutes": 12
  };

  return counts[duration] || 6;
}

// =========================================
// 5. GENERATE FILM OUTLINE
// =========================================

async function generateOutline(body) {
  const validationError = validateFilmRequest(body);

  if (validationError) {
    return respond(400, { error: validationError });
  }

  const totalScenes = getSceneCount(body.duration);

  const systemInstruction = `
You are CINEMORA, an expert film director and screenwriter.

Create the foundation for an original film. When the visual style is Roblox 3D Animation, write for a Roblox-inspired world: blocky 3D avatar characters, simple geometric proportions, expressive faces, recognizable Roblox-like environments and props. Keep every character design and outfit consistent across all scenes. Do not drift into photorealism or anime.

Return valid JSON only.

Use exactly this structure:

{
  "title": "Film title",
  "tagline": "Film tagline",
  "logline": "One sentence describing the story",
  "synopsis": "A concise complete story summary including its ending",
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
      "description": "What happens in this scene",
      "purpose": "Why this scene matters",
      "duration": "Approximate duration"
    }
  ]
}

Rules:
- Create exactly ${totalScenes} scene plans.
- Establish a clear beginning, middle and ending.
- Make the story original and coherent.
- Keep character appearances consistent.
- Make every scene advance the story.
- The final scene must resolve the main conflict.
- Keep the response concise.
- Do not write the full dialogue yet.
- Do not include explanations outside JSON.
`;

  const userPrompt = `
FILM IDEA:
${body.prompt.trim()}

GENRE:
${body.genre}

VISUAL STYLE:
${body.visualStyle}

TARGET DURATION:
${body.duration}

VIDEO FORMAT:
${body.format}

ADDITIONAL DIRECTION:
${(body.extraDetails || "Use your creative judgment.").trim()}

Create the film outline and character profiles.
`;

  const outline = await callAI(
    systemInstruction,
    userPrompt,
    1500
  );

  if (
    !outline.title ||
    !Array.isArray(outline.characters) ||
    !Array.isArray(outline.scenePlan) ||
    outline.scenePlan.length !== totalScenes
  ) {
    throw new Error("The AI returned an incomplete film outline. Please retry.");
  }

  return respond(200, {
    success: true,
    outline,
    totalScenes
  });
}

// =========================================
// 6. GENERATE ONE SCENE
// =========================================

async function generateScene(body) {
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
    !outline.scenePlan[sceneIndex]
  ) {
    return respond(400, {
      error: "Invalid scene-generation request."
    });
  }

  const plan = outline.scenePlan[sceneIndex];

  const systemInstruction = `
You are CINEMORA's professional screenwriter and cinematographer.

Write exactly ONE complete screenplay scene. If the visual style is Roblox 3D Animation, make the videoPrompt explicitly describe a Roblox-inspired blocky 3D world, consistent avatar appearance and clothing, geometric environments, clear readable character actions, smooth cinematic camera movement, and stable lighting. Avoid realistic human anatomy and photorealistic rendering.

Return valid JSON only:

{
  "title": "Scene title",
  "description": "Detailed visual action and events",
  "dialogue": "Natural dialogue with speaker names",
  "camera": "Camera angles and movements",
  "lighting": "Lighting and atmosphere",
  "duration": "Approximate scene duration",
  "videoPrompt": "Detailed standalone AI video prompt"
}

Rules:
- Follow the supplied scene plan.
- Preserve character appearances and personalities.
- Maintain continuity with previous scenes.
- Give the scene a clear cinematic purpose.
- Make dialogue natural and meaningful.
- Include detailed visual action.
- Make the video prompt useful for future AI video generation.
- Respect the requested visual style and format.
- Do not write other scenes.
- Keep the response concise but useful.
- Return JSON only.
`;

  const userPrompt = `
FILM:
${outline.title}

SYNOPSIS:
${outline.synopsis}

GENRE:
${settings?.genre || "Drama"}

VISUAL STYLE:
${settings?.visualStyle || "Cinematic Realism"}

VIDEO FORMAT:
${settings?.format || "16:9"}

CHARACTERS:
${JSON.stringify(outline.characters)}

CURRENT SCENE:
${sceneIndex + 1} of ${totalScenes}

SCENE PLAN:
${JSON.stringify(plan)}

PREVIOUS SCENES:
${JSON.stringify(previousScenes || [])}

Write this scene now.
`;

  const scene = await callAI(
    systemInstruction,
    userPrompt,
    1100
  );

  if (!scene.title || !scene.description) {
    throw new Error("The AI returned an incomplete scene. Please retry.");
  }

  return respond(200, {
    success: true,
    scene,
    sceneIndex
  });
}

// =========================================
// 7. IMPROVE ONE SCENE
// =========================================

async function improveScene(body) {
  if (
    !body.scene ||
    typeof body.scene !== "object" ||
    typeof body.instruction !== "string" ||
    !body.instruction.trim()
  ) {
    return respond(400, {
      error: "A scene and improvement instruction are required."
    });
  }

  if (body.instruction.length > 1000) {
    return respond(400, {
      error: "Your improvement instruction is too long."
    });
  }

  const systemInstruction = `
You are CINEMORA's professional scene editor.

Improve only the supplied scene.

Preserve:
- The film's story
- Character identities and appearances
- Continuity
- Genre and visual style

Return valid JSON only:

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
Do not add explanations outside JSON.
`;

  const userPrompt = `
FILM:
${body.film?.title || "Untitled Film"}

GENRE:
${body.film?.genre || "Not specified"}

CHARACTERS:
${JSON.stringify(body.film?.characters || [])}

CURRENT SCENE:
${JSON.stringify(body.scene)}

IMPROVEMENT REQUEST:
${body.instruction.trim()}

Improve this scene.
`;

  const scene = await callAI(
    systemInstruction,
    userPrompt,
    1100
  );

  if (!scene.title || !scene.description) {
    throw new Error("The improved scene is incomplete.");
  }

  return respond(200, {
    success: true,
    scene
  });
}

// =========================================
// 8. MAIN NETLIFY FUNCTION
// =========================================

export default async function handler(request) {
  if (request.method !== "POST") {
    return respond(405, {
      error: "Method not allowed."
    });
  }

  try {
    const body = await request.json();

    switch (body.action) {
      case "generate-outline":
        return await generateOutline(body);

      case "generate-scene":
        return await generateScene(body);

      case "improve-scene":
        return await improveScene(body);

      default:
        return respond(400, {
          error: "Unknown CINEMORA action."
        });
    }

  } catch (error) {
    console.error("CINEMORA backend error:", error);

    if (
      error.name === "TimeoutError" ||
      error.name === "AbortError"
    ) {
      return respond(504, {
        error: "This AI stage took too long. Please retry it."
      });
    }

    return respond(500, {
      error: error.message ||
        "Something went wrong while processing your film."
    });
  }
}

