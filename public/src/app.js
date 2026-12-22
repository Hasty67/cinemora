
/* =========================================
   CINEMORA — APPLICATION ENGINE
   Staged AI Film Generation
========================================= */

const API_URL = "/.netlify/functions/generate-film";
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
// 2. SECURITY HELPER
// =========================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    };

    return entities[character];
  });
}

// =========================================
// 3. NAVIGATION
// =========================================

const navigationButtons = document.querySelectorAll(
  ".nav-item[data-page]"
);

function openPage(pageName) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const targetPage = document.getElementById(`${pageName}-page`);

  if (!targetPage) return;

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
  button.addEventListener("click", () => {
    openPage(button.dataset.page);
  });
});

document.querySelectorAll("[data-go-studio]").forEach(button => {
  button.addEventListener("click", () => {
    openPage("studio");
  });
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
  generationInProgress = loading;
  generateButton.disabled = loading;

  generateButton.innerHTML = loading
    ? "<span>✦</span> CREATING YOUR FILM... <span>◌</span>"
    : "<span>✦</span> GENERATE MY FILM <span>→</span>";
}

function updateProgress(message, status = "GENERATING") {
  previewStatus.textContent = status;

  previewVisual.innerHTML = `
    <div class="preview-symbol">✦</div>
    <h3>${escapeHTML(message)}</h3>
    <p>CINEMORA is working on your screenplay.</p>
  `;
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

    body: JSON.stringify(payload)
  });

  const rawText = await response.text();

  let result;

  try {
    result = JSON.parse(rawText);
  } catch {
    throw new Error(
      response.status === 504
        ? "The AI stage took too long. Please try again."
        : "The server returned an invalid response. Please retry."
    );
  }

  if (!response.ok) {
    throw new Error(
      result.error || "The AI request failed."
    );
  }

  return result;
}

// =========================================
// 6. FILM FORM
// =========================================

filmForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (generationInProgress) return;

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
// 7. STAGED FILM GENERATION
// =========================================

async function generateFilm(filmRequest) {
  setLoading(true);
  resultsSection.hidden = true;

  try {
    // STAGE 1: CREATE FILM OUTLINE

    updateProgress(
      "Developing your film concept...",
      "STAGE 1 OF 2"
    );

    const outlineResult = await apiRequest({
      action: "generate-outline",
      ...filmRequest
    });

    const outline = outlineResult.outline;
    const totalScenes = outlineResult.totalScenes;

    if (
      !outline ||
      !Array.isArray(outline.scenePlan) ||
      !Array.isArray(outline.characters)
    ) {
      throw new Error("The film outline was incomplete.");
    }

    // STAGE 2: GENERATE EACH SCENE

    const generatedScenes = [];

    for (let i = 0; i < totalScenes; i++) {
      updateProgress(
        `Writing scene ${i + 1} of ${totalScenes}...`,
        `SCENE ${i + 1} OF ${totalScenes}`
      );

      const sceneResult = await apiRequest({
        action: "generate-scene",
        outline,
        sceneIndex: i,
        totalScenes,
        settings: filmRequest,
        previousScenes: generatedScenes
      });

      if (!sceneResult.scene) {
        throw new Error(`Scene ${i + 1} could not be generated.`);
      }

      generatedScenes.push(sceneResult.scene);
    }

    // ASSEMBLE THE COMPLETE FILM

    currentFilm = {
      title: outline.title,
      tagline: outline.tagline || "",
      logline: outline.logline || "",
      synopsis: outline.synopsis || "",
      characters: outline.characters,
      scenes: generatedScenes,
      settings: filmRequest,
      updatedAt: new Date().toISOString()
    };

    renderFilm(currentFilm);

    previewStatus.textContent = "SCREENPLAY READY";

    previewVisual.innerHTML = `
      <div class="preview-symbol">✦</div>
      <h3>${escapeHTML(currentFilm.title)}</h3>
      <p>Your complete screenplay is ready. Explore your scenes below.</p>
    `;

    resultsSection.hidden = false;

    resultsSection.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    console.error("CINEMORA generation error:", error);

    setPreview(
      "We couldn't complete your film yet.",
      "ERROR"
    );

    alert(
      error.message ||
      "Something went wrong. Please try again."
    );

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
    <span>${escapeHTML(settings.visualStyle || "Cinematic")}</span>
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

    </article>
  `).join("");
}

// =========================================
// 11. IMPROVE INDIVIDUAL SCENES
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

    currentFilm.scenes[sceneIndex] = result.scene;
    currentFilm.updatedAt = new Date().toISOString();

    renderScenes(currentFilm.scenes);

  } catch (error) {
    console.error(error);
    alert(error.message || "Unable to improve this scene.");

    button.disabled = false;
    button.textContent = "Improve this scene";
  }
});

// =========================================
// 12. PROJECT STORAGE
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
// 13. PROJECT LIBRARY
// =========================================

function renderProjects() {
  const projectsPage = document.getElementById("projects-page");
  const emptyState = projectsPage.querySelector(".empty-state");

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

    return;
  }

  emptyState.style.display = "none";

  let library = document.getElementById("project-library");

  if (!library) {
    library = document.createElement("div");
    library.id = "project-library";
    library.style.display = "grid";
    library.style.gridTemplateColumns =
      "repeat(auto-fit, minmax(220px, 1fr))";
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
// 14. PROJECT LIBRARY ACTIONS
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
      const confirmed = window.confirm(
        "Delete this saved project?"
      );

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
// 15. ACCOUNT PLACEHOLDERS
// =========================================

document.getElementById("account-button").addEventListener(
  "click",
  () => {
    alert(
      "CINEMORA accounts are coming in the authentication stage."
    );
  }
);

document.getElementById("profile-button").addEventListener(
  "click",
  () => {
    alert(
      "Your CINEMORA profile will be available after account setup."
    );
  }
);

// =========================================
// 16. INITIALIZE
// =========================================

setPreview("Your next film starts here.", "WAITING");

console.log("CINEMORA application initialized successfully.");
