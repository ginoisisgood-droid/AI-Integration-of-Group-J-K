/**
 * Single unified UML 2.5.1 rendering pipeline for LayoutModel.
 *
 * Used identically by:
 *   1. Interactive SVG editor (interactive: true -> returns element handles for drag/resize/edit)
 *   2. Publication SVG export (interactive: false -> pure black-and-white UML 2.5.1 SVG)
 *   3. Headless Node.js verification tests (VirtualSvgNode)
 */

import {
  PAPER,
  SUPPORTED_FRAGMENT_OPERATORS,
  SUPPORTED_MESSAGE_TYPES,
  createSvgElement,
  createSvgRoot,
  drawActivation,
  drawCombinedFragment,
  drawDiagramFrame,
  drawLifeline,
  drawMessage,
  drawNote,
  drawReference,
  estimateTextWidth,
} from "./umlPrimitives.js";

export const DEFAULT_HEADER_HEIGHT = 36;
export const DEFAULT_HEADER_MIN_WIDTH = 96;

/**
 * Resolves the effective UML message type for a message entry.
 */
export function resolveMessageType(msg) {
  if (msg?.type && SUPPORTED_MESSAGE_TYPES.has(msg.type)) {
    if (msg.type !== "found" && msg.type !== "lost" && msg.sender && msg.sender === msg.receiver) {
      return "self";
    }
    return msg.type;
  }
  if (!msg?.sender && msg?.receiver) return "found";
  if (msg?.sender && !msg?.receiver) return "lost";
  if (msg?.sender && msg.sender === msg.receiver) return "self";
  return "synchronous";
}

/**
 * Formats a message's displayed label, incorporating optional guard conditions.
 */
export function formatMessageLabel(msg) {
  const base = (msg?.label && String(msg.label).trim()) || msg?.interaction || "";
  const guard = msg?.guard && String(msg.guard).trim();
  if (!guard) return base;
  const bracketed = guard.startsWith("[") && guard.endsWith("]") ? guard : `[${guard}]`;
  return base ? `${bracketed} ${base}` : bracketed;
}

/**
 * Computes the header box width for a lifeline based on its label and stereotype role.
 */
export function computeLifelineHeaderWidth(ll) {
  if (Number.isFinite(ll?.headerWidth) && ll.headerWidth > 0) {
    return ll.headerWidth;
  }
  const displayName = ll?.label || ll?.name || ll?.id || "";
  const nameW = estimateTextWidth(displayName, 13, true) + 28;
  const stereoW =
    ll?.role && ll.role !== "participant" && ll.role !== "actor"
      ? estimateTextWidth(`«${ll.role}»`, 10.5, false) + 24
      : 0;
  return Math.max(DEFAULT_HEADER_MIN_WIDTH, nameW, stereoW);
}

/**
 * Resolves operand divider Y coordinates and guard label placements for a fragment.
 */
export function resolveFragmentOperandsGeometry(frag, messageById) {
  const x = frag.x;
  const y = frag.y;
  const width = frag.width;
  const height = frag.height;
  const minDivY = y + 28;
  const maxDivY = y + height - 14;
  const operands = Array.isArray(frag.operands) ? frag.operands : [];

  let dividers = [];
  if (Array.isArray(frag.dividers) && frag.dividers.length > 0) {
    dividers = frag.dividers
      .filter((v) => Number.isFinite(v))
      .map((v) => Math.max(minDivY, Math.min(maxDivY, v)));
  } else if (operands.length > 1) {
    for (let i = 1; i < operands.length; i += 1) {
      const op = operands[i];
      if (Number.isFinite(op?.dividerY)) {
        dividers.push(Math.max(minDivY, Math.min(maxDivY, op.dividerY)));
        continue;
      }
      // Try midpoint between previous operand's last message and current operand's first message
      const prevIds = Array.isArray(operands[i - 1]?.messageIds) ? operands[i - 1].messageIds : [];
      const currIds = Array.isArray(op?.messageIds) ? op.messageIds : [];
      const prevYs = prevIds.map((id) => messageById.get(id)?.y).filter(Number.isFinite);
      const currYs = currIds.map((id) => messageById.get(id)?.y).filter(Number.isFinite);
      if (prevYs.length > 0 && currYs.length > 0) {
        const mid = Math.round((Math.max(...prevYs) + Math.min(...currYs)) / 2);
        dividers.push(Math.max(minDivY, Math.min(maxDivY, mid)));
      } else {
        const usableH = Math.max(24, height - 28);
        const fracY = Math.round(y + 26 + (usableH * i) / operands.length);
        dividers.push(Math.max(minDivY, Math.min(maxDivY, fracY)));
      }
    }
  }

  const guards = [];
  if (operands.length > 0) {
    operands.forEach((op, idx) => {
      const text = op?.guard && String(op.guard).trim();
      if (!text) return;
      if (idx === 0) {
        guards.push({ text, x: x + 10, y: y + 39 });
      } else {
        const divY = dividers[idx - 1];
        if (Number.isFinite(divY)) {
          guards.push({ text, x: x + 10, y: divY + 16 });
        }
      }
    });
  } else if (frag.guard && String(frag.guard).trim()) {
    guards.push({ text: String(frag.guard).trim(), x: x + 10, y: y + 39 });
  }

  return { dividers, guards };
}

/**
 * Renders a LayoutModel into an existing SVG root (DOM or VirtualSvgNode)
 * and returns a map of rendered element handles for interactive wiring.
 *
 * @param {SVGSVGElement | import("./umlPrimitives.js").VirtualSvgNode} svg
 * @param {object} model - LayoutModel
 * @param {object} [options]
 * @param {boolean} [options.interactive=false]
 */
export function renderSequenceModel(svg, model, options = {}) {
  const interactive = Boolean(options.interactive);
  const doc = svg?.ownerDocument || null;

  const lifelines = Array.isArray(model?.lifelines) ? model.lifelines : [];
  const messages = Array.isArray(model?.messages) ? model.messages : [];
  const fragments = Array.isArray(model?.fragments) ? model.fragments : [];
  const references = Array.isArray(model?.references) ? model.references : [];
  const activations = Array.isArray(model?.activations) ? model.activations : [];
  const notes = Array.isArray(model?.notes) ? model.notes : [];
  const showFrame = model?.showFrame !== false;
  const title = model?.title || model?.diagramId || "SequenceDiagram";

  const headerWidths = new Map();
  const lifelineXById = new Map();
  for (const ll of lifelines) {
    lifelineXById.set(ll.id, ll.x);
    headerWidths.set(ll.id, computeLifelineHeaderWidth(ll));
  }

  const messageById = new Map();
  const createdAtY = new Map();
  const destroyedAtY = new Map();
  let extraRightX = 0;

  for (const msg of messages) {
    messageById.set(msg.id, msg);
    const type = resolveMessageType(msg);
    if (type === "create" && msg.receiver) {
      const prev = createdAtY.get(msg.receiver);
      createdAtY.set(msg.receiver, prev === undefined ? msg.y : Math.min(prev, msg.y));
    }
    if (type === "destroy" && msg.receiver) {
      const prev = destroyedAtY.get(msg.receiver);
      destroyedAtY.set(msg.receiver, prev === undefined ? msg.y : Math.max(prev, msg.y));
    }
    if (type === "lost" && msg.sender && lifelineXById.has(msg.sender)) {
      extraRightX = Math.max(extraRightX, lifelineXById.get(msg.sender) + 140);
    }
    if (type === "self" && msg.sender && lifelineXById.has(msg.sender)) {
      extraRightX = Math.max(extraRightX, lifelineXById.get(msg.sender) + 120);
    }
  }

  // Compute canvas dimensions
  const maxX = Math.max(
    960,
    extraRightX,
    ...lifelines.map((l) => l.x + headerWidths.get(l.id) / 2 + 80),
    ...fragments.map((f) => f.x + f.width + 60),
    ...references.map((r) => r.x + r.width + 60),
    ...notes.map((n) => n.x + n.width + 60)
  );
  const maxY = Math.max(
    540,
    ...messages.map((m) => m.y + 110),
    ...fragments.map((f) => f.y + f.height + 60),
    ...references.map((r) => r.y + r.height + 60),
    ...notes.map((n) => n.y + n.height + 60)
  );

  svg.setAttribute("viewBox", `0 0 ${maxX} ${maxY}`);
  svg.setAttribute("width", String(maxX));
  svg.setAttribute("height", String(maxY));

  if ("innerHTML" in svg) {
    svg.innerHTML = "";
  } else if (Array.isArray(svg.children)) {
    svg.children.length = 0;
  }

  // Pure white paper background
  svg.appendChild(
    createSvgElement(doc, "rect", {
      x: 0,
      y: 0,
      width: maxX,
      height: maxY,
      fill: PAPER,
      stroke: "none",
      class: "dsd-canvas-bg",
    })
  );

  // 0. Outer UML sequence diagram frame (`sd <title>`)
  if (showFrame) {
    const frameLayer = createSvgElement(doc, "g", { class: "dsd-layer-frame" });
    drawDiagramFrame(frameLayer, title, {
      x: 10,
      y: 8,
      width: maxX - 20,
      height: maxY - 18,
    });
    svg.appendChild(frameLayer);
  }

  const baseHeaderY = showFrame ? 34 : 18;
  const defaultLifelineEndY = maxY - 24;

  const elements = {
    lifelines: new Map(),
    fragments: new Map(),
    references: new Map(),
    messages: new Map(),
    notes: new Map(),
    canvas: { width: maxX, height: maxY },
  };

  // 1. Lifelines (behind activations, fragments, references, and messages)
  const lifelineLayer = createSvgElement(doc, "g", { class: "dsd-layer-lifelines" });
  for (const ll of lifelines) {
    const headerW = headerWidths.get(ll.id);
    const createY = createdAtY.get(ll.id);
    const destroyY = destroyedAtY.get(ll.id);
    const headerY =
      createY !== undefined
        ? Math.max(baseHeaderY, Math.round(createY - DEFAULT_HEADER_HEIGHT / 2))
        : baseHeaderY;
    const endY = destroyY !== undefined ? destroyY : defaultLifelineEndY;

    const rendered = drawLifeline(
      lifelineLayer,
      ll,
      {
        x: ll.x,
        headerY,
        headerWidth: headerW,
        headerHeight: DEFAULT_HEADER_HEIGHT,
        endY,
      },
      { interactive }
    );
    elements.lifelines.set(ll.id, rendered);
  }
  svg.appendChild(lifelineLayer);

  // 2. Execution Specifications (Activation Bars)
  const activationLayer = createSvgElement(doc, "g", { class: "dsd-layer-activations" });
  const resolvedActivations = [];
  for (const act of activations) {
    const x = lifelineXById.get(act.lifeline);
    if (x === undefined) continue;
    const startMsg = act.startMessageId ? messageById.get(act.startMessageId) : null;
    const endMsg = act.endMessageId ? messageById.get(act.endMessageId) : null;
    const startY = startMsg ? startMsg.y : act.startY;
    let endY = endMsg ? endMsg.y : act.endY;
    if (!Number.isFinite(startY) || !Number.isFinite(endY)) continue;
    if (startMsg && endMsg && startMsg.id === endMsg.id && resolveMessageType(startMsg) === "self") {
      endY += 28;
    }
    if (endY < startY + 16) endY = startY + 16;
    resolvedActivations.push({
      act,
      x,
      startY,
      endY,
      level: Number.isFinite(act.level) ? act.level : 0,
      width: Number.isFinite(act.width) ? act.width : 12,
    });
  }
  resolvedActivations.sort((a, b) => a.level - b.level);
  for (const item of resolvedActivations) {
    drawActivation(activationLayer, item.act, item);
  }
  svg.appendChild(activationLayer);

  // 3. Combined Fragments (render larger outer fragments first, nested inner fragments on top)
  const fragLayer = createSvgElement(doc, "g", { class: "dsd-layer-fragments" });
  const sortedFragments = [...fragments].sort(
    (a, b) => b.width * b.height - a.width * a.height
  );
  for (const frag of sortedFragments) {
    const operator = SUPPORTED_FRAGMENT_OPERATORS.has(frag.type) ? frag.type : "opt";
    const isFilterFrag = operator === "ignore" || operator === "consider";
    const interactions = Array.isArray(frag.interactions) ? frag.interactions : [];
    const headerNote = isFilterFrag
      ? interactions.length > 0
        ? `{${interactions.join(", ")}}`
        : interactive
          ? "{edit...}"
          : ""
      : frag.headerNote || "";

    const { dividers, guards } = resolveFragmentOperandsGeometry(frag, messageById);
    const rendered = drawCombinedFragment(
      fragLayer,
      {
        ...frag,
        type: operator,
        headerNote,
      },
      {
        x: frag.x,
        y: frag.y,
        width: frag.width,
        height: frag.height,
        dividers,
        guards,
      },
      { interactive }
    );
    elements.fragments.set(frag.id, rendered);
  }
  svg.appendChild(fragLayer);

  // 4. Interaction References (`ref` boxes mask lifelines behind)
  const refLayer = createSvgElement(doc, "g", { class: "dsd-layer-references" });
  for (const ref of references) {
    const rendered = drawReference(
      refLayer,
      ref,
      {
        x: ref.x,
        y: ref.y,
        width: ref.width,
        height: ref.height,
      },
      { interactive }
    );
    elements.references.set(ref.id, rendered);
  }
  svg.appendChild(refLayer);

  // 5. Messages (all 8 UML 2.5.1 arrow types)
  const msgLayer = createSvgElement(doc, "g", { class: "dsd-layer-messages" });
  for (const msg of messages) {
    const type = resolveMessageType(msg);
    let fromX;
    let toX;

    if (type === "found") {
      toX = lifelineXById.get(msg.receiver);
      if (toX === undefined) continue;
      fromX = Math.max(26, toX - 88);
    } else if (type === "lost") {
      fromX = lifelineXById.get(msg.sender);
      if (fromX === undefined) continue;
      toX = fromX + 88;
    } else {
      fromX = lifelineXById.get(msg.sender);
      toX = lifelineXById.get(msg.receiver);
      if (fromX === undefined || toX === undefined) continue;
    }

    const effectiveType = fromX === toX && type !== "found" && type !== "lost" ? "self" : type;
    const targetHeaderWidth = headerWidths.get(msg.receiver) ?? DEFAULT_HEADER_MIN_WIDTH;

    const group = drawMessage(msgLayer, {
      id: msg.id,
      type: effectiveType,
      fromX,
      toX,
      y: msg.y,
      label: formatMessageLabel(msg),
      side: msg.side === "left" ? "left" : "right",
      targetHeaderWidth,
      interactive,
    });
    elements.messages.set(msg.id, group);
  }
  svg.appendChild(msgLayer);

  // 6. UML Notes on top
  const noteLayer = createSvgElement(doc, "g", { class: "dsd-layer-notes" });
  for (const note of notes) {
    const group = drawNote(noteLayer, note, {
      x: note.x,
      y: note.y,
      width: note.width,
      height: note.height,
    });
    elements.notes.set(note.id, group);
  }
  svg.appendChild(noteLayer);

  return elements;
}

/**
 * Serializes a LayoutModel to a standalone publication-grade UML 2.5.1 SVG string.
 * Works identically in browsers and headless Node.js.
 */
export function renderModelToSvgString(model) {
  const title = model?.title || model?.diagramId || "SequenceDiagram";
  const svg = createSvgRoot(960, 540, title, null);
  renderSequenceModel(svg, model, { interactive: false });
  return svg.toSvgString();
}
