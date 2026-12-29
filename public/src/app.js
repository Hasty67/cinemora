
/* =========================================
   CINEMORA — STABLE APPLICATION ENGINE
   Cloudflare AI + Hugging Face Video
========================================= */

const API_URL = "/api/generate-film";
const STORAGE_KEY = "cinemora_projects_v1";

let currentFilm = null;
let savedProjects = loadProjects();
const activeVideoJobs = new Set();

// =========================================
// 1. DOM ELEMENTS
// =========================================

const $ = id => document.getElementById(id);

const filmForm = $("film-form");
const generateButton = $("generate-button");

const previewVisual = $("preview-visual");
const previewStatus = $("preview-status");

const resultsSection = $("results-section");
const filmTitle = $("film-title");
const filmLogline = $("film-logline");
const filmDetails = $("film-details");

const charactersList = $("characters-list");
const scenesList = $("scenes-list");
const sceneCount = $("scene-count");

const saveButton = $("save-project");
const assembleButton = $("generate-complete-film");
const renderStatus = $("film-render-status");
const assembledFilmResult = $("assembled-film-result");
const assembledFilmVideo = $("assembled-film-video");
const downloadAssembledFilm = $("download-assembled-film");
let assembledFilmUrl = null;

// =========================================
// 2. SECURITY
// =========================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// =========================================
// 3. NAVIGATION
// =========================================

const navigationButtons = document.querySelectorAll(
  ".main-nav .nav-item[data-page]"
);

function openPage(pageName) {
  const target = $(`${pageName}-page`);

  if (!target) {
    console.error("Page not found:", pageName);
    return;
  }

  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  target.classList.add("active");

  navigationButtons.forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName
    );
  });

  if (pageName === "projects") {
    renderProjects();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

navigationButtons.forEach(button => {
  button.addEventListener("click", () => {
    openPage(button.dataset.page);
  });
});

document.addEventListener("click", event => {
  if (event.target.closest("[data-go-studio]")) {
    openPage("studio");
  }
});

// =========================================
// 4. PREVIEW
// =========================================

function setPreview(message, status = "WAITING") {
  previewStatus.textContent = status;

  previewVisual.innerHTML = `
    <div class="preview-symbol">✧</div>
    <h3>${escapeHTML(message)}</h3>
    <p>Your film and screenplay will appear here.</p>
  `;
}

function setLoading(loading, message = "Creating your film...") {
  generateButton.disabled = loading;

  generateButton.innerHTML = loading
    ? `<span>✦</span> ${escapeHTML(message)} <span>◌</span>`
    : "<span>✦</span> GENERATE MY FILM <span>→</span>";
}

// =========================================
// 5. CLOUDFLARE API
// =========================================

async function apiRequest(payload, endpoint = API_URL) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    cache: "no-store"
  });

  const raw = await response.text();

  let result;

  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error(
      `Server returned an invalid response (${response.status}).`
    );
  }

  if (!response.ok) {
    throw new Error(
      result.error || `Request failed (${response.status}).`
    );
  }

  return result;
}

// =========================================
// 6. FORM SUBMISSION
// =========================================

filmForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (generateButton.disabled) return;

  const data = new FormData(filmForm);

  const settings = {
    prompt: String(data.get("prompt") || "").trim(),
    genre: String(data.get("genre") || ""),
    visualStyle: String(data.get("visualStyle") || ""),
    duration: String(data.get("duration") || ""),
    format: String(data.get("format") || ""),
    extraDetails: String(data.get("extraDetails") || "").trim()
  };

  if (settings.prompt.length < 10) {
    alert("Please describe your film in at least 10 characters.");
    return;
  }

  await generateFilm(settings);
});

// =========================================
// 7. COMPLETE FILM GENERATION
// =========================================

async function generateFilm(settings) {
  setLoading(true, "DEVELOPING YOUR STORY...");
  resultsSection.hidden = true;
  currentFilm = null;

  try {
    setPreview("Your story is being developed.", "AI DIRECTOR");

    // STAGE 1: Generate outline

    const outlineResult = await apiRequest({
      action: "generate-outline",
      ...settings
    });

    if (!outlineResult.outline) {
      throw new Error("The AI did not return a film outline.");
    }

    const outline = outlineResult.outline;
    const totalScenes = outlineResult.totalScenes;

    if (!Number.isInteger(totalScenes) || totalScenes < 1) {
      throw new Error("The AI returned an invalid scene count.");
    }

    currentFilm = {
      id: crypto.randomUUID(),
      title: outline.title || "Untitled Film",
      tagline: outline.tagline || "",
      logline: outline.logline || "",
      synopsis: outline.synopsis || "",
      characters: outline.characters || [],
      scenes: [],
      settings,
      updatedAt: new Date().toISOString()
    };

    renderFilm(currentFilm);
    resultsSection.hidden = false;

    // STAGE 2: Generate scenes one by one

    for (let index = 0; index < totalScenes; index++) {
      setLoading(
        true,
        `CREATING SCENE ${index + 1}/${totalScenes}...`
      );

      previewStatus.textContent =
        `SCENE ${index + 1} OF ${totalScenes}`;

      setPreview(
        `Writing scene ${index + 1} of ${totalScenes}...`,
        "SCREENPLAY"
      );

      const sceneResult = await apiRequest({
        action: "generate-scene",
        outline,
        sceneIndex: index,
        totalScenes,
        settings,
        previousScenes: currentFilm.scenes
      });

      if (!sceneResult.scene) {
        throw new Error(`Scene ${index + 1} was not returned.`);
      }

      currentFilm.scenes.push(sceneResult.scene);

      currentFilm.updatedAt = new Date().toISOString();

      renderFilm(currentFilm);

      resultsSection.hidden = false;
    }

    // STAGE 3: Complete

    previewStatus.textContent = "SCREENPLAY READY";

    previewVisual.innerHTML = `
      <div class="preview-symbol">✦</div>
      <h3>${escapeHTML(currentFilm.title)}</h3>
      <p>Your screenplay is complete. You can now improve scenes or generate video clips.</p>
    `;

    resultsSection.hidden = false;

    resultsSection.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    console.error("CINEMORA film generation error:", error);

    setPreview("Your film could not be completed.", "ERROR");

    alert(error.message || "Film generation failed.");

  } finally {
    setLoading(false);
  }
}

// =========================================
// 8. RENDER FILM
// =========================================

function renderFilm(film) {
  filmTitle.textContent = film.title || "Untitled Film";

  filmLogline.textContent =
    film.logline || film.synopsis || "";

  const settings = film.settings || {};

  filmDetails.innerHTML = `
    <span>${escapeHTML(settings.genre || "Film")}</span>
    <span>${escapeHTML(settings.visualStyle || "Cinematic")}</span>
    <span>${escapeHTML(settings.duration || "")}</span>
    <span>${escapeHTML(settings.format || "")}</span>
  `;

  renderCharacters(film.characters || []);
  renderScenes(film.scenes || []);
}

// =========================================
// 9. CHARACTERS
// =========================================

function renderCharacters(characters) {
  if (!characters.length) {
    charactersList.innerHTML =
      "<p>No character profiles were returned.</p>";
    return;
  }

  charactersList.innerHTML = characters.map((character, index) => `
    <article class="character-card">
      <strong>${escapeHTML(character.name || `Character ${index + 1}`)}</strong>
      <p>${escapeHTML(character.description || "")}</p>

      ${
        character.appearance
          ? `<p><strong>Appearance:</strong> ${escapeHTML(character.appearance)}</p>`
          : ""
      }
    </article>
  `).join("");
}

// =========================================
// 10. SCENES
// =========================================

function renderScenes(scenes) {
  sceneCount.textContent = `${scenes.length} scenes`;

  if (!scenes.length) {
    scenesList.innerHTML = "<p>Your scenes are being created...</p>";
    return;
  }

  scenesList.innerHTML = scenes.map((scene, index) => `
    <article class="scene-card" data-scene-index="${index}">

      <h4>
        Scene ${index + 1}: ${escapeHTML(scene.title || "Untitled Scene")}
      </h4>

      <p>${escapeHTML(scene.description || "")}</p>

      ${
        scene.dialogue
          ? `<p><strong>Dialogue:</strong> ${escapeHTML(scene.dialogue)}</p>`
          : ""
      }

      ${
        scene.camera
          ? `<p><strong>Camera:</strong> ${escapeHTML(scene.camera)}</p>`
          : ""
      }

      ${
        scene.lighting
          ? `<p><strong>Lighting:</strong> ${escapeHTML(scene.lighting)}</p>`
          : ""
      }

      ${
        scene.videoPrompt
          ? `<p><strong>Video prompt:</strong> ${escapeHTML(scene.videoPrompt)}</p>`
          : ""
      }

      <p class="scene-meta">
        ${escapeHTML(scene.duration || "Duration not specified")}
      </p>

      <button
        class="secondary-button edit-scene-button"
        data-scene-index="${index}"
        type="button"
      >
        Improve this scene
      </button>

      <button
        class="secondary-button generate-video-button"
        data-scene-index="${index}"
        type="button"
      >
        ${scene.videoClip?.url ? "Regenerate Video Clip" : "Generate Video Clip"}
      </button>

      <p class="video-generation-status" aria-live="polite"></p>

      ${
        scene.videoClip?.url
          ? `
            <div class="scene-video-result">
              <h5>Generated Scene</h5>
              <video controls playsinline preload="metadata"
                style="width:100%;max-width:600px;border-radius:12px;">
                <source src="${escapeHTML(scene.videoClip.url)}" type="video/mp4">
              </video>
              <p>Video clip generated successfully.</p>
            </div>
          `
          : ""
      }

    </article>
  `).join("");
}

// =========================================
// 11. SAVE STORAGE
// =========================================

function loadProjects() {
  try {
    const projects = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "[]"
    );

    return Array.isArray(projects) ? projects : [];
  } catch {
    return [];
  }
}

function saveProjects() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(savedProjects)
    );

    return true;
  } catch (error) {
    console.error("Storage error:", error);
    return false;
  }
}

function updateSavedProject() {
  if (!currentFilm?.id) return;

  const index = savedProjects.findIndex(
    project => project.id === currentFilm.id
  );

  if (index !== -1) {
    savedProjects[index] = currentFilm;
    saveProjects();
  }
}

// =========================================
// 12. SAVE PROJECT BUTTON
// =========================================

saveButton.addEventListener("click", () => {
  if (!currentFilm) {
    alert("Generate a film before saving.");
    return;
  }

  const project = {
    ...currentFilm,
    updatedAt: new Date().toISOString()
  };

  currentFilm = project;

  const index = savedProjects.findIndex(
    item => item.id === project.id
  );

  if (index >= 0) {
    savedProjects[index] = project;
  } else {
    savedProjects.unshift(project);
  }

  if (!saveProjects()) {
    alert("Unable to save your project on this device.");
    return;
  }

  alert("Your project has been saved!");
  renderProjects();
});

// =========================================
// 13. IMPROVE SCENE
// =========================================

scenesList.addEventListener("click", async event => {
  const button = event.target.closest(".edit-scene-button");

  if (!button || !currentFilm) return;

  const index = Number(button.dataset.sceneIndex);
  const scene = currentFilm.scenes[index];

  if (!scene) return;

  const instruction = window.prompt(
    "How would you like to improve this scene?",
    "Make this scene more cinematic and emotionally powerful."
  );

  if (!instruction?.trim()) return;

  button.disabled = true;
  button.textContent = "Improving...";

  try {
    const result = await apiRequest({
      action: "improve-scene",
      film: {
        title: currentFilm.title,
        genre: currentFilm.settings?.genre,
        characters: currentFilm.characters
      },
      scene,
      sceneIndex: index,
      instruction: instruction.trim()
    });

    if (!result.scene) {
      throw new Error("The improved scene was not returned.");
    }

    currentFilm.scenes[index] = {
      ...result.scene,
      videoClip: null
    };

    currentFilm.updatedAt = new Date().toISOString();

    updateSavedProject();
    renderScenes(currentFilm.scenes);

  } catch (error) {
    console.error("Scene improvement error:", error);
    alert(error.message || "Unable to improve this scene.");

    button.disabled = false;
    button.textContent = "Improve this scene";
  }
});

// =========================================
// 14. GENERATE VIDEO
// =========================================

scenesList.addEventListener("click", async event => {
  const button = event.target.closest(".generate-video-button");

  if (!button || !currentFilm) return;

  const index = Number(button.dataset.sceneIndex);
  const scene = currentFilm.scenes[index];

  if (!scene || activeVideoJobs.has(index)) return;

  const card = button.closest(".scene-card");
  const status = card.querySelector(".video-generation-status");

  const prompt =
    scene.videoPrompt ||
    scene.description ||
    scene.action;

  if (!prompt) {
    alert("This scene has no video prompt.");
    return;
  }

  activeVideoJobs.add(index);
  button.disabled = true;
  button.textContent = "Generating...";

  try {
    status.textContent = "Connecting to the secure video engine...";

    const format = currentFilm.settings?.format || "16:9";

    const queued = await apiRequest({
      action: "start",
      prompt,
      format
    }, "/api/generate-video");

    if (!queued.eventId) {
      throw new Error("The video engine did not create a queue job.");
    }

    status.textContent = "Video queued. Waiting for the Hugging Face GPU...";

    const generated = await apiRequest({
      action: "poll",
      eventId: queued.eventId,
      format
    }, "/api/generate-video");

    const clip = generated.clip;

    if (!clip?.url) {
      throw new Error("No playable video was returned.");
    }

    currentFilm.scenes[index].videoClip = clip;
    currentFilm.updatedAt = new Date().toISOString();

    updateSavedProject();
    renderScenes(currentFilm.scenes);

  } catch (error) {
    console.error("Video generation error:", error);

    status.textContent =
      error.message || "Video generation failed.";

    button.disabled = false;
    button.textContent = "Try Again";

  } finally {
    activeVideoJobs.delete(index);
  }
});

// =========================================
// 15. MULTI-SHOT FILM GENERATION + ASSEMBLY
// =========================================

async function generateSceneVideoClip(scene, format) {
  const prompt = scene.videoPrompt || scene.description || scene.action;
  if (!prompt) throw new Error("A scene is missing its video prompt.");

  const queued = await apiRequest({
    action: "start",
    prompt,
    format
  }, "/api/generate-video");

  if (!queued.eventId) {
    throw new Error("The video engine did not create a queue job.");
  }

  const generated = await apiRequest({
    action: "poll",
    eventId: queued.eventId,
    format
  }, "/api/generate-video");

  if (!generated.clip?.url) {
    throw new Error("The video engine did not return a playable clip.");
  }

  return generated.clip;
}

function getFilmCanvasSize(format) {
  if (format === "9:16") return { width: 720, height: 1280 };
  if (format === "1:1") return { width: 720, height: 720 };
  if (format === "2.39:1") return { width: 1280, height: 536 };
  return { width: 1280, height: 720 };
}

async function assembleFilmFromClips(clips, format) {
  if (!clips.length) throw new Error("Generate at least one video scene first.");
  if (!("MediaRecorder" in window) || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error("This browser does not support in-browser film assembly. Try the latest Chrome or Edge.");
  }

  const size = getFilmCanvasSize(format);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);

  const stream = canvas.captureStream(24);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm;codecs=vp8";
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks = [];

  recorder.ondataavailable = event => {
    if (event.data && event.data.size) chunks.push(event.data);
  };

  const stopped = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
    recorder.onerror = () => reject(new Error("The browser video recorder failed."));
  });

  function drawVideoFrame(video) {
    const sourceWidth = video.videoWidth || canvas.width;
    const sourceHeight = video.videoHeight || canvas.height;
    const scale = Math.min(canvas.width / sourceWidth, canvas.height / sourceHeight);
    const width = sourceWidth * scale;
    const height = sourceHeight * scale;
    const x = (canvas.width - width) / 2;
    const y = (canvas.height - height) / 2;
    context.fillStyle = "#000";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(video, x, y, width, height);
  }

  recorder.start(500);

  try {
    for (let index = 0; index < clips.length; index++) {
      renderStatus.textContent = `Assembling shot ${index + 1} of ${clips.length}...`;

      const video = document.createElement("video");
      video.crossOrigin = "anonymous";
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.src = clips[index].url;

      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error("A generated clip could not be loaded for assembly. The video host may block browser access."));
        video.load();
      });

      drawVideoFrame(video);
      await video.play();

      await new Promise((resolve, reject) => {
        let frameId;
        const paint = () => {
          try {
            drawVideoFrame(video);
          } catch (error) {
            cancelAnimationFrame(frameId);
            reject(new Error("The video host blocked frame access, so this clip cannot be assembled in the browser."));
            return;
          }
          if (video.ended) {
            cancelAnimationFrame(frameId);
            resolve();
          } else {
            frameId = requestAnimationFrame(paint);
          }
        };
        frameId = requestAnimationFrame(paint);
        video.onerror = () => reject(new Error("A clip stopped playing during assembly."));
      });

      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  } catch (error) {
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach(track => track.stop());
    throw error;
  }

  recorder.stop();
  const blob = await stopped;
  stream.getTracks().forEach(track => track.stop());
  if (!blob.size) throw new Error("The assembled film was empty. Please retry.");
  return blob;
}

assembleButton.addEventListener("click", async () => {
  if (!currentFilm?.scenes?.length) {
    alert("Create a screenplay before generating the complete film.");
    return;
  }

  assembleButton.disabled = true;
  assembledFilmResult.hidden = true;

  try {
    const format = currentFilm.settings?.format || "16:9";
    const scenes = currentFilm.scenes;

    for (let index = 0; index < scenes.length; index++) {
      if (scenes[index].videoClip?.url) continue;

      renderStatus.textContent = `Generating shot ${index + 1} of ${scenes.length}. The free video GPU may take a while...`;
      const clip = await generateSceneVideoClip(scenes[index], format);
      scenes[index].videoClip = clip;
      currentFilm.updatedAt = new Date().toISOString();
      updateSavedProject();
      renderScenes(currentFilm.scenes);
    }

    renderStatus.textContent = "All shots generated. Preparing the film timeline...";
    const clips = scenes.map(scene => scene.videoClip).filter(clip => clip?.url);
    const blob = await assembleFilmFromClips(clips, format);

    if (assembledFilmUrl) URL.revokeObjectURL(assembledFilmUrl);
    assembledFilmUrl = URL.createObjectURL(blob);
    assembledFilmVideo.src = assembledFilmUrl;
    downloadAssembledFilm.href = assembledFilmUrl;
    assembledFilmResult.hidden = false;

    const totalSeconds = clips.reduce((sum, clip) => sum + (Number(clip.duration) || 2), 0);
    renderStatus.textContent = `Film assembled: ${clips.length} shots, approximately ${totalSeconds} seconds. Download your WebM film below.`;
    assembledFilmResult.scrollIntoView({ behavior: "smooth", block: "center" });
    updateSavedProject();
  } catch (error) {
    console.error("CINEMORA assembly error:", error);
    renderStatus.textContent = error.message || "Film assembly failed.";
    alert(error.message || "Film assembly failed.");
  } finally {
    assembleButton.disabled = false;
    assembleButton.textContent = "✦ GENERATE & ASSEMBLE FILM";
  }
});

// =========================================
// 16. PROJECT LIBRARY
// =========================================

function renderProjects() {
  const page = $("projects-page");
  if (!page) return;

  const emptyState = page.querySelector(".empty-state");
  let library = $("project-library");

  if (!savedProjects.length) {
    if (library) library.remove();

    if (emptyState) {
      emptyState.style.display = "flex";
    }

    return;
  }

  if (emptyState) {
    emptyState.style.display = "none";
  }

  if (!library) {
    library = document.createElement("div");
    library.id = "project-library";
    library.style.display = "grid";
    library.style.gridTemplateColumns =
      "repeat(auto-fit, minmax(220px, 1fr))";
    library.style.gap = "15px";

    page.appendChild(library);
  }

  library.innerHTML = savedProjects.map(project => `
    <article class="character-card">

      <strong>${escapeHTML(project.title || "Untitled Film")}</strong>

      <p>${escapeHTML(project.logline || "No synopsis available.")}</p>

      <p>${escapeHTML(project.settings?.genre || "Film")}</p>

      <p>
        ${project.scenes?.filter(scene => scene.videoClip?.url).length || 0}
        video clips generated
      </p>

      <button class="secondary-button open-project-button"
        data-project-id="${escapeHTML(project.id)}" type="button">
        Open Project
      </button>

      <button class="secondary-button delete-project-button"
        data-project-id="${escapeHTML(project.id)}" type="button">
        Delete
      </button>

    </article>
  `).join("");
}

// =========================================
// 16. PROJECT ACTIONS
// =========================================

$("projects-page").addEventListener("click", event => {
  const openButton = event.target.closest(".open-project-button");
  const deleteButton = event.target.closest(".delete-project-button");

  if (openButton) {
    const project = savedProjects.find(
      item => item.id === openButton.dataset.projectId
    );

    if (!project) return;

    currentFilm = project;
    renderFilm(currentFilm);

    resultsSection.hidden = false;
    openPage("studio");

    return;
  }

  if (deleteButton) {
    if (!confirm("Delete this saved project?")) return;

    savedProjects = savedProjects.filter(
      item => item.id !== deleteButton.dataset.projectId
    );

    saveProjects();
    renderProjects();
  }
});

// =========================================
// 17. ACCOUNT
// =========================================

$("account-button").addEventListener("click", () => {
  alert("CINEMORA accounts are coming in the authentication stage.");
});

$("profile-button").addEventListener("click", () => {
  alert("Your CINEMORA profile will be available after account setup.");
});

// =========================================