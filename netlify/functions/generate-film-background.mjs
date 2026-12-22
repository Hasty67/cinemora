
import { getStore } from "@netlify/blobs";

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

const OPENROUTER_MODEL =
  process.env.OPENROUTER_MODEL ||
  "nvidia/nemotron-3.5-lightning:free";

const STORE_NAME = "cinemora-film-jobs";

export default async function handler(request) {
  let jobId = null;

  try {
    const body = await request.json();
    jobId = body.jobId;
    const payload = body.payload;

    if (!jobId || !payload) {
      throw new Error("Missing job ID or film settings.");
    }

    const store = getStore(STORE_NAME);

    await store.setJSON(jobId, {
      status: "processing",
      createdAt: new Date().toISOString()
    });

    const film = await generateFilm(payload);

    await store.setJSON(jobId, {
      status: "completed",
      result: film,
      completedAt: new Date().toISOString()
    });

  } catch (error) {
    console.error("CINEMORA background error:", error);

    if (jobId) {
      try {
        const store = getStore(STORE_NAME);

        await store.setJSON(jobId, {
          status: "failed",
          error: error.message || "Film generation failed."
        });
      } catch (storageError) {
        console.error("Could not save job error:", storageError);
      }
    }
  }
}

async function callAI(systemInstruction, userPrompt, maxTokens = 1200) {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OpenRouter API key is not configured.");
  }

  console.log("Sending background request to OpenRouter...");

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "X-Title": "CINEMORA"
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.7,
        max_tokens: maxTokens
      }),
      signal: AbortSignal.timeout(60000)
    }
  );

  const responseText = await response.text();

  let data;

  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error("OpenRouter returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      data.error?.message || `OpenRouter error: ${response.status}`
    );
  }

  let content = data.choices?.[0]?.message?.content;

  if (Array.isArray(content)) {
    content = content
      .map(item => item.text || "")
      .join("");
  }

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The AI returned an empty response.");
  }

  content = content
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(content);
  } catch {
    throw new Error("The AI returned invalid JSON. Please try again.");
  }
}

function validateRequest(body) {
  const genres = [
    "Drama", "Action", "Horror", "Thriller", "Romance",
    "Science Fiction", "Fantasy", "Comedy", "Documentary",
    "Adventure", "Animation"
  ];

  const styles = [
    "Cinematic Realism", "Anime", "3D Animation",
    "Fantasy Cinematic", "Documentary", "Vintage Film",
    "Photorealistic"
  ];

  const durations = [
    "1 minute", "2 minutes", "5 minutes",
    "10 minutes", "15 minutes", "30 minutes"
  ];

  const formats = ["16:9", "9:16", "1:1", "2.39:1"];

  if (
    typeof body.prompt !== "string" ||
    body.prompt.trim().length < 10 ||
    body.prompt.length > 3000
  ) {
    throw new Error("Please enter a film idea between 10 and 3000 characters.");
  }

  if (!genres.includes(body.genre)) {
    throw new Error("Invalid genre.");
  }

  if (!styles.includes(body.style)) {
    throw new Error("Invalid visual style.");
  }

  if (!durations.includes(body.duration)) {
    throw new Error("Invalid film duration.");
  }

  if (!formats.includes(body.format)) {
    throw new Error("Invalid video format.");
  }
}

function getSceneCount(duration) {
  const counts = {
    "1 minute": 3,
    "2 minutes": 4,
    "5 minutes": 6,
    "10 minutes": 8,
    "15 minutes": 10,
    "30 minutes": 12
  };

  return counts[duration];
}

async function generateFilm(settings) {
  validateRequest(settings);

  const totalScenes = getSceneCount(settings.duration);

  const outline = await callAI(
    "You are CINEMORA, a professional film screenwriter. Return valid JSON only.",
    `Create a professional film outline from this idea:

${settings.prompt}

Genre: ${settings.genre}
Visual style: ${settings.style}
Duration: ${settings.duration}
Format: ${settings.format}
Additional details: ${settings.extraDetails || "None"}

Return JSON in this exact structure:
{
  "title": "",
  "tagline": "",
  "logline": "",
  "synopsis": "",
  "characters": [
    {
      "name": "",
      "role": "",
      "description": "",
      "appearance": ""
    }
  ],
  "scenePlan": [
    {
      "title": "",
      "description": "",
      "purpose": ""
    }
  ]
}

Create exactly ${totalScenes} scene plans.
Keep characters visually consistent and the story coherent.`,
    1800
  );

  if (
    !outline.title ||
    !outline.synopsis ||
    !Array.isArray(outline.characters) ||
    !Array.isArray(outline.scenePlan)
  ) {
    throw new Error("The AI returned an incomplete film outline.");
  }

  if (outline.scenePlan.length !== totalScenes) {
    throw new Error("The AI returned the wrong number of scenes.");
  }

  const scenes = [];

  for (let i = 0; i < totalScenes; i++) {
    const plan = outline.scenePlan[i];

    const scene = await callAI(
      "You are CINEMORA, a professional film director and screenwriter. Return valid JSON only.",
      `Create scene ${i + 1} of ${totalScenes}.

Film: ${outline.title}
Synopsis: ${outline.synopsis}
Genre: ${settings.genre}
Visual style: ${settings.style}
Format: ${settings.format}

Characters:
${JSON.stringify(outline.characters)}

Scene plan:
${JSON.stringify(plan)}

Previous scenes:
${JSON.stringify(scenes)}

Return JSON in this exact structure:
{
  "title": "",
  "description": "",
  "dialogue": [],
  "camera": "",
  "lighting": "",
  "duration": "",
  "videoPrompt": ""
}

Make this scene cinematic, detailed and consistent
with the film and all previous scenes.`,
      1200
    );

    if (!scene.title || !scene.description || !scene.videoPrompt) {
      throw new Error(`Scene ${i + 1} was incomplete.`);
    }

    scenes.push(scene);
  }

  return {
    ...outline,
    scenes,
    settings
  };
}
