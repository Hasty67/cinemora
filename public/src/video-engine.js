
import { Client } from "https://cdn.jsdelivr.net/npm/@gradio/client/dist/index.min.js";

const SPACE_ID = "Upsampler/wan-2-2-5b-video";

let connectedClient = null;

async function connectToVideoEngine(onStatus) {
  if (connectedClient) return connectedClient;

  onStatus?.("Connecting to the video engine...");

  connectedClient = await Client.connect(SPACE_ID);

  return connectedClient;
}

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

export async function generateWanClip(prompt, format, onStatus) {
  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
    throw new Error("A detailed video prompt is required.");
  }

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
      } else if (message.stage === "generating") {
        onStatus?.("Generating your video clip...");
      } else if (message.stage === "error") {
        throw new Error(message.message || "Video generation failed.");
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
    throw new Error("The video was generated but its file URL was missing.");
  }

  onStatus?.("Your video clip is ready!");

  return {
    url: videoUrl,
    seed: videoResult[1] ?? null,
    duration: 2,
    format: format || "16:9"
  };
}
