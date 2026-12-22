
/* =========================================
   CINEMORA — SECURE AI FILM ENGINE
   OpenRouter + Netlify Functions
========================================= */

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
console.log("OpenRouter key loaded:", Boolean(OPENROUTER_API_KEY));
const OPENROUTER_MODEL =
 process.env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-lightning:free";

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
// 2. VALIDATE INPUT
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
    "Cinematic Realism", "Anime", "3D Animation",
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
// 3. CALL OPENROUTER
// =========================================

async function callAI(systemInstruction, userPrompt) {
  if (!OPENROUTER_API_KEY) {
    throw new Error("AI service is not configured yet.");
  }
console.log("Sending request to OpenRouter...");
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

      temperature: 0.8,
      max_tokens: 8192,

      response_format: {
        type: "json_object"
      }
    }),

    signal: AbortSignal.timeout(20000)
  });

  const result = await response.json();

  if (!response.ok) {
    console.error(
      "OpenRouter provider error:",
      response.status,
      result?.error?.message || "Unknown provider error"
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

    throw new Error(
      "The AI service could not complete your request. Please try again."
    );
  }

  const content = result.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("The AI returned an empty response.");
  }

  let text = typeof content === "string"
    ? content.trim()
    : Array.isArray(content)
      ? content.map(part => part.text || "").join("").trim()
      : "";

  text = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  if (!text) {
    throw new Error("The AI returned an empty response.");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error("The AI returned an invalid screenplay format. Please retry.");
  }
}

// =========================================
// 4. COMPLETE FILM GENERATION
// =========================================

async function generateFilm(body) {
  const validationError = validateFilmRequest(body);

  if (validationError) {
    return respond(400, { error: validationError });
  }

  const systemInstruction = `
You are CINEMORA, an expert AI film director,
screenwriter, cinematographer and visual storyteller.

Transform the user's idea into a complete,
original and professionally structured screenplay.

IMPORTANT RULES:

1. Develop the entire film automatically.
2. Do not ask the user to approve every scene.
3. Create a coherent beginning, middle and ending.
4. Maintain consistent character identities and appearances.
5. Make dialogue natural and meaningful.
6. Give every scene a clear cinematic purpose.
7. Write visual prompts for future AI video generation.
8. Respect the requested genre and visual style.
9. Match the approximate requested film duration.
10. Make the output understandable to beginner filmmakers.
11. Return valid JSON only.
12. Do not include explanations outside the JSON.

RETURN THIS JSON STRUCTURE:

{
  "title": "Original film title",
  "tagline": "Memorable film tagline",
  "logline": "One sentence describing the story",
  "synopsis": "Complete story summary",
  "characters": [
    {
      "name": "Character name",
      "description": "Personality and role",
      "appearance": "Detailed consistent physical appearance"
    }
  ],
  "scenes": [
    {
      "title": "Scene title",
      "description": "Detailed visual action and events",
      "dialogue": "Character dialogue with speaker names",
      "camera": "Camera angles and movements",
      "lighting": "Lighting and atmosphere",
      "duration": "Approximate scene duration",
      "videoPrompt": "Detailed standalone AI video generation prompt"
    }
  ]
}

Each videoPrompt must describe:
- Main subject and action
- Environment and background
- Character appearance
- Camera movement
- Lighting
- Visual style
- Composition
- Mood
- Continuity with the film

Make the scenes flow naturally into each other.
The ending must resolve the main story.
`;

  const userPrompt = `
CREATE A COMPLETE ORIGINAL FILM.

STORY IDEA:
${body.prompt.trim()}

GENRE:
${body.genre}

VISUAL STYLE:
${body.visualStyle}

TARGET DURATION:
${body.duration}

VIDEO FORMAT:
${body.format}

ADDITIONAL CREATIVE DIRECTION:
${(body.extraDetails || "Use your creative judgment.").trim()}

Create the complete screenplay package now.
`;

  const film = await callAI(systemInstruction, userPrompt);

  if (
    !film.title ||
    !Array.isArray(film.characters) ||
    !Array.isArray(film.scenes) ||
    film.scenes.length === 0
  ) {
    throw new Error("The AI did not return a complete film.");
  }

  return respond(200, {
    success: true,
    film
  });
}

// =========================================
// 5. IMPROVE ONE SCENE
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

Improve only the scene supplied by the user.

Preserve:
- The film's core story
- Character identities and appearances
- Continuity with surrounding events
- Original genre and visual style

Improve the scene according to the user's instruction.

Return valid JSON only, using this structure:

{
  "title": "Scene title",
  "description": "Improved scene action",
  "dialogue": "Improved dialogue",
  "camera": "Camera directions",
  "lighting": "Lighting directions",
  "duration": "Approximate duration",
  "videoPrompt": "Detailed standalone video generation prompt"
}

Do not return a complete screenplay.
Do not add explanations outside the JSON.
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

USER'S IMPROVEMENT REQUEST:
${body.instruction.trim()}

Improve this scene while preserving continuity.
`;

  const scene = await callAI(systemInstruction, userPrompt);

  if (!scene.title || !scene.description) {
    throw new Error("The improved scene is incomplete.");
  }

  return respond(200, {
    success: true,
    scene
  });
}

// =========================================
// 6. MAIN NETLIFY FUNCTION
// =========================================

export default async function handler(request) {
  if (request.method !== "POST") {
    return respond(405, {
      error: "Method not allowed."
    });
  }

  try {
    const body = await request.json();

    if (body.action === "generate-film") {
      return await generateFilm(body);
    }

    if (body.action === "improve-scene") {
      return await improveScene(body);
    }

    return respond(400, {
      error: "Unknown CINEMORA action."
    });

  } catch (error) {
    console.error("CINEMORA backend error:", error);

    return respond(500, {
      error: error.message === "AI service is not configured yet."
        ? error.message
        : error.message === "The AI returned an empty response."
          ? error.message
          : error.message === "The AI returned an invalid screenplay format. Please retry."
            ? error.message
            : error.message === "OpenRouter API key is invalid. Check your Netlify environment variable."
              ? error.message
              : error.message === "The free AI usage limit has been reached. Please try again later."
                ? error.message
                : error.message === "The AI provider requires credits or cannot process this free request."
                  ? error.message
                  : "Something went wrong while processing your film. Please try again."
    });
  }
}
