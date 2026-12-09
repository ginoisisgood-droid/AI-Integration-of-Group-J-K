import { DEFAULT_WEIGHTS, evaluateOrderingCost, extractFragmentLifelines } from "./cost.js";
import { optimizeLifelineOrder } from "./ordering.js";

export { DEFAULT_WEIGHTS, evaluateOrderingCost, optimizeLifelineOrder };

export const DEFAULT_LAYOUT_CONFIG = {
  startX: 100,
  lifelineSpacing: 160,
  startY: 120,
  messageSpacing: 60,
  fragmentPaddingX: 40,
  fragmentPaddingTop: 32,
  fragmentPaddingBottom: 24,
  nestedStep: 12,
  exhaustiveLimit: 7,
  weights: DEFAULT_WEIGHTS,
};

function normalizeLifelines(rawLifelines = []) {
  return rawLifelines.map((entry) =>
    typeof entry === "string"
      ? { id: entry }
      : {
          id: entry.id,
          ...(entry.label !== undefined ? { label: entry.label } : {}),
          ...(entry.role !== undefined ? { role: entry.role } : {}),
          ...(entry.headerWidth !== undefined ? { headerWidth: entry.headerWidth } : {}),
        }
  );
}

function isProperSuperset(supersetIds, subsetIds) {
  if (supersetIds.size <= subsetIds.size || subsetIds.size === 0) return false;
  for (const id of subsetIds) {
    if (!supersetIds.has(id)) return false;
  }
  return true;
}

/**
 * Computes initial coordinates for lifelines, messages, and combined fragments
 * from a logical sequence diagram description without mutating the input.
 *
 * @param {object} rawDiagram
 * @param {object} [userConfig]
 * @returns {object} LayoutModel
 */
export function computeInitialLayout(rawDiagram, userConfig = {}) {
  const config = {
    ...DEFAULT_LAYOUT_CONFIG,
    ...userConfig,
    weights: { ...DEFAULT_LAYOUT_CONFIG.weights, ...(userConfig.weights || {}) },
  };

  const normalizedLifelines = normalizeLifelines(rawDiagram?.lifelines || []);
  const lifelineById = new Map(normalizedLifelines.map((l) => [l.id, l]));
  const lifelineIds = normalizedLifelines.map((l) => l.id);

  const rawMessages = Array.isArray(rawDiagram?.messages) ? rawDiagram.messages : [];
  const rawFragments = Array.isArray(rawDiagram?.fragments) ? rawDiagram.fragments : [];

  if (userConfig.startX === undefined && rawMessages.some((m) => m.type === "found" || (!m.sender && m.receiver))) {
    config.startX = Math.max(config.startX, 145);
  }

  // 1. Optimize lifeline ordering
  const { order, cost, method } = optimizeLifelineOrder(lifelineIds, rawMessages, rawFragments, {
    exhaustiveLimit: config.exhaustiveLimit,
    weights: config.weights,
  });

  // 2. Assign X coordinates to lifelines
  const xByLifelineId = new Map();
  const lifelines = order.map((id, idx) => {
    const x = config.startX + idx * config.lifelineSpacing;
    xByLifelineId.set(id, x);
    const meta = lifelineById.get(id) || { id };
    return {
      ...meta,
      x,
    };
  });

  // 3. Assign Y coordinates to message occurrences
  const messageById = new Map();
  let curY = config.startY;
  const messages = rawMessages.map((msg, idx) => {
    if (idx > 0) {
      const prev = rawMessages[idx - 1];
      const prevIsSelf =
        prev.type === "self" || (prev.sender && prev.sender === prev.receiver);
      const startsNewGuardedFrag = rawFragments.some(
        (f) =>
          (Boolean(f.guard) || (Array.isArray(f.operands) && Boolean(f.operands[0]?.guard))) &&
          Array.isArray(f.messageIds) &&
          f.messageIds.includes(msg.id) &&
          !f.messageIds.includes(prev.id)
      );
      const prevEndsDifferentFrag = rawFragments.some(
        (f) =>
          Array.isArray(f.messageIds) &&
          f.messageIds.includes(prev.id) &&
          !f.messageIds.includes(msg.id)
      );
      let step = prevIsSelf ? Math.max(config.messageSpacing, 72) : config.messageSpacing;
      if (startsNewGuardedFrag && prevEndsDifferentFrag) {
        step += 24;
      }
      curY += step;
    }
    const positioned = {
      id: msg.id,
      interaction: msg.interaction,
      sender: msg.sender ?? "",
      receiver: msg.receiver ?? "",
      y: curY,
      ...(msg.type !== undefined ? { type: msg.type } : {}),
      ...(msg.label !== undefined ? { label: msg.label } : {}),
      ...(msg.guard !== undefined ? { guard: msg.guard } : {}),
      ...(msg.side !== undefined ? { side: msg.side } : {}),
    };
    messageById.set(positioned.id, positioned);
    return positioned;
  });

  // 4. Compute initial bounding boxes for combined fragments
  const msgSetByFragIndex = rawFragments.map((frag) => new Set(frag.messageIds || []));

  const boxByFragIndex = rawFragments.map((frag) => {
    const participantIds = extractFragmentLifelines(frag, messageById);
    const xs = [];
    for (const id of participantIds) {
      const x = xByLifelineId.get(id);
      if (x !== undefined) xs.push(x);
    }

    const minX = xs.length > 0 ? Math.min(...xs) : config.startX;
    const maxX = xs.length > 0 ? Math.max(...xs) : minX;

    const ys = [];
    if (Array.isArray(frag.messageIds)) {
      for (const msgId of frag.messageIds) {
        const msg = messageById.get(msgId);
        if (msg) ys.push(msg.y);
      }
    }

    const minY = ys.length > 0 ? Math.min(...ys) : config.startY;
    const maxY = ys.length > 0 ? Math.max(...ys) : minY;

    const hasGuardAtTop =
      Boolean(frag.guard) ||
      (Array.isArray(frag.operands) && Boolean(frag.operands[0]?.guard));
    const padTop = hasGuardAtTop ? Math.max(config.fragmentPaddingTop, 48) : config.fragmentPaddingTop;

    const x = minX - config.fragmentPaddingX;
    const y = minY - padTop;
    const width = Math.max(maxX - minX, 0) + config.fragmentPaddingX * 2;
    const height = Math.max(maxY - minY, 0) + padTop + config.fragmentPaddingBottom;

    return {
      left: x,
      top: y,
      right: x + width,
      bottom: y + height,
    };
  });

  // 5. Expand outer boxes around nested inner boxes (bottom-up by message count)
  const indicesBySize = rawFragments
    .map((_, idx) => idx)
    .sort((a, b) => msgSetByFragIndex[a].size - msgSetByFragIndex[b].size);

  for (const outerIdx of indicesBySize) {
    const outerMsgs = msgSetByFragIndex[outerIdx];
    const outerBox = boxByFragIndex[outerIdx];
    for (const innerIdx of indicesBySize) {
      if (outerIdx === innerIdx) continue;
      const innerMsgs = msgSetByFragIndex[innerIdx];
      if (isProperSuperset(outerMsgs, innerMsgs)) {
        const innerBox = boxByFragIndex[innerIdx];
        outerBox.left = Math.min(outerBox.left, innerBox.left - config.nestedStep);
        outerBox.top = Math.min(outerBox.top, innerBox.top - config.nestedStep);
        outerBox.right = Math.max(outerBox.right, innerBox.right + config.nestedStep);
        outerBox.bottom = Math.max(outerBox.bottom, innerBox.bottom + config.nestedStep);
      }
    }
  }

  const fragments = rawFragments.map((frag, idx) => {
    const box = boxByFragIndex[idx];
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const operands = Array.isArray(frag.operands)
      ? frag.operands.map((op) => ({
          ...(op.guard !== undefined ? { guard: op.guard } : {}),
          ...(Array.isArray(op.messageIds) ? { messageIds: [...op.messageIds] } : {}),
          ...(Number.isFinite(op.dividerY) ? { dividerY: op.dividerY } : {}),
        }))
      : undefined;

    let dividers = Array.isArray(frag.dividers) ? [...frag.dividers] : undefined;
    if (!dividers && operands && operands.length > 1) {
      dividers = [];
      for (let i = 1; i < operands.length; i += 1) {
        if (Number.isFinite(operands[i].dividerY)) {
          dividers.push(operands[i].dividerY);
          continue;
        }
        const prevYs = (operands[i - 1].messageIds || [])
          .map((id) => messageById.get(id)?.y)
          .filter(Number.isFinite);
        const currYs = (operands[i].messageIds || [])
          .map((id) => messageById.get(id)?.y)
          .filter(Number.isFinite);
        if (prevYs.length > 0 && currYs.length > 0) {
          dividers.push(Math.round((Math.max(...prevYs) + Math.min(...currYs)) / 2));
        } else {
          dividers.push(Math.round(box.top + 26 + ((height - 28) * i) / operands.length));
        }
      }
    }

    return {
      id: frag.id,
      type: frag.type,
      origin: frag.origin || "generated",
      x: box.left,
      y: box.top,
      width,
      height,
      messageIds: Array.isArray(frag.messageIds) ? [...frag.messageIds] : [],
      interactions: Array.isArray(frag.interactions) ? [...frag.interactions] : [],
      ...(Array.isArray(frag.lifelineIds) && frag.lifelineIds.length > 0
        ? { lifelineIds: [...frag.lifelineIds] }
        : {}),
      ...(frag.label !== undefined ? { label: frag.label } : {}),
      ...(frag.guard !== undefined ? { guard: frag.guard } : {}),
      ...(frag.headerNote !== undefined ? { headerNote: frag.headerNote } : {}),
      ...(operands ? { operands } : {}),
      ...(dividers ? { dividers } : {}),
    };
  });

  // 6. Optional UML Interaction References (`ref`)
  const rawReferences = Array.isArray(rawDiagram?.references) ? rawDiagram.references : [];
  const lastMsgY = messages.length > 0 ? messages[messages.length - 1].y : config.startY;
  const references = rawReferences.map((ref, idx) => {
    const refLifelines =
      Array.isArray(ref.lifelineIds) && ref.lifelineIds.length > 0
        ? ref.lifelineIds
        : lifelineIds;
    const xs = refLifelines.map((id) => xByLifelineId.get(id)).filter(Number.isFinite);
    const minX = xs.length > 0 ? Math.min(...xs) : config.startX;
    const maxX = xs.length > 0 ? Math.max(...xs) : minX + 160;
    const afterMsg = ref.afterMessageId ? messageById.get(ref.afterMessageId) : null;
    const y = Number.isFinite(ref.y)
      ? ref.y
      : afterMsg
        ? afterMsg.y + 24
        : lastMsgY + 34 + idx * 70;
    return {
      id: ref.id || `ref_${idx + 1}`,
      label: ref.label || ref.target || "InteractionUse",
      x: Number.isFinite(ref.x) ? ref.x : Math.max(20, minX - config.fragmentPaddingX),
      y,
      width: Number.isFinite(ref.width)
        ? ref.width
        : Math.max(160, maxX - minX + config.fragmentPaddingX * 2),
      height: Number.isFinite(ref.height) ? ref.height : 56,
      ...(Array.isArray(ref.lifelineIds) ? { lifelineIds: [...ref.lifelineIds] } : {}),
    };
  });

  // 7. Optional explicit Activations & Notes
  const activations = Array.isArray(rawDiagram?.activations)
    ? rawDiagram.activations.map((a, idx) => ({
        id: a.id || `act_${idx + 1}`,
        lifeline: a.lifeline,
        ...(a.startMessageId !== undefined ? { startMessageId: a.startMessageId } : {}),
        ...(a.endMessageId !== undefined ? { endMessageId: a.endMessageId } : {}),
        ...(Number.isFinite(a.startY) ? { startY: a.startY } : {}),
        ...(Number.isFinite(a.endY) ? { endY: a.endY } : {}),
        level: Number.isFinite(a.level) ? a.level : 0,
      }))
    : [];

  const notes = Array.isArray(rawDiagram?.notes)
    ? rawDiagram.notes.map((n, idx) => {
        const targetX = n.targetLifeline ? xByLifelineId.get(n.targetLifeline) : undefined;
        const afterMsg = n.afterMessageId ? messageById.get(n.afterMessageId) : null;
        return {
          id: n.id || `note_${idx + 1}`,
          text: n.text || "",
          x: Number.isFinite(n.x)
            ? n.x
            : targetX !== undefined
              ? targetX + 18
              : config.startX,
          y: Number.isFinite(n.y)
            ? n.y
            : afterMsg
              ? afterMsg.y + 18
              : lastMsgY + 34 + idx * 60,
          width: Number.isFinite(n.width) ? n.width : 170,
          height: Number.isFinite(n.height) ? n.height : 52,
          ...(n.targetLifeline ? { targetLifeline: n.targetLifeline } : {}),
        };
      })
    : [];

  return {
    diagramId: rawDiagram?.diagramId || "untitled",
    ...(rawDiagram?.title !== undefined ? { title: rawDiagram.title } : {}),
    ...(rawDiagram?.showFrame !== undefined ? { showFrame: rawDiagram.showFrame } : {}),
    lifelines,
    messages,
    fragments,
    ...(references.length > 0 ? { references } : {}),
    ...(activations.length > 0 ? { activations } : {}),
    ...(notes.length > 0 ? { notes } : {}),
    layoutMeta: {
      orderingMethod: method,
      cost,
    },
  };
}
