/**
 * Cost evaluation for lifeline orderings in sequence diagrams.
 */

export const DEFAULT_WEIGHTS = {
  fragmentWidth: 2,
  messageLength: 1,
  unwantedLifelines: 5,
};

/**
 * Collects all lifeline IDs participating in a fragment.
 * Uses senders/receivers of `fragment.messageIds` plus any explicit `fragment.lifelineIds`.
 *
 * @param {object} fragment
 * @param {Map<string, object>} messageById
 * @returns {Set<string>}
 */
export function extractFragmentLifelines(fragment, messageById) {
  const lifelines = new Set();

  if (Array.isArray(fragment.lifelineIds)) {
    for (const id of fragment.lifelineIds) {
      if (id) lifelines.add(id);
    }
  }

  if (Array.isArray(fragment.messageIds)) {
    for (const msgId of fragment.messageIds) {
      const msg = messageById.get(msgId);
      if (!msg) continue;
      if (msg.sender) lifelines.add(msg.sender);
      if (msg.receiver) lifelines.add(msg.receiver);
    }
  }

  return lifelines;
}

/**
 * Evaluates the layout cost of a given lifeline ordering.
 *
 * Cost = w1 * fragmentWidth + w2 * messageLength + w3 * unwantedLifelines
 *
 * @param {string[]} order - Ordered list of lifeline IDs.
 * @param {Array<object>} messages - Message occurrences with `id`, `sender`, `receiver`.
 * @param {Array<object>} fragments - Combined fragments with `messageIds` / `lifelineIds`.
 * @param {object} [weights] - Weight overrides.
 * @returns {{ total: number, fragmentWidth: number, messageLength: number, unwantedLifelines: number }}
 */
export function evaluateOrderingCost(order, messages, fragments, weights = DEFAULT_WEIGHTS) {
  const w = { ...DEFAULT_WEIGHTS, ...weights };
  const pos = new Map();
  for (let i = 0; i < order.length; i += 1) {
    pos.set(order[i], i);
  }

  const messageById = new Map();
  let messageLength = 0;
  for (const msg of messages) {
    messageById.set(msg.id, msg);
    const sPos = pos.get(msg.sender);
    const rPos = pos.get(msg.receiver);
    if (sPos !== undefined && rPos !== undefined) {
      messageLength += Math.abs(sPos - rPos);
    }
  }

  let fragmentWidth = 0;
  let unwantedLifelines = 0;

  for (const frag of fragments) {
    const participants = extractFragmentLifelines(frag, messageById);
    const indices = [];
    for (const id of participants) {
      const p = pos.get(id);
      if (p !== undefined) indices.push(p);
    }

    if (indices.length < 2) continue;

    let minIdx = indices[0];
    let maxIdx = indices[0];
    for (let i = 1; i < indices.length; i += 1) {
      if (indices[i] < minIdx) minIdx = indices[i];
      if (indices[i] > maxIdx) maxIdx = indices[i];
    }

    const span = maxIdx - minIdx;
    fragmentWidth += span;
    unwantedLifelines += (span + 1) - indices.length;
  }

  const total =
    w.fragmentWidth * fragmentWidth +
    w.messageLength * messageLength +
    w.unwantedLifelines * unwantedLifelines;

  return {
    total,
    fragmentWidth,
    messageLength,
    unwantedLifelines,
  };
}
