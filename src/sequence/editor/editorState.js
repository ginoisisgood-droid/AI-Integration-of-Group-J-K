/**
 * Pure, DOM-free state transformations for the interactive sequence diagram editor.
 * Every operation returns a deep-cloned LayoutModel without mutating its input.
 */

const MIN_LIFELINE_X = 40;
const MIN_MESSAGE_Y = 80;
const MIN_FRAGMENT_XY = 10;
const MIN_FRAGMENT_WIDTH = 80;
const MIN_FRAGMENT_HEIGHT = 50;
const GENERATED_PADDING_X = 40;

/**
 * Deep-clones a LayoutModel.
 * @param {object} model
 * @returns {object}
 */
export function cloneModel(model) {
  return JSON.parse(JSON.stringify(model));
}

function clamp(value, min) {
  return value < min ? min : value;
}

function getFragmentParticipants(frag, messageById) {
  const ids = new Set();
  if (Array.isArray(frag.messageIds)) {
    for (const msgId of frag.messageIds) {
      const msg = messageById.get(msgId);
      if (!msg) continue;
      if (msg.sender) ids.add(msg.sender);
      if (msg.receiver) ids.add(msg.receiver);
    }
  }
  return ids;
}

/**
 * Moves a lifeline horizontally, re-sorts lifelines by x, and adjusts
 * horizontal bounds of `origin === "generated"` fragments whose messages
 * involve lifelines.
 *
 * @param {object} model
 * @param {string} lifelineId
 * @param {number} newX
 * @returns {object}
 */
export function moveLifeline(model, lifelineId, newX) {
  const next = cloneModel(model);
  const target = next.lifelines.find((l) => l.id === lifelineId);
  if (!target) return next;

  target.x = clamp(Math.round(newX), MIN_LIFELINE_X);
  next.lifelines.sort((a, b) => a.x - b.x);

  const xByLifelineId = new Map(next.lifelines.map((l) => [l.id, l.x]));
  const messageById = new Map(next.messages.map((m) => [m.id, m]));

  for (const frag of next.fragments) {
    if (frag.origin !== "generated") continue;
    const participants = getFragmentParticipants(frag, messageById);
    if (!participants.has(lifelineId)) continue;

    const xs = [];
    for (const id of participants) {
      const x = xByLifelineId.get(id);
      if (x !== undefined) xs.push(x);
    }
    if (xs.length === 0) continue;

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    frag.x = clamp(minX - GENERATED_PADDING_X, MIN_FRAGMENT_XY);
    frag.width = Math.max(maxX - minX + GENERATED_PADDING_X * 2, MIN_FRAGMENT_WIDTH);
  }

  // Keep interaction references anchored to their participating lifelines
  if (Array.isArray(next.references)) {
    for (const ref of next.references) {
      if (!Array.isArray(ref.lifelineIds) || !ref.lifelineIds.includes(lifelineId)) continue;
      const xs = ref.lifelineIds.map((id) => xByLifelineId.get(id)).filter((v) => v !== undefined);
      if (xs.length === 0) continue;
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      ref.x = clamp(minX - GENERATED_PADDING_X, MIN_FRAGMENT_XY);
      ref.width = Math.max(maxX - minX + GENERATED_PADDING_X * 2, MIN_FRAGMENT_WIDTH);
    }
  }

  return next;
}

/**
 * Moves a message occurrence vertically without altering sender, receiver,
 * interaction, or id. Also expands generated combined-fragment vertical bounds
 * if needed so enclosed messages stay associated with their fragments.
 *
 * @param {object} model
 * @param {string} messageId
 * @param {number} newY
 * @returns {object}
 */
export function moveMessage(model, messageId, newY) {
  const next = cloneModel(model);
  const msg = next.messages.find((m) => m.id === messageId);
  if (!msg) return next;

  msg.y = clamp(Math.round(newY), MIN_MESSAGE_Y);

  // Keep generated fragments vertically enclosing their associated messages
  const messageById = new Map(next.messages.map((m) => [m.id, m]));
  for (const frag of next.fragments) {
    if (frag.origin !== "generated") continue;
    if (!Array.isArray(frag.messageIds) || !frag.messageIds.includes(messageId)) continue;

    const ys = frag.messageIds.map((id) => messageById.get(id)?.y).filter(Number.isFinite);
    if (ys.length === 0) continue;
    const minMsgY = Math.min(...ys);
    const maxMsgY = Math.max(...ys);
    const topPad = frag.guard || (Array.isArray(frag.operands) && frag.operands[0]?.guard) ? 44 : 32;
    const bottomPad = 24;

    const desiredTop = clamp(minMsgY - topPad, MIN_FRAGMENT_XY);
    const desiredBottom = maxMsgY + bottomPad;
    const curBottom = frag.y + frag.height;

    if (desiredTop < frag.y) {
      const newBottom = Math.max(curBottom, desiredBottom);
      frag.y = desiredTop;
      frag.height = Math.max(newBottom - frag.y, MIN_FRAGMENT_HEIGHT);
    } else if (desiredBottom > curBottom) {
      frag.height = Math.max(desiredBottom - frag.y, MIN_FRAGMENT_HEIGHT);
    }

    if (Array.isArray(frag.dividers)) {
      frag.dividers = frag.dividers.map((d) =>
        Math.max(frag.y + 28, Math.min(frag.y + frag.height - 14, d))
      );
    }
  }

  return next;
}

/**
 * Translates a combined fragment by (dx, dy), shifting any operand dividers along with it.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {number} dx
 * @param {number} dy
 * @returns {object}
 */
export function moveFragment(model, fragmentId, dx, dy) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  const prevY = frag.y;
  frag.x = clamp(Math.round(frag.x + dx), MIN_FRAGMENT_XY);
  frag.y = clamp(Math.round(frag.y + dy), MIN_FRAGMENT_XY);
  const actualDy = frag.y - prevY;

  if (actualDy !== 0 && Array.isArray(frag.dividers)) {
    frag.dividers = frag.dividers.map((d) => Math.round(d + actualDy));
  }
  return next;
}

/**
 * Resizes/repositions a combined fragment while enforcing minimum dimensions.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {{ x?: number, y?: number, width?: number, height?: number }} bounds
 * @returns {object}
 */
export function resizeFragment(model, fragmentId, bounds) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  if (bounds.x !== undefined) frag.x = clamp(Math.round(bounds.x), MIN_FRAGMENT_XY);
  if (bounds.y !== undefined) frag.y = clamp(Math.round(bounds.y), MIN_FRAGMENT_XY);
  if (bounds.width !== undefined) frag.width = Math.max(Math.round(bounds.width), MIN_FRAGMENT_WIDTH);
  if (bounds.height !== undefined) frag.height = Math.max(Math.round(bounds.height), MIN_FRAGMENT_HEIGHT);

  if (Array.isArray(frag.dividers)) {
    frag.dividers = frag.dividers.map((d) =>
      Math.max(frag.y + 28, Math.min(frag.y + frag.height - 14, Math.round(d)))
    );
  }

  return next;
}

/**
 * Creates a new user-drawn `ignore` or `consider` combined fragment.
 * Normalizes reverse-direction drag coordinates and enforces minimum dimensions.
 *
 * @param {object} model
 * @param {{ type: "ignore" | "consider", x1: number, y1: number, x2: number, y2: number }} spec
 * @returns {{ model: object, fragment: object }}
 */
export function createUserFragment(model, { type, x1, y1, x2, y2 }) {
  if (type !== "ignore" && type !== "consider") {
    throw new Error(`Invalid user fragment type "${type}". Must be "ignore" or "consider".`);
  }

  const next = cloneModel(model);
  const existingIds = new Set(next.fragments.map((f) => f.id));
  let counter = 1;
  while (existingIds.has(`frag_user_${type}_${counter}`)) {
    counter += 1;
  }

  const left = clamp(Math.round(Math.min(x1, x2)), MIN_FRAGMENT_XY);
  const top = clamp(Math.round(Math.min(y1, y2)), MIN_FRAGMENT_XY);
  const width = Math.max(Math.round(Math.abs(x2 - x1)), MIN_FRAGMENT_WIDTH);
  const height = Math.max(Math.round(Math.abs(y2 - y1)), MIN_FRAGMENT_HEIGHT);

  const fragment = {
    id: `frag_user_${type}_${counter}`,
    type,
    origin: "user",
    x: left,
    y: top,
    width,
    height,
    messageIds: [],
    interactions: [],
  };

  next.fragments.push(fragment);
  return { model: next, fragment };
}

/**
 * Adds an interaction name to a fragment's `interactions` list (both generated and user).
 * Ignores blank strings and prevents duplicates.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {string} interactionName
 * @returns {object}
 */
export function addFragmentInteraction(model, fragmentId, interactionName) {
  const trimmed = typeof interactionName === "string" ? interactionName.trim() : "";
  const next = cloneModel(model);
  if (!trimmed) return next;

  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  if (!Array.isArray(frag.interactions)) {
    frag.interactions = [];
  }
  if (!frag.interactions.includes(trimmed)) {
    frag.interactions.push(trimmed);
  }
  return next;
}

/**
 * Removes an interaction name from a fragment's `interactions` list.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {string} interactionName
 * @returns {object}
 */
export function removeFragmentInteraction(model, fragmentId, interactionName) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag || !Array.isArray(frag.interactions)) return next;

  frag.interactions = frag.interactions.filter((item) => item !== interactionName);
  return next;
}

/**
 * Deletes a fragment only if `origin === "user"`.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @returns {object}
 */
export function deleteUserFragment(model, fragmentId) {
  const next = cloneModel(model);
  next.fragments = next.fragments.filter(
    (f) => !(f.id === fragmentId && f.origin === "user")
  );
  return next;
}

const VALID_COMBINED_OPERATORS = new Set([
  "alt",
  "par",
  "loop",
  "opt",
  "break",
  "critical",
  "neg",
  "assert",
  "ignore",
  "consider",
  "strict",
  "seq",
]);

/**
 * Moves a combined fragment's operand divider line vertically.
 */
export function moveFragmentDivider(model, fragmentId, dividerIndex, newY) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  const operandCount = Array.isArray(frag.operands) ? frag.operands.length : 0;
  if (!Array.isArray(frag.dividers) || frag.dividers.length === 0) {
    if (operandCount > 1) {
      frag.dividers = [];
      for (let i = 1; i < operandCount; i += 1) {
        frag.dividers.push(Math.round(frag.y + 26 + ((frag.height - 28) * i) / operandCount));
      }
    } else {
      return next;
    }
  }
  if (dividerIndex < 0 || dividerIndex >= frag.dividers.length) return next;

  const minY = frag.y + 28;
  const maxY = frag.y + frag.height - 14;
  frag.dividers[dividerIndex] = Math.max(minY, Math.min(maxY, Math.round(newY)));
  return next;
}

/**
 * Creates a user-drawn combined fragment of any supported UML 2.5.1 operator.
 */
export function createCombinedFragment(
  model,
  { type = "opt", x1, y1, x2, y2, label, guard, operands, interactions = [] }
) {
  if (!VALID_COMBINED_OPERATORS.has(type)) {
    throw new Error(`Unsupported combined fragment operator "${type}".`);
  }

  const next = cloneModel(model);
  const existingIds = new Set(next.fragments.map((f) => f.id));
  let counter = 1;
  while (existingIds.has(`frag_user_${type}_${counter}`)) {
    counter += 1;
  }

  const left = clamp(Math.round(Math.min(x1, x2)), MIN_FRAGMENT_XY);
  const top = clamp(Math.round(Math.min(y1, y2)), MIN_FRAGMENT_XY);
  const width = Math.max(Math.round(Math.abs(x2 - x1)), MIN_FRAGMENT_WIDTH);
  const height = Math.max(Math.round(Math.abs(y2 - y1)), MIN_FRAGMENT_HEIGHT);

  let normalizedOperands = Array.isArray(operands) ? operands : undefined;
  let dividers;
  if (!normalizedOperands && (type === "alt" || type === "par")) {
    normalizedOperands =
      type === "alt" ? [{ guard: "cond1" }, { guard: "else" }] : [{ guard: "" }, { guard: "" }];
  }
  if (normalizedOperands && normalizedOperands.length > 1) {
    dividers = [];
    for (let i = 1; i < normalizedOperands.length; i += 1) {
      dividers.push(Math.round(top + 26 + ((height - 28) * i) / normalizedOperands.length));
    }
  }

  const fragment = {
    id: `frag_user_${type}_${counter}`,
    type,
    origin: "user",
    x: left,
    y: top,
    width,
    height,
    messageIds: [],
    interactions: Array.isArray(interactions) ? [...interactions] : [],
    ...(label ? { label } : {}),
    ...(guard ? { guard } : {}),
    ...(normalizedOperands ? { operands: normalizedOperands } : {}),
    ...(dividers ? { dividers } : {}),
  };

  next.fragments.push(fragment);
  return { model: next, fragment };
}

/**
 * Updates editable UML properties of a fragment (label, guard, operands/dividers, type).
 */
export function updateFragment(model, fragmentId, patch = {}) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  if (patch.type && VALID_COMBINED_OPERATORS.has(patch.type)) {
    frag.type = patch.type;
  }
  if (patch.label !== undefined) {
    const trimmed = String(patch.label).trim();
    if (trimmed) frag.label = trimmed;
    else delete frag.label;
  }
  if (patch.guard !== undefined) {
    const trimmed = String(patch.guard).trim();
    if (trimmed) frag.guard = trimmed;
    else delete frag.guard;
  }
  if (Array.isArray(patch.operands)) {
    frag.operands = patch.operands;
    if (patch.operands.length > 1) {
      const existing = Array.isArray(frag.dividers) ? frag.dividers : [];
      frag.dividers = [];
      for (let i = 1; i < patch.operands.length; i += 1) {
        const y = Number.isFinite(existing[i - 1])
          ? existing[i - 1]
          : Math.round(frag.y + 26 + ((frag.height - 28) * i) / patch.operands.length);
        frag.dividers.push(Math.max(frag.y + 28, Math.min(frag.y + frag.height - 14, y)));
      }
    } else {
      delete frag.dividers;
    }
  }

  return next;
}

/**
 * Adds a new lifeline to the right of existing lifelines.
 */
export function addLifeline(model, { id, label, role = "participant" }) {
  const next = cloneModel(model);
  const existingIds = new Set(next.lifelines.map((l) => l.id));
  let finalId = (id && String(id).trim()) || "";
  if (!finalId) {
    let idx = next.lifelines.length + 1;
    while (existingIds.has(`L${idx}`)) idx += 1;
    finalId = `L${idx}`;
  }
  if (existingIds.has(finalId)) {
    throw new Error(`Lifeline "${finalId}" already exists.`);
  }

  const maxX = next.lifelines.length > 0 ? Math.max(...next.lifelines.map((l) => l.x)) : -60;
  const lifeline = {
    id: finalId,
    x: maxX + 160,
    ...(label && String(label).trim() ? { label: String(label).trim() } : {}),
    ...(role && role !== "participant" ? { role } : {}),
  };
  next.lifelines.push(lifeline);
  next.lifelines.sort((a, b) => a.x - b.x);
  return { model: next, lifeline };
}

/**
 * Updates lifeline label or UML role.
 */
export function updateLifeline(model, lifelineId, patch = {}) {
  const next = cloneModel(model);
  const ll = next.lifelines.find((l) => l.id === lifelineId);
  if (!ll) return next;

  if (patch.label !== undefined) {
    const trimmed = String(patch.label).trim();
    if (trimmed) ll.label = trimmed;
    else delete ll.label;
  }
  if (patch.role !== undefined) {
    if (patch.role && patch.role !== "participant") ll.role = patch.role;
    else delete ll.role;
  }
  return next;
}

/**
 * Deletes a lifeline and any messages directly referencing it (except found/lost on other lifelines).
 */
export function deleteLifeline(model, lifelineId) {
  const next = cloneModel(model);
  next.lifelines = next.lifelines.filter((l) => l.id !== lifelineId);
  const removedMsgIds = new Set();
  next.messages = next.messages.filter((m) => {
    const keep = m.sender !== lifelineId && m.receiver !== lifelineId;
    if (!keep) removedMsgIds.add(m.id);
    return keep;
  });
  for (const frag of next.fragments) {
    if (Array.isArray(frag.messageIds)) {
      frag.messageIds = frag.messageIds.filter((id) => !removedMsgIds.has(id));
    }
    if (Array.isArray(frag.lifelineIds)) {
      frag.lifelineIds = frag.lifelineIds.filter((id) => id !== lifelineId);
    }
  }
  if (Array.isArray(next.activations)) {
    next.activations = next.activations.filter((a) => a.lifeline !== lifelineId);
  }
  return next;
}

/**
 * Adds a new UML message to the sequence diagram.
 */
export function addMessage(
  model,
  { id, interaction, label, sender = "", receiver = "", type = "synchronous", guard, y }
) {
  const next = cloneModel(model);
  const existingIds = new Set(next.messages.map((m) => m.id));
  let msgId = (id && String(id).trim()) || "";
  if (!msgId) {
    let idx = next.messages.length + 1;
    while (existingIds.has(`occ${idx}`)) idx += 1;
    msgId = `occ${idx}`;
  }

  const maxY = next.messages.length > 0 ? Math.max(...next.messages.map((m) => m.y)) : 80;
  const finalY = Number.isFinite(y) ? clamp(Math.round(y), MIN_MESSAGE_Y) : maxY + 56;
  const finalInteraction =
    (interaction && String(interaction).trim()) ||
    (label && String(label).trim()) ||
    `m${next.messages.length + 1}`;

  const message = {
    id: msgId,
    interaction: finalInteraction,
    sender: type === "found" ? "" : sender,
    receiver: type === "lost" ? "" : type === "self" ? sender : receiver,
    y: finalY,
    type,
    ...(label && String(label).trim() ? { label: String(label).trim() } : {}),
    ...(guard && String(guard).trim() ? { guard: String(guard).trim() } : {}),
  };

  next.messages.push(message);
  return { model: next, message };
}

/**
 * Updates an existing UML message's properties (type, sender, receiver, label, interaction, guard).
 */
export function updateMessage(model, messageId, patch = {}) {
  const next = cloneModel(model);
  const msg = next.messages.find((m) => m.id === messageId);
  if (!msg) return next;

  if (patch.type !== undefined) msg.type = patch.type;
  if (patch.interaction !== undefined && String(patch.interaction).trim()) {
    msg.interaction = String(patch.interaction).trim();
  }
  if (patch.label !== undefined) {
    const trimmed = String(patch.label).trim();
    if (trimmed) msg.label = trimmed;
    else delete msg.label;
  }
  if (patch.guard !== undefined) {
    const trimmed = String(patch.guard).trim();
    if (trimmed) msg.guard = trimmed;
    else delete msg.guard;
  }
  if (patch.sender !== undefined) msg.sender = patch.sender;
  if (patch.receiver !== undefined) msg.receiver = patch.receiver;
  if (msg.type === "found") msg.sender = "";
  if (msg.type === "lost") msg.receiver = "";
  if (msg.type === "self" && msg.sender) msg.receiver = msg.sender;

  return next;
}

/**
 * Deletes a message and cleans up references to it inside fragments/activations.
 */
export function deleteMessage(model, messageId) {
  const next = cloneModel(model);
  next.messages = next.messages.filter((m) => m.id !== messageId);
  for (const frag of next.fragments) {
    if (Array.isArray(frag.messageIds)) {
      frag.messageIds = frag.messageIds.filter((id) => id !== messageId);
    }
  }
  if (Array.isArray(next.activations)) {
    next.activations = next.activations.filter(
      (a) => a.startMessageId !== messageId && a.endMessageId !== messageId
    );
  }
  return next;
}

/**
 * Adds a UML Interaction Reference (`ref`) block.
 */
export function addReference(model, { label = "InteractionUse", x1, y1, x2, y2, lifelineIds }) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) next.references = [];
  const existingIds = new Set(next.references.map((r) => r.id));
  let idx = 1;
  while (existingIds.has(`ref_${idx}`)) idx += 1;

  const left = clamp(Math.round(Math.min(x1, x2)), MIN_FRAGMENT_XY);
  const top = clamp(Math.round(Math.min(y1, y2)), MIN_FRAGMENT_XY);
  const width = Math.max(Math.round(Math.abs(x2 - x1)), 120);
  const height = Math.max(Math.round(Math.abs(y2 - y1)), 52);

  const reference = {
    id: `ref_${idx}`,
    label: String(label).trim() || "InteractionUse",
    x: left,
    y: top,
    width,
    height,
    ...(Array.isArray(lifelineIds) && lifelineIds.length > 0 ? { lifelineIds: [...lifelineIds] } : {}),
  };

  next.references.push(reference);
  return { model: next, reference };
}

export function moveReference(model, refId, dx, dy) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  const ref = next.references.find((r) => r.id === refId);
  if (!ref) return next;
  ref.x = clamp(Math.round(ref.x + dx), MIN_FRAGMENT_XY);
  ref.y = clamp(Math.round(ref.y + dy), MIN_FRAGMENT_XY);
  return next;
}

export function resizeReference(model, refId, bounds) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  const ref = next.references.find((r) => r.id === refId);
  if (!ref) return next;
  if (bounds.width !== undefined) ref.width = Math.max(Math.round(bounds.width), 100);
  if (bounds.height !== undefined) ref.height = Math.max(Math.round(bounds.height), 44);
  return next;
}

export function updateReference(model, refId, patch = {}) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  const ref = next.references.find((r) => r.id === refId);
  if (!ref) return next;
  if (patch.label !== undefined && String(patch.label).trim()) {
    ref.label = String(patch.label).trim();
  }
  return next;
}

export function deleteReference(model, refId) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  next.references = next.references.filter((r) => r.id !== refId);
  return next;
}

export function moveNote(model, noteId, dx, dy) {
  const next = cloneModel(model);
  if (!Array.isArray(next.notes)) return next;
  const note = next.notes.find((n) => n.id === noteId);
  if (!note) return next;
  note.x = clamp(Math.round(note.x + dx), MIN_FRAGMENT_XY);
  note.y = clamp(Math.round(note.y + dy), MIN_FRAGMENT_XY);
  return next;
}
