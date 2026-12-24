
/* =========================================
   CINEMORA — APPLICATION ENGINE
   AI FILM GENERATION + VIDEO PRODUCTION
========================================= */

const API_URL = "/.netlify/functions/generate-film";
const STORAGE_KEY = "cinemora_projects_v1";

let currentFilm = null;
let savedProjects = loadProjects();

const activeVideoJobs = new Set();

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
// 2. SECURITY HELPER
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

const navigationButtons = document.querySelectorAll(
  ".main-nav .nav-item[data-page]"
);

function openPage(pageName) {
  const targetPage = document.getElementById(`${pageName}-page`);

  if (!targetPage) {
    console.error("CINEMORA page not found:", pageName);
    return;
  }

  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  targetPage.classList.add("active");

  navigationButtons.forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName
    );
  });

  if (pageName === "projects") {
    renderProjects();
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

navigationButtons.forEach(button => {
  button.addEventListener("click", event => {
    event.preventDefault();
    openPage(button.dataset.page);
  });
});

// Buttons that return to the studio
document.addEventListener("click", event => {
  const studioButton = event.target.closest("[data-go-studio]");

  if (studioButton) {
    openPage("studio");
  }
});

// =========================================
// 4. PREVIEW HELPERS
// =========================================

function setPreview(message, status = "WAITING") {
  previewStatus.textContent = status;

  previewVisual.innerHTML = `
    <div class="preview-symbol">✧</div>
    <h3>${escapeHTML(message)}</h3>
    <p>Your film and screenplay will appear here.</p>
  `;
}

function setLoading(loading) {
  generateButton.disabled = loading;

  generateButton.innerHTML = loading
    ? "<span>✦</span> CREATING YOUR FILM... <span>◌</span>"
    : "<span>✦</span> GENERATE MY FILM <span>→</span>";

  if (loading) {
    setPreview("Your story is being developed.", "GENERATING");
  }
}

// =========================================
// 5. API HELPER
// =========================================

async function apiRequest(payload) {
  const response = await fetch(API_URL, {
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
      `The server returned an invalid response (${response.status}).`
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
// 6. FILM FORM
// =========================================

filmForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (generateButton.disabled) return;

  const formData = new FormData(filmForm);

  const filmRequest = {
    prompt: String(formData.get("prompt") || "").trim(),
    genre: String(formData.get("genre") || ""),
    visualStyle: String(formData.get("visualStyle") || ""),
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
// 7. AI FILM GENERATION
// =========================================

async function generateFilm(filmRequest) {
  setLoading(true);
  resultsSection.hidden = true;
  currentFilm = null;

  try {
    setPreview("Creating your film...", "AI DIRECTOR");

    const result = await apiRequest({
      action: "generate-film",
      ...filmRequest
    });

    if (!result.film) {
      throw new Error("The AI returned an incomplete film.");
    }

    currentFilm = {
      ...result.film,
      id: result.film.id || crypto.randomUUID(),
      settings: filmRequest,
      updatedAt: new Date().toISOString()
    };

    renderFilm(currentFilm);

    previewStatus.textContent = "SCREENPLAY READY";

    previewVisual.innerHTML = `
      <div class="preview-symbol">✦</div>
      <h3>${escapeHTML(currentFilm.title || "Your film")}</h3>
      <p>Your screenplay is ready. Generate video clips from your scenes below.</p>
    `;

    resultsSection.hidden = false;

    resultsSection.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    console.error("CINEMORA generation error:", error);

    setPreview("We couldn't generate your film yet.", "ERROR");

    alert(error.message || "Something went wrong. Please try again.");

  } finally {
    setLoading(false);
  }
}

// =========================================
// 8. RENDER COMPLETE FILM
// =========================================

function renderFilm(film) {
  filmTitle.textContent = film.title || "Untitled Film";

  filmLogline.textContent =
    film.logline ||
    film.synopsis ||
    "Your original film.";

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
// 9. RENDER CHARACTERS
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

      <p>
        ${escapeHTML(character.description || character.profile || "")}
      </p>

      ${
        character.appearance
          ? `<p><strong>Appearance:</strong> ${escapeHTML(character.appearance)}</p>`
          : ""
      }
    </article>
  `).join("");
}

// =========================================
// 10. RENDER SCENES
// =========================================

function renderScenes(scenes) {
  sceneCount.textContent = `${scenes.length} scenes`;

  if (!scenes.length) {
    scenesList.innerHTML =
      "<p>No scenes were returned by the AI.</p>";
    return;
  }

  scenesList.innerHTML = scenes.map((scene, index) => `
    <article class="scene-card" data-scene-index="${index}">

      <h4>
        Scene ${index + 1}: ${escapeHTML(scene.title || "Untitled Scene")}
      </h4>

      <p>
        ${escapeHTML(scene.description || scene.action || "")}
      </p>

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

              <video
                controls
                playsinline
                preload="metadata"
                style="width:100%;max-width:600px;border-radius:12px;"
              >
                <source
                  src="${escapeHTML(scene.videoClip.url)}"
                  type="video/mp4"
                >
                Your browser does not support video playback.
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
// 11. SAVE PROJECT UPDATES
// =========================================

function updateSavedProject() {
  if (!currentFilm?.id) return;

  const index = savedProjects.findIndex(
    project => project.id === currentFilm.id
  );

  if (index === -1) return;

  savedProjects[index] = currentFilm;
  saveProjects();
}

// =========================================
// 12. IMPROVE INDIVIDUAL SCENES
// =========================================

scenesList.addEventListener("click", async event => {
  const button = event.target.closest(".edit-scene-button");

  if (!button || !currentFilm) return;

  const sceneIndex = Number(button.dataset.sceneIndex);
  const scene = currentFilm.scenes[sceneIndex];

  if (!scene) return;

  const instruction = window.prompt(
    "How would you like to improve this scene?",
    "Make this scene more cinematic and emotionally powerful."
  );

  if (!instruction || !instruction.trim()) return;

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
      sceneIndex,
      instruction: instruction.trim()
    });

    if (!result.scene) {
      throw new Error("The improved scene was not returned.");
    }

    currentFilm.scenes[sceneIndex] = {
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
// 13. GENERATE VIDEO CLIPS
// =========================================

scenesList.addEventListener("click", async event => {
  const button = event.target.closest(".generate-video-button");

  if (!button || !currentFilm) return;

  const sceneIndex = Number(button.dataset.sceneIndex);
  const scene = currentFilm.scenes[sceneIndex];

  if (!scene || activeVideoJobs.has(sceneIndex)) return;

  const sceneCard = button.closest(".scene-card");
  const status = sceneCard.querySelector(".video-generation-status");

  const prompt =
    scene.videoPrompt ||
    scene.description ||
    scene.action;

  if (!prompt) {
    alert("This scene does not have a video prompt.");
    return;
  }

  activeVideoJobs.add(sceneIndex);

  button.disabled = true;
  button.textContent = "Generating...";

  try {
    status.textContent = "Loading video engine...";

    // Load the video engine only when needed.
    const { generateWanClip } = await import("./video-engine.js");

    const clip = await generateWanClip(
      prompt,
      currentFilm.settings?.format || "16:9",
      message => {
        status.textContent = message;
      }
    );

    if (!clip?.url) {
      throw new Error("The video engine did not return a playable video.");
    }

    currentFilm.scenes[sceneIndex].videoClip = clip;
    currentFilm.updatedAt = new Date().toISOString();

    updateSavedProject();
    renderScenes(currentFilm.scenes);

  } catch (error) {
    console.error("CINEMORA video generation error:", error);

    status.textContent = error.message || "Video generation failed.";

    button.disabled = false;
    button.textContent = "Try Again";

  } finally {
    activeVideoJobs.delete(sceneIndex);
  }
});

// =========================================
// 14. PROJECT STORAGE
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

  const existingIndex = savedProjects.findIndex(
    item => item.id === project.id
  );

  if (existingIndex >= 0) {
    savedProjects[existingIndex] = project;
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
// 15. PROJECT LIBRARY
// =========================================

function renderProjects() {
  const projectsPage = document.getElementById("projects-page");

  if (!projectsPage) return;

  const emptyState = projectsPage.querySelector(".empty-state");

  let library = document.getElementById("project-library");

  if (!savedProjects.length) {
    if (library) library.remove();

    if (emptyState) {
      emptyState.style.display = "flex";
      emptyState.innerHTML = `
        <span>▤</span>
        <h2>Your library awaits.</h2>
        <p>Create your first film to get started.</p>

        <button class="secondary-button" data-go-studio>
          Create a Film
        </button>
      `;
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

    projectsPage.appendChild(library);
  }

  library.innerHTML = savedProjects.map(project => `
    <article class="character-card">

      <strong>${escapeHTML(project.title || "Untitled Film")}</strong>

      <p>
        ${escapeHTML(project.logline || "No synopsis available.")}
      </p>

      <p>
        ${escapeHTML(project.settings?.genre || "Film")}
      </p>

      <p>
        ${project.scenes?.filter(scene => scene.videoClip?.url).length || 0}
        video clips generated
      </p>

      <button
        class="secondary-button open-project-button"
        data-project-id="${escapeHTML(project.id)}"
        type="button"
      >
        Open Project
      </button>

      <button
        class="secondary-button delete-project-button"
        data-project-id="${escapeHTML(project.id)}"
        type="button"
      >
        Delete
      </button>

    </article>
  `).join("");
}

// =========================================
// 16. PROJECT LIBRARY ACTIONS
// =========================================

document.getElementById("projects-page").addEventListener(
  "click",
  event => {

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
      const confirmed = window.confirm("Delete this saved project?");

      if (!confirmed) return;

      savedProjects = savedProjects.filter(
        item => item.id !== deleteButton.dataset.projectId
      );

      saveProjects();
      renderProjects();
    }
  }
);

// =========================================
// 17. ACCOUNT PLACEHOLDERS
// =========================================

document.getElementById("account-button").addEventListener(
  "click",
  () => {
    alert("CINEMORA accounts are coming in the authentication stage.");
  }
);

document.getElementById("profile-button").addEventListener(
  "click",
  () => {
    alert("Your CINEMORA profile will be available after account setup.");
  }
);

// =========================================
// 18. INITIALIZE
// =========================================

setPreview("Your next film starts here.", "WAITING");

console.log("CINEMORA application initialized successfully.");
