import {
  addFragmentInteraction,
  addLifeline,
  addMessage,
  addReference,
  cloneModel,
  createCombinedFragment,
  createUserFragment,
  deleteLifeline,
  deleteMessage,
  deleteReference,
  deleteUserFragment,
  moveFragment,
  moveFragmentDivider,
  moveLifeline,
  moveMessage,
  moveNote,
  moveReference,
  removeFragmentInteraction,
  resizeFragment,
  resizeReference,
  updateFragment,
  updateLifeline,
  updateMessage,
  updateReference,
} from "./editorState.js";
import {
  createContextMenu,
  createElementModal,
  createInteractionModal,
} from "./interactionModal.js";
import {
  renderModelToSvgString,
  renderSequenceModel,
} from "../renderer/sequenceSvgRenderer.js";
import { SVG_NS, createSvgElement } from "../renderer/umlPrimitives.js";

/**
 * Mounts the integrated interactive UML 2.5.1 Sequence Diagram editor inside `containerEl`.
 *
 * Uses one single LayoutModel and one unified UML 2.5.1 SVG renderer so that all
 * professionally rendered lifelines, 8 UML message arrow types, activation bars,
 * combined fragments (with pentagon tabs, operand dividers, and guards), and
 * interaction references remain fully interactive.
 *
 * @param {HTMLElement} containerEl
 * @param {object} initialModel - LayoutModel matching web/shared/DATA_MODEL.md
 * @param {object} [options]
 * @param {(model: object) => void} [options.onChange]
 */
export function mountEditor(containerEl, initialModel, options = {}) {
  const onChange = typeof options.onChange === "function" ? options.onChange : () => {};
  const isActive = typeof options.isActive === "function" ? options.isActive : () => true;
  let state = cloneModel(initialModel);
  let drawModeType = null; // null | UML fragment operator | "ref"
  let dragAction = null;

  containerEl.classList.add("dsd-editor-root");
  containerEl.innerHTML = "";

  const banner = document.createElement("div");
  banner.className = "dsd-draw-banner";
  banner.hidden = true;
  containerEl.appendChild(banner);

  const svg = createSvgElement(document, "svg", { class: "dsd-svg-canvas" });
  containerEl.appendChild(svg);

  function startDrawMode(type) {
    drawModeType = type;
    svg.classList.add("dsd-crosshair");
    const kindLabel = type === "ref" ? "ref (Interaction Use)" : `"${type}" combined fragment`;
    banner.textContent = `Draw mode: Drag a rectangle on the canvas to create a ${kindLabel} (Esc to cancel).`;
    banner.hidden = false;
  }

  function cancelDrawMode() {
    drawModeType = null;
    svg.classList.remove("dsd-crosshair");
    banner.hidden = true;
  }

  const contextMenu = createContextMenu(containerEl, {
    onSelectType(type) {
      startDrawMode(type);
    },
  });

  const interactionModal = createInteractionModal(containerEl);
  const elementModal = createElementModal(containerEl);

  function getSvgPoint(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function updateState(nextState, emit = true) {
    state = nextState;
    render();
    if (emit) onChange(cloneModel(state));
  }

  function getAvailableInteractions() {
    const set = new Set();
    for (const msg of state.messages) {
      if (msg.interaction) set.add(msg.interaction);
    }
    return [...set];
  }

  function openFragmentEditor(fragmentId) {
    const frag = state.fragments.find((f) => f.id === fragmentId);
    if (!frag) return;
    if (frag.type === "ignore" || frag.type === "consider") {
      interactionModal.open(frag, getAvailableInteractions(), {
        onAdd(fId, name) {
          updateState(addFragmentInteraction(state, fId, name));
          return state.fragments.find((f) => f.id === fId);
        },
        onRemove(fId, name) {
          updateState(removeFragmentInteraction(state, fId, name));
          return state.fragments.find((f) => f.id === fId);
        },
        onDelete(fId) {
          updateState(deleteUserFragment(state, fId));
        },
      });
    } else {
      elementModal.openFragmentDialog({
        fragment: frag,
        onSave(patch) {
          updateState(updateFragment(state, frag.id, patch));
        },
        onDelete(fId) {
          updateState(deleteUserFragment(state, fId));
        },
      });
    }
  }

  function openAddLifeline() {
    cancelDrawMode();
    elementModal.openLifelineDialog({
      lifeline: null,
      onSave(spec) {
        const { model: next } = addLifeline(state, spec);
        updateState(next);
      },
    });
  }

  function openEditLifeline(lifelineId) {
    const ll = state.lifelines.find((l) => l.id === lifelineId);
    if (!ll) return;
    elementModal.openLifelineDialog({
      lifeline: ll,
      onSave(patch) {
        updateState(updateLifeline(state, ll.id, patch));
      },
      onDelete(id) {
        updateState(deleteLifeline(state, id));
      },
    });
  }

  function openAddMessage() {
    cancelDrawMode();
    elementModal.openMessageDialog({
      message: null,
      lifelines: state.lifelines,
      onSave(spec) {
        const { model: next } = addMessage(state, spec);
        updateState(next);
      },
    });
  }

  function openEditMessage(messageId) {
    const msg = state.messages.find((m) => m.id === messageId);
    if (!msg) return;
    elementModal.openMessageDialog({
      message: msg,
      lifelines: state.lifelines,
      onSave(patch) {
        updateState(updateMessage(state, msg.id, patch));
      },
      onDelete(id) {
        updateState(deleteMessage(state, id));
      },
    });
  }

  function openEditReference(refId) {
    const ref = (state.references || []).find((r) => r.id === refId);
    if (!ref) return;
    elementModal.openReferenceDialog({
      reference: ref,
      onSave(patch) {
        updateState(updateReference(state, ref.id, patch));
      },
      onDelete(id) {
        updateState(deleteReference(state, id));
      },
    });
  }

  function render() {
    const rendered = renderSequenceModel(svg, state, { interactive: true });

    // 1. Wire Lifeline interactions (horizontal drag + double-click to edit role/label)
    for (const ll of state.lifelines) {
      const entry = rendered.lifelines.get(ll.id);
      if (!entry) continue;

      entry.group.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || drawModeType) return;
        e.stopPropagation();
        const pt = getSvgPoint(e.clientX, e.clientY);
        dragAction = {
          kind: "lifeline",
          id: ll.id,
          offsetX: ll.x - pt.x,
        };
      });

      entry.headerGroup.addEventListener("dblclick", (e) => {
        if (drawModeType) return;
        e.stopPropagation();
        dragAction = null;
        openEditLifeline(ll.id);
      });
    }

    // 2. Wire Combined Fragment interactions (tab drag/click, operand divider drag, corner resize)
    for (const frag of state.fragments) {
      const entry = rendered.fragments.get(frag.id);
      if (!entry) continue;

      entry.tagGroup.classList.add("dsd-clickable");
      let movedDuringFragDrag = false;

      entry.tagGroup.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || drawModeType) return;
        e.stopPropagation();
        movedDuringFragDrag = false;
        const pt = getSvgPoint(e.clientX, e.clientY);
        dragAction = {
          kind: "fragment-move",
          id: frag.id,
          lastX: pt.x,
          lastY: pt.y,
          onMoved: () => {
            movedDuringFragDrag = true;
          },
        };
      });

      entry.tagGroup.addEventListener("click", (e) => {
        if (movedDuringFragDrag || drawModeType) return;
        e.stopPropagation();
        openFragmentEditor(frag.id);
      });

      if (entry.resizeHandle) {
        entry.resizeHandle.addEventListener("mousedown", (e) => {
          if (e.button !== 0 || drawModeType) return;
          e.stopPropagation();
          const pt = getSvgPoint(e.clientX, e.clientY);
          dragAction = {
            kind: "fragment-resize",
            id: frag.id,
            startX: pt.x,
            startY: pt.y,
            origW: frag.width,
            origH: frag.height,
          };
        });
      }

      for (const divHandle of entry.dividerHandles) {
        divHandle.group.addEventListener("mousedown", (e) => {
          if (e.button !== 0 || drawModeType) return;
          e.stopPropagation();
          const pt = getSvgPoint(e.clientX, e.clientY);
          dragAction = {
            kind: "fragment-divider",
            id: frag.id,
            dividerIndex: divHandle.index,
            offsetY: divHandle.y - pt.y,
          };
        });
      }
    }

    // 3. Wire Interaction Reference (`ref`) interactions (move, resize, double-click edit)
    for (const ref of state.references || []) {
      const entry = rendered.references.get(ref.id);
      if (!entry) continue;

      entry.bodyGroup.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || drawModeType) return;
        e.stopPropagation();
        const pt = getSvgPoint(e.clientX, e.clientY);
        dragAction = {
          kind: "reference-move",
          id: ref.id,
          lastX: pt.x,
          lastY: pt.y,
        };
      });

      entry.bodyGroup.addEventListener("dblclick", (e) => {
        if (drawModeType) return;
        e.stopPropagation();
        dragAction = null;
        openEditReference(ref.id);
      });

      if (entry.resizeHandle) {
        entry.resizeHandle.addEventListener("mousedown", (e) => {
          if (e.button !== 0 || drawModeType) return;
          e.stopPropagation();
          const pt = getSvgPoint(e.clientX, e.clientY);
          dragAction = {
            kind: "reference-resize",
            id: ref.id,
            startX: pt.x,
            startY: pt.y,
            origW: ref.width,
            origH: ref.height,
          };
        });
      }
    }

    // 4. Wire Message interactions (vertical drag + double-click to edit UML type/label/guard)
    for (const msg of state.messages) {
      const group = rendered.messages.get(msg.id);
      if (!group) continue;

      group.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || drawModeType) return;
        e.stopPropagation();
        const pt = getSvgPoint(e.clientX, e.clientY);
        dragAction = {
          kind: "message",
          id: msg.id,
          offsetY: msg.y - pt.y,
        };
      });

      group.addEventListener("dblclick", (e) => {
        if (drawModeType) return;
        e.stopPropagation();
        dragAction = null;
        openEditMessage(msg.id);
      });
    }

    // 5. Wire UML Notes (free drag)
    for (const note of state.notes || []) {
      const group = rendered.notes.get(note.id);
      if (!group) continue;
      group.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || drawModeType) return;
        e.stopPropagation();
        const pt = getSvgPoint(e.clientX, e.clientY);
        dragAction = {
          kind: "note-move",
          id: note.id,
          lastX: pt.x,
          lastY: pt.y,
        };
      });
    }
  }

  // Canvas interactions: right-click context menu & draw-mode rectangle
  const onContextMenu = (e) => {
    e.preventDefault();
    contextMenu.show(e.clientX, e.clientY);
  };

  const onSvgMouseDown = (e) => {
    contextMenu.hide();
    if (!drawModeType || e.button !== 0) return;
    const pt = getSvgPoint(e.clientX, e.clientY);
    const preview = createSvgElement(document, "rect", {
      x: pt.x,
      y: pt.y,
      width: 1,
      height: 1,
      class: "dsd-draw-preview",
    });
    svg.appendChild(preview);
    dragAction = {
      kind: "draw-block",
      type: drawModeType,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      preview,
    };
  };

  const onWindowMouseMove = (e) => {
    if (!dragAction) return;
    const pt = getSvgPoint(e.clientX, e.clientY);

    if (dragAction.kind === "lifeline") {
      updateState(moveLifeline(state, dragAction.id, pt.x + dragAction.offsetX));
    } else if (dragAction.kind === "message") {
      updateState(moveMessage(state, dragAction.id, pt.y + dragAction.offsetY));
    } else if (dragAction.kind === "fragment-move") {
      const dx = pt.x - dragAction.lastX;
      const dy = pt.y - dragAction.lastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        dragAction.onMoved();
        dragAction.lastX = pt.x;
        dragAction.lastY = pt.y;
        updateState(moveFragment(state, dragAction.id, dx, dy));
      }
    } else if (dragAction.kind === "fragment-resize") {
      const width = dragAction.origW + (pt.x - dragAction.startX);
      const height = dragAction.origH + (pt.y - dragAction.startY);
      updateState(resizeFragment(state, dragAction.id, { width, height }));
    } else if (dragAction.kind === "fragment-divider") {
      updateState(
        moveFragmentDivider(
          state,
          dragAction.id,
          dragAction.dividerIndex,
          pt.y + dragAction.offsetY
        )
      );
    } else if (dragAction.kind === "reference-move") {
      const dx = pt.x - dragAction.lastX;
      const dy = pt.y - dragAction.lastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        dragAction.lastX = pt.x;
        dragAction.lastY = pt.y;
        updateState(moveReference(state, dragAction.id, dx, dy));
      }
    } else if (dragAction.kind === "reference-resize") {
      const width = dragAction.origW + (pt.x - dragAction.startX);
      const height = dragAction.origH + (pt.y - dragAction.startY);
      updateState(resizeReference(state, dragAction.id, { width, height }));
    } else if (dragAction.kind === "note-move") {
      const dx = pt.x - dragAction.lastX;
      const dy = pt.y - dragAction.lastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        dragAction.lastX = pt.x;
        dragAction.lastY = pt.y;
        updateState(moveNote(state, dragAction.id, dx, dy));
      }
    } else if (dragAction.kind === "draw-block") {
      dragAction.x2 = pt.x;
      dragAction.y2 = pt.y;
      const x = Math.min(dragAction.x1, pt.x);
      const y = Math.min(dragAction.y1, pt.y);
      const w = Math.abs(pt.x - dragAction.x1);
      const h = Math.abs(pt.y - dragAction.y1);
      dragAction.preview.setAttribute("x", String(x));
      dragAction.preview.setAttribute("y", String(y));
      dragAction.preview.setAttribute("width", String(w));
      dragAction.preview.setAttribute("height", String(h));
    }
  };

  const onWindowMouseUp = () => {
    if (!dragAction) return;
    if (dragAction.kind === "draw-block") {
      const { type, x1, y1, x2, y2, preview } = dragAction;
      preview.remove();
      cancelDrawMode();
      let next;
      if (type === "ref") {
        ({ model: next } = addReference(state, { label: "SubInteraction", x1, y1, x2, y2 }));
      } else if (type === "ignore" || type === "consider") {
        ({ model: next } = createUserFragment(state, { type, x1, y1, x2, y2 }));
      } else {
        ({ model: next } = createCombinedFragment(state, { type, x1, y1, x2, y2 }));
      }
      updateState(next);
    }
    dragAction = null;
  };

  const onKeyDown = (e) => {
    if (!isActive()) return;
    if (e.key === "Escape" && drawModeType) {
      cancelDrawMode();
      dragAction = null;
    }
  };

  svg.addEventListener("contextmenu", onContextMenu);
  svg.addEventListener("mousedown", onSvgMouseDown);
  window.addEventListener("mousemove", onWindowMouseMove);
  window.addEventListener("mouseup", onWindowMouseUp);
  document.addEventListener("keydown", onKeyDown);

  render();

  return {
    getModel() {
      return cloneModel(state);
    },
    setModel(nextModel) {
      cancelDrawMode();
      updateState(cloneModel(nextModel), false);
    },
    exportSvg() {
      return renderModelToSvgString(state);
    },
    openAddLifeline,
    openAddMessage,
    startDrawMode,
    destroy() {
      svg.removeEventListener("contextmenu", onContextMenu);
      svg.removeEventListener("mousedown", onSvgMouseDown);
      window.removeEventListener("mousemove", onWindowMouseMove);
      window.removeEventListener("mouseup", onWindowMouseUp);
      document.removeEventListener("keydown", onKeyDown);
      contextMenu.destroy();
      interactionModal.destroy();
      elementModal.destroy();
      containerEl.innerHTML = "";
    },
  };
}

export { SVG_NS };
