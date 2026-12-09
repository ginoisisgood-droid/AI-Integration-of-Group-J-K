import { computeInitialLayout } from "./layout/layoutEngine.js";
import { mountEditor } from "./editor/svgEditor.js";
import {
  deleteSavedLayout,
  listSavedDiagramIds,
  loadLayout,
  loadOrComputeLayout,
  parseImportedJson,
  saveLayout,
  serializeLayout,
} from "./persistence/storage.js";
import { BUILTIN_DEMOS } from "./shared/demos.js";

import { prettyToRaw } from "./pretty/adapter.js";

const activeKey = "dsd:active-diagram";
let openVersion = 0;
let openedModel = null;
const canvasEl = document.getElementById("diagram-canvas");
const statusEl = document.getElementById("status-text");
const demoSelect = document.getElementById("select-demo");
const addLifelineBtn = document.getElementById("btn-add-lifeline");
const addMessageBtn = document.getElementById("btn-add-message");
const addFragmentBtn = document.getElementById("btn-add-fragment");
const addRefBtn = document.getElementById("btn-add-ref");
const saveBtn = document.getElementById("btn-save");
const resetBtn = document.getElementById("btn-reset");
const exportSvgBtn = document.getElementById("btn-export-svg");
const exportBtn = document.getElementById("btn-export");
const importInput = document.getElementById("input-import");

let currentRaw = null;
let editor = null;
let hasUnsavedChanges = false;
const rawCache = new Map();

function setStatus(text, isDirty = false) {
  hasUnsavedChanges = isDirty;
  statusEl.textContent = text;
  saveBtn.classList.toggle("is-dirty", isDirty);
}

async function resolveDemoRaw(demo) {
  if (demo.raw) return JSON.parse(JSON.stringify(demo.raw));
  if (rawCache.has(demo.id)) return JSON.parse(JSON.stringify(rawCache.get(demo.id)));
  const res = await fetch(demo.rawUrl);
  if (!res.ok) {
    throw new Error(`Failed to load ${demo.rawUrl} (${res.status})`);
  }
  const input = await res.json();
  const data = typeof input.algebra === "string" ? prettyToRaw(input) : input;
  rawCache.set(demo.id, data);
  return JSON.parse(JSON.stringify(data));
}

async function loadDemoById(demoId) {
  const version = ++openVersion;
  const demo = BUILTIN_DEMOS.find(d => d.id === demoId);
  const saved = loadLayout(demoId);
  const raw = demo && !saved?.imported ? await resolveDemoRaw(demo) : null;
  if (version !== openVersion) return;
  if (!saved && !raw) throw new Error("Saved diagram unavailable: " + demoId);
  const { model, source } = saved ? { model: saved, source: "saved" } :
    loadOrComputeLayout(raw, computeInitialLayout);
  currentRaw = raw;
  openedModel = structuredClone(model);
  resetBtn.textContent = raw ? "Reset Auto Layout" : "Revert Opened Layout";
  demoSelect.value = demoId;
  localStorage.setItem(activeKey, demoId);

  if (!editor) {
    editor = mountEditor(canvasEl, model, {
      onChange() {
        setStatus("Unsaved edits (click Save Layout to persist)", true);
      },
    });
  } else {
    editor.setModel(model);
  }

  if (source === "saved") {
    const savedTime = model.savedAt ? ` (${new Date(model.savedAt).toLocaleTimeString()})` : "";
    setStatus(`Restored saved layout for "${model.diagramId}"${savedTime}`, false);
  } else {
    const costInfo =
      model.layoutMeta?.cost !== undefined
        ? `, unwanted lifelines: ${model.layoutMeta.cost.unwantedLifelines}`
        : "";
    setStatus(
      `Computed initial layout for "${model.diagramId}" (${model.layoutMeta?.orderingMethod || "auto"}${costInfo})`,
      false
    );
  }
}

function populateDemoSelect() {
  if (!demoSelect) return;
  demoSelect.innerHTML = "";
  const ids = new Set(BUILTIN_DEMOS.map(d => d.id));
  const custom = listSavedDiagramIds().filter(id => !ids.has(id) && loadLayout(id));
  for (const demo of [...BUILTIN_DEMOS, ...custom.map(id => ({id, name: id}))]) {
    const opt = document.createElement("option");
    opt.value = demo.id;
    opt.textContent = demo.name;
    demoSelect.appendChild(opt);
  }
}

async function init() {
  populateDemoSelect();
  const active = localStorage.getItem(activeKey);
  const known = [...demoSelect.options].some(option => option.value === active);
  await loadDemoById(known ? active : BUILTIN_DEMOS[0].id);
}

demoSelect?.addEventListener("change", () => {
  loadDemoById(demoSelect.value).catch((err) => {
    setStatus(`Failed to load preset: ${err.message}`, hasUnsavedChanges);
  });
});

addLifelineBtn?.addEventListener("click", () => {
  editor?.openAddLifeline();
});

addMessageBtn?.addEventListener("click", () => {
  editor?.openAddMessage();
});

addFragmentBtn?.addEventListener("click", () => {
  editor?.startDrawMode("alt");
});

addRefBtn?.addEventListener("click", () => {
  editor?.startDrawMode("ref");
});

saveBtn.addEventListener("click", () => {
  if (!editor) return;
  const saved = saveLayout(editor.getModel());
  localStorage.setItem(activeKey, saved.diagramId);
  populateDemoSelect();
  demoSelect.value = saved.diagramId;
  openedModel = structuredClone(saved);
  setStatus(`Saved "${saved.diagramId}" at ${new Date(saved.savedAt).toLocaleTimeString()}`, false);
});

resetBtn.addEventListener("click", () => {
  if (!editor) return;
  if (!currentRaw) {
    editor.setModel(structuredClone(openedModel));
    const saved = loadLayout(openedModel.diagramId);
    const dirty = !saved || serializeLayout(saved) !== serializeLayout(openedModel);
    setStatus("Reverted to opened layout", dirty);
    return;
  }
  deleteSavedLayout(currentRaw.diagramId);
  const fresh = computeInitialLayout(currentRaw);
  editor.setModel(fresh);
  openedModel = structuredClone(fresh);
  setStatus(`Reset "${fresh.diagramId}" to automatic layout`, false);
});

exportSvgBtn?.addEventListener("click", () => {
  if (!editor) return;
  const model = editor.getModel();
  const svgString = editor.exportSvg();
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${model.diagramId || "diagram"}.svg`;
  a.click();
  URL.revokeObjectURL(url);
  setStatus(`Exported ${a.download}`, hasUnsavedChanges);
});

exportBtn.addEventListener("click", () => {
  if (!editor) return;
  const model = editor.getModel();
  const blob = new Blob([serializeLayout(model)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${model.diagramId || "diagram"}-layout.json`;
  a.click();
  URL.revokeObjectURL(url);
  setStatus(`Exported ${a.download}`, hasUnsavedChanges);
});

importInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file || !editor) return;
  const version = ++openVersion;
  try {
    const text = await file.text();
    if (version !== openVersion) return;
    const { model, source } = parseImportedJson(text, computeInitialLayout);
    model.imported = true;
    editor.setModel(model);
    currentRaw = null;
    openedModel = structuredClone(model);
    resetBtn.textContent = "Revert Opened Layout";
    populateDemoSelect();
    if (![...demoSelect.options].some(opt => opt.value === model.diagramId)) {
      demoSelect.add(new Option(model.diagramId, model.diagramId));
    }
    demoSelect.value = model.diagramId;
    setStatus(
      source === "imported-pretty" ? "Imported Pretty diagram " + model.diagramId :
      source === "imported-layout"
        ? `Imported saved layout "${model.diagramId}" (not yet saved to browser storage)`
        : `Imported raw diagram "${model.diagramId}" with auto layout`,
      true
    );
  } catch (err) {
    setStatus(`Import error: ${err.message}`, hasUnsavedChanges);
  } finally {
    importInput.value = "";
  }
});

init().catch((err) => {
  setStatus(`Initialization error: ${err.message}`);
});
