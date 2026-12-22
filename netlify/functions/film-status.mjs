
import { getStore } from "@netlify/blobs";

export default async function handler(request) {
  try {
    if (request.method !== "GET") {
      return new Response(
        JSON.stringify({ error: "Method not allowed." }),
        {
          status: 405,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    const url = new URL(request.url);
    const jobId = url.searchParams.get("jobId");

    if (!jobId || !/^[a-zA-Z0-9-]{10,100}$/.test(jobId)) {
      return Response.json(
        { error: "A valid job ID is required." },
        { status: 400 }
      );
    }

    const store = getStore("cinemora-film-jobs");
    const job = await store.get(jobId, { type: "json" });

    if (!job) {
      return Response.json(
        { status: "not_found" },
        { status: 404 }
      );
    }

    return Response.json(job, {
      headers: {
        "Cache-Control": "no-store"
      }
    });

  } catch (error) {
    console.error("Film status error:", error);

    return Response.json(
      { error: "Could not check film status." },
      { status: 500 }
    );
  }
}
