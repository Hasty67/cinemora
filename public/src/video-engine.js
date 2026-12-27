import { Client } from "https://esm.sh/@gradio/client";

const SPACE_ID = "Upsampler/wan-2-2-5b-video";

let connectedClient = null;
let connectionPromise = null;

// =========================================
// 1. CONNECT TO VIDEO ENGINE
// =========================================

async function connectToVideoEngine(onStatus) {
  if (connectedClient) return connectedClient;

  if (connectionPromise) return connectionPromise;

  onStatus?.("Connecting to CINEMORA video engine...");

  connectionPromise = (async () => {
    try {
      const client = await Client.connect(SPACE_ID);
      connectedClient = client;
      onStatus?.("Video engine connected!");
      return client;
    } catch (error) {
      connectionPromise = null;
      throw new Error(
        `Could not connect to video engine: ${error.message}`
      );
    }
  })();

  return connectionPromise;
}

// =========================================
// 2. VIDEO DIMENSIONS
// =========================================

function getDimensions(format) {
  switch (format) {
    case "9:16":
      return { height: 768, width: 448 };

    case "1:1":
      return { height: 512, width: 512 };

    case "2.39:1":
      return { height: 384, width: 896 };

    case "16:9":
    default:
      return { height: 448, width: 768 };
  }
}

// =========================================
// 3. GENERATE VIDEO CLIP
// =========================================

export async function generateWanClip(prompt, format = "16:9", onStatus) {
  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
    throw new Error("Please provide a detailed video prompt.");
  }

  try {
    const client = await connectToVideoEngine(onStatus);
    const dimensions = getDimensions(format);

    onStatus?.("Joining the video generation queue...");

    const job = client.submit("/generate_video", [
      null,
      prompt.trim(),
      dimensions.height,
      dimensions.width,
      "blurry, distorted, low quality, flickering, malformed anatomy",
      2,
      0,
      4,
      44,
      true
    ]);

    let videoResult = null;

    for await (const message of job) {
      if (message.type === "status") {
        const position = Number.isInteger(message.position)
          ? message.position + 1
          : null;

        if (message.stage === "pending") {
          onStatus?.(
            position
              ? `Waiting in queue — position ${position}...`
              : "Waiting for GPU availability..."
          );
        }

        if (message.stage === "generating") {
          onStatus?.("Generating your cinematic video...");
        }

        if (message.stage === "error") {
          throw new Error(
            message.message || "The video engine encountered an error."
          );
        }
      }

      if (message.type === "data") {
        videoResult = message.data;
      }
    }

    if (!Array.isArray(videoResult) || !videoResult[0]) {
      throw new Error("The video engine returned no video file.");
    }

    const videoFile = videoResult[0];

    const videoUrl =
      typeof videoFile === "string"
        ? videoFile
        : videoFile.url || null;

    if (!videoUrl) {
      throw new Error("Video generated, but its file URL is missing.");
    }

    onStatus?.("Your video clip is ready!");

    return {
      url: videoUrl,
      seed: videoResult[1] ?? null,
      duration: 2,
      format
    };

  } catch (error) {
    console.error("CINEMORA video generation error:", error);

    throw new Error(
      error.message || "Something went wrong while generating your video."
    );
  }
}
