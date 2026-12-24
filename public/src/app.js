
/* =========================================
   CINEMORA — APPLICATION ENGINE
   AI Screenplay + Video Generation
========================================= */

import { generateWanClip } from "./video-engine.js";

const API_URL = "/api/generate-film";
const STORAGE_KEY = "cinemora_projects_v1";

let currentFilm = null;
let savedProjects = loadProjects();
let generationInProgress = false;

// =========================================
// 1. DOM ELEMENTS
// =========================================

const filmForm = document.getElementById("film-form");
const generateButton = document.getElementById("generate-button");
const previewVisual = document.getElementById("preview-visual");
const previewStatus = document.getElementById("preview-status");
const resultsSection = document.getElementById("results-section");
const filmTitle = document.getElementById("film-title");
const filmLogline = document.getElementById("film-logline");
const filmDetails = document.getElementById("film-details");
const charactersList = document.getElementById("characters-list");
const scenesList = document.getElementById("scenes-list");
const sceneCount = document.getElementById("scene-count");
const saveButton = document.getElementById("save-project");

// =========================================
// 2. SECURITY
// =========================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

// =========================================
// 3. NAVIGATION
// =========================================

const navigationButtons = document.querySelectorAll(".nav-item[data-page]");

function openPage(pageName) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const target = document.getElementById(`${pageName}-page`);
  if (!target) return;

  target.classList.add("active");

  navigationButtons.forEach(button => {
    button.classList.toggle("active", button.dataset.page === pageName);
  });

  if (pageName === "projects") renderProjects();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

navigationButtons.forEach(button => {
  button.addEventListener("click", () => openPage(button.dataset.page));
});

document.addEventListener("click", event => {
  if (event.target.closest("[data-go-studio]")) {
    openPage("studio");
  }
});

// =========================================
// 4. PREVIEW AND PROGRESS
// =========================================

function setPreview(message, status = "WAITING") {
  previewStatus.textContent = status;

  previewVisual.innerHTML = `
    <div class="preview-symbol">✧</div>
    <h3>${escapeHTML(message)}</h3>
    <p>Your film and screenplay will appear here.</p>
  `;
}

function updateProgress(message, status = "GENERATING") {
  previewStatus.textContent = status;

  previewVisual.innerHTML = `
    <div class="preview-symbol">✦</div>
    <h3>${escapeHTML(message)}</h3>
    <p>CINEMORA is developing your film. This may take several minutes.</p>
  `;
}

function setLoading(loading) {
  generationInProgress = loading;
  generateButton.disabled = loading;

  generateButton.innerHTML = loading
    ? "<span>✦</span> CREATING YOUR FILM... <span>◌</span>"
    : "<span>✦</span> GENERATE MY FILM <span>→</span>";
}

// =========================================
// 5. API HELPER
// =========================================

async function apiRequest(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store"
  });

  const raw = await response.text();
  let result;

  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error(
      response.status === 504
        ? "The AI request took too long."
        : `The server returned an invalid response (${response.status}).`
    );
  }

  if (!response.ok) {
    throw new Error(result.error || `Request failed (${response.status}).`);
  }

  return result;
}

// =========================================
// 6. GENERATE SCENES IN PARALLEL BATCHES
// =========================================

async function generateScenesInBatches(outline, totalScenes, filmRequest) {
  const scenes = [];
  const batchSize = 3;

  for (let start = 0; start < totalScenes; start += batchSize) {
    const end = Math.min(start + batchSize, totalScenes);
    const batchNumber = Math.floor(start / batchSize) + 1;
    const totalBatches = Math.ceil(totalScenes / batchSize);

    updateProgress(
      totalBatches === 1
        ? `Developing all ${totalScenes} scenes together...`
        : `Developing scenes ${start + 1}–${end} of ${totalScenes}...`,
      `SCENE BATCH ${batchNumber}/${totalBatches}`
    );

    const requests = [];

    for (let sceneIndex = start; sceneIndex < end; sceneIndex++) {
      requests.push(
        apiRequest(API_URL, {
          action: "generate-scene",
          outline,
          sceneIndex,
          totalScenes,
          settings: filmRequest,
          previousScenes: scenes
        }).then(result => {
          if (!result.scene || !result.scene.title || !result.scene.description) {
            throw new Error(`The AI returned an incomplete scene ${sceneIndex + 1}.`);
          }

          return { sceneIndex, scene: result.scene };
        })
      );
    }

    const completedBatch = await Promise.all(requests);

    completedBatch
      .sort((a, b) => a.sceneIndex - b.sceneIndex)
      .forEach(item => {
        scenes[item.sceneIndex] = item.scene;
      });
  }

  return scenes;
}

// =========================================
// 7. FILM FORM
// =========================================

filmForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (generationInProgress) return;

  const formData = new FormData(filmForm);
  const visualStyle = String(formData.get("visualStyle") || "");

  const filmRequest = {
    prompt: String(formData.get("prompt") || "").trim(),
    genre: String(formData.get("genre") || ""),
    style: visualStyle,
    visualStyle,
    duration: String(formData.get("duration") || ""),
    format: String(formData.get("format") || ""),
    extraDetails: String(formData.get("extraDetails") || "").trim()
  };

  if (filmRequest.prompt.length < 10) {
    alert("Please describe your film idea in at least 10 characters.");
    return;
  }

  if (filmRequest.prompt.length > 3000) {
    alert("Your film description is too long.");
    return;
  }

  await generateFilm(filmRequest);
});

// =========================================
// 8. FILM GENERATION
// =========================================

async function generateFilm(filmRequest) {
  setLoading(true);
  resultsSection.hidden = true;
  currentFilm = null;

  try {
    updateProgress("Creating your film outline...", "AI DIRECTOR");

    const outlineResult = await apiRequest(API_URL, {
      ...filmRequest,
      action: "generate-outline"
    });

    const outline = outlineResult.outline;
    const totalScenes = outlineResult.totalScenes;

    if (
      !outline ||
      !Number.isInteger(totalScenes) ||
      totalScenes < 1 ||
      !Array.isArray(outline.scenePlan) ||
      outline.scenePlan.length !== totalScenes
    ) {
      throw new Error("The AI returned an incomplete film outline.");
    }

    const scenes = await generateScenesInBatches(
      outline,
      totalScenes,
      filmRequest
    );

    if (scenes.length !== totalScenes || scenes.some(scene => !scene)) {
      throw new Error("CINEMORA could not complete every scene. Please retry.");
    }

    currentFilm = {
      ...outline,
      scenes,
      settings: filmRequest,
      updatedAt: new Date().toISOString()
    };

    renderFilm(currentFilm);

    previewStatus.textContent = "SCREENPLAY READY";

    previewVisual.innerHTML = `
      <div class="preview-symbol">✦</div>
      <h3>${escapeHTML(currentFilm.title || "Your Film")}</h3>
      <p>Your complete screenplay is ready. Explore your scenes below.</p>
    `;

    resultsSection.hidden = false;

    resultsSection.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    console.error("CINEMORA generation error:", error);
    setPreview("We couldn't complete your film yet.", "ERROR");
    alert(error.message || "Film generation failed.");

  } finally {
    setLoading(false);
  }
}

// =========================================
// 9. RENDER COMPLETE FILM
// =========================================

function renderFilm(film) {
  filmTitle.textContent = film.title || "Untitled Film";

  filmLogline.textContent =
    film.logline || film.synopsis || "Your original film.";

  const settings = film.settings || {};

  filmDetails.innerHTML = `
    <span>${escapeHTML(settings.genre || "Film")}</span>
    <span>${escapeHTML(settings.visualStyle || settings.style || "Cinematic")}</span>
    <span>${escapeHTML(settings.duration || "")}</span>
    <span>${escapeHTML(settings.format || "")}</span>
  `;

  renderCharacters(film.characters || []);
  renderScenes(film.scenes || []);
}

// =========================================
// 10. RENDER CHARACTERS
// =========================================

function renderCharacters(characters) {
  if (!characters.length) {
    charactersList.innerHTML = "<p>No character profiles were returned.</p>";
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
// 11. RENDER SCENES + VIDEO BUTTON
// =========================================

function renderScenes(scenes) {
  sceneCount.textContent = `${scenes.length} scenes`;

  if (!scenes.length) {
    scenesList.innerHTML = "<p>No scenes were returned by the AI.</p>";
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
          ? `<p><strong>Dialogue:</strong> ${escapeHTML(
              Array.isArray(scene.dialogue)
                ? scene.dialogue.map(line =>
                    typeof line === "string"
                      ? line
                      : `${line.character || "Character"}: ${line.line || line.text || ""}`
                  ).join(" | ")
                : scene.dialogue
            )}</p>`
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
          ? `
            <div class="scene-video-prompt">
              <strong>Video prompt:</strong>
              <p>${escapeHTML(scene.videoPrompt)}</p>
            </div>
          `
          : ""
      }

      <p class="scene-meta">
        ${escapeHTML(scene.duration || "Duration not specified")}
      </p>

      ${
        scene.videoClip?.url
          ? `
            <div class="scene-video-result">
              <h5>YOUR GENERATED VIDEO</h5>

              <video controls playsinline preload="metadata">
                <source
                  src="${escapeHTML(scene.videoClip.url)}"
                  type="video/mp4"
                >
                Your browser does not support video playback.
              </video>
            </div>
          `
          : ""
      }

      <button
        class="generate-video-button"
        data-scene-index="${index}"
        type="button"
      >
        <span class="video-button-icon">▶</span>
        <span>
          ${scene.videoClip?.url
            ? "REGENERATE VIDEO"
            : "GENERATE VIDEO CLIP"}
        </span>
      </button>

      <p
        class="video-generation-status"
        id="video-status-${index}"
        aria-live="polite"
      ></p>

      <button
        class="secondary-button edit-scene-button"
        data-scene-index="${index}"
        type="button"
      >
        Improve This Scene
      </button>

    </article>
  `).join("");
}


// =========================================
// 12. SCENE ACTIONS: VIDEO + IMPROVEMENT
// =========================================

scenesList.addEventListener("click", async event => {

  // VIDEO GENERATION

  const videoButton = event.target.closest(".generate-video-button");

  if (videoButton) {
    if (!currentFilm) return;

    const sceneIndex = Number(videoButton.dataset.sceneIndex);
    const scene = currentFilm.scenes[sceneIndex];

    if (!scene) return;

    const prompt = String(scene.videoPrompt || "").trim();

    if (prompt.length < 5) {
      alert("This scene needs a detailed video prompt before generation.");
      return;
    }

    const statusElement = document.getElementById(`video-status-${sceneIndex}`);

    videoButton.disabled = true;
    videoButton.textContent = "Connecting to video engine...";

    try {
      const format = currentFilm.settings?.format || "16:9";

      const videoClip = await generateWanClip(
        prompt,
        format,
        status => {
          if (statusElement) {
            statusElement.textContent = status;
          }

          videoButton.textContent = status || "Generating...";
        }
      );

      currentFilm.scenes[sceneIndex].videoClip = videoClip;
      currentFilm.updatedAt = new Date().toISOString();

      renderScenes(currentFilm.scenes);

      if (statusElement) {
        statusElement.textContent = "Your video clip is ready!";
      }

    } catch (error) {
      console.error("CINEMORA video generation error:", error);

      if (statusElement) {
        statusElement.textContent = error.message || "Video generation failed.";
      }

      alert(error.message || "Unable to generate this video clip.");

      videoButton.disabled = false;
      videoButton.textContent = "Try Again";
    }

    return;
  }

  // IMPROVE SCENE

  const editButton = event.target.closest(".edit-scene-button");

  if (!editButton || !currentFilm) return;

  const sceneIndex = Number(editButton.dataset.sceneIndex);
  const scene = currentFilm.scenes[sceneIndex];

  if (!scene) return;

  const instruction = window.prompt(
    "How would you like to improve this scene?",
    "Make this scene more cinematic and emotionally powerful."
  );

  if (!instruction || !instruction.trim()) return;

  editButton.disabled = true;
  editButton.textContent = "Improving...";

  try {
    const result = await apiRequest(API_URL, {
      action: "improve-scene",

      film: {
        title: currentFilm.title,
        genre: currentFilm.settings?.genre,
        characters: currentFilm.characters
      },

      scene,
      sceneIndex,
      instruction: instruction.trim()
    });

    if (!result.scene) {
      throw new Error("The improved scene was not returned.");
    }

    currentFilm.scenes[sceneIndex] = result.scene;
    currentFilm.updatedAt = new Date().toISOString();

    renderScenes(currentFilm.scenes);

  } catch (error) {
    console.error(error);
    alert(error.message || "Unable to improve this scene.");

    editButton.disabled = false;
    editButton.textContent = "Improve this scene";
  }
});

// =========================================
// 13. PROJECT STORAGE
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
    console.error("Project storage error:", error);
    return false;
  }
}

saveButton.addEventListener("click", () => {
  if (!currentFilm) {
    alert("Generate a film before saving.");
    return;
  }

  const project = {
    ...currentFilm,
    id: currentFilm.id || crypto.randomUUID(),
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
    alert("Unable to save this project in your browser.");
    return;
  }

  alert("Your project has been saved on this device.");
  renderProjects();
});

// =========================================
// 14. PROJECT LIBRARY
// =========================================

function renderProjects() {
  const projectsPage = document.getElementById("projects-page");
  const emptyState = projectsPage?.querySelector(".empty-state");

  if (!emptyState) return;

  let library = document.getElementById("project-library");

  if (!savedProjects.length) {
    emptyState.style.display = "flex";

    emptyState.innerHTML = `
      <span>▤</span>
      <h2>Your library awaits.</h2>
      <p>Create your first film to get started.</p>
      <button class="secondary-button" data-go-studio>
        Create a Film
      </button>
    `;

    if (library) library.innerHTML = "";
    return;
  }

  emptyState.style.display = "none";

  if (!library) {
    library = document.createElement("div");
    library.id = "project-library";
    library.style.display = "grid";
    library.style.gridTemplateColumns = "repeat(auto-fit, minmax(220px, 1fr))";
    library.style.gap = "15px";
    emptyState.after(library);
  }

  library.innerHTML = savedProjects.map(project => `
    <article class="character-card">
      <strong>${escapeHTML(project.title || "Untitled Film")}</strong>
      <p>${escapeHTML(project.logline || "No synopsis available.")}</p>
      <p>${escapeHTML(project.settings?.genre || "Film")}</p>

      <button
        class="secondary-button open-project-button"
        data-project-id="${escapeHTML(project.id)}"
        type="button"
      >Open Project</button>

      <button
        class="secondary-button delete-project-button"
        data-project-id="${escapeHTML(project.id)}"
        type="button"
      >Delete</button>
    </article>
  `).join("");
}

// =========================================
// 15. PROJECT LIBRARY ACTIONS
// =========================================

document.getElementById("projects-page").addEventListener("click", event => {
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
    if (!window.confirm("Delete this saved project?")) return;

    savedProjects = savedProjects.filter(
      item => item.id !== deleteButton.dataset.projectId
    );

    saveProjects();
    renderProjects();
  }
});

// =========================================
// 16. ACCOUNT PLACEHOLDERS
// =========================================

document.getElementById("account-button").addEventListener("click", () => {
  alert("CINEMORA accounts are coming in the authentication stage.");
});

document.getElementById("profile-button").addEventListener("click", () => {
  alert("Your CINEMORA profile will be available after account setup.");
});

// =========================================
// 17. INITIALIZE
// =========================================

setPreview("Your next film starts here.", "WAITING");

console.log("CINEMORA application initialized successfully.");
