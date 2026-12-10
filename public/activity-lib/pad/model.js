/*
 * model.js — the Diagram Model: the public, renderer-independent data format.
 *
 * The renderer draws exactly what a model says. Another group can therefore
 * build a model itself (with its own coordinates and edge routes) and call
 * renderActivityDiagram(model) without using our parser or layout.
 *
 * Diagram Model (all coordinates in SVG user units; node and note x/y = center,
 * region and partition x/y = top-left corner):
 *
 * {
 *   version: 1,
 *   width, height,                                   // optional; computed when missing
 *   nodes: [{
 *     id, kind,                                      // kind: see AD.symbols.kinds()
 *     label, x, y, w?, h?,                           // w/h default to the symbol's own size
 *     type?, state?,                                 // object nodes: "name : type", "[state]"
 *     keyword?,                                      // extra «keyword» line
 *     joinSpec?,                                     // join: {joinSpec = ...}
 *     orientation?: 'horizontal'|'vertical',         // fork / join bars
 *     lane?,                                         // partition id (informational)
 *     pins?: [{ id, name, type?, dir: 'in'|'out', side?: 'left'|'right'|'top'|'bottom',
 *               offset?, role?: 'exception'|'value' }]
 *   }],
 *   edges: [{
 *     id, kind: 'control'|'object'|'interrupt'|'exception',
 *     source, target,                                // node id or region id (structured node)
 *     sourcePin?, targetPin?,                        // pin ids on those nodes/regions
 *     guard?,                                        // "[x > 0]" — drawn at the source end
 *     constraint?,                                   // e.g. loop bounds, drawn opposite the guard
 *     label?,                                        // exception type, interrupt name, ...
 *     points?: [[x, y], ...],                        // full polyline incl. both endpoints, or
 *     waypoints?: [[x, y], ...],                     // interior bends only (endpoints computed)
 *     lightning?: [x, y]                             // where an interrupt edge leaves its region
 *   }],
 *   regions: [{ id, kind: 'interruptible'|'structured', label?, x, y, w, h, members?, pins? }],
 *   partitions: [{ id, label, x, y, w, h, headerH, parent? }],
 *   notes: [{ id, text, x, y, w?, h?, attachTo? }]
 * }
 */
(function (root) {
  'use strict';
  const AD = (root.PrettyAD = root.PrettyAD || {});

  const EDGE_KINDS = ['control', 'object', 'interrupt', 'exception'];
  const REGION_KINDS = ['interruptible', 'structured'];
  const PIN_SIDES = ['left', 'right', 'top', 'bottom'];

  function emptyModel() {
    return { version: 1, nodes: [], edges: [], regions: [], partitions: [], notes: [], warnings: [] };
  }

  const finite = (v) => typeof v === 'number' && Number.isFinite(v);

  /**
   * Check a model before rendering. Returns a list of human-readable problems
   * (empty when valid). With {positioned:true} coordinates are required.
   */
  function validateModel(model, options = {}) {
    const errors = [];
    const positioned = options.positioned !== false;
    if (!model || typeof model !== 'object') return ['The diagram model must be an object'];
    for (const key of ['nodes', 'edges']) {
      if (!Array.isArray(model[key])) errors.push(`model.${key} must be an array`);
    }
    if (errors.length) return errors;
    const ids = new Map();
    const pinOwners = new Map();
    const claim = (id, what) => {
      if (typeof id !== 'string' || !id) { errors.push(`${what} has no id`); return; }
      if (ids.has(id)) errors.push(`Duplicate id "${id}"`);
      ids.set(id, what);
    };
    const kinds = new Set(AD.symbols.kinds());
    for (const n of model.nodes) {
      claim(n.id, 'node');
      if (!kinds.has(n.kind)) errors.push(`Node ${n.id}: unknown kind "${n.kind}" (known: ${[...kinds].join(', ')})`);
      if (positioned && (!finite(n.x) || !finite(n.y))) errors.push(`Node ${n.id}: x and y must be numbers`);
      for (const p of n.pins || []) {
        if (!p.id) errors.push(`Node ${n.id}: every pin needs an id`);
        else pinOwners.set(p.id, n.id);
        if (!['in', 'out'].includes(p.dir)) errors.push(`Pin ${p.id}: dir must be "in" or "out"`);
        if (p.side && !PIN_SIDES.includes(p.side)) errors.push(`Pin ${p.id}: side must be one of ${PIN_SIDES.join(', ')}`);
      }
    }
    for (const r of model.regions || []) {
      claim(r.id, 'region');
      if (!REGION_KINDS.includes(r.kind)) errors.push(`Region ${r.id}: kind must be one of ${REGION_KINDS.join(', ')}`);
      if (positioned && ![r.x, r.y, r.w, r.h].every(finite)) errors.push(`Region ${r.id}: x, y, w, h must be numbers`);
      for (const p of r.pins || []) pinOwners.set(p.id, r.id);
    }
    for (const p of model.partitions || []) {
      claim(p.id, 'partition');
      if (positioned && ![p.x, p.y, p.w, p.h].every(finite)) errors.push(`Partition ${p.id}: x, y, w, h must be numbers`);
    }
    for (const n of model.notes || []) {
      claim(n.id, 'note');
      if (positioned && (!finite(n.x) || !finite(n.y))) errors.push(`Note ${n.id}: x and y must be numbers`);
      if (n.attachTo && !ids.has(n.attachTo) && !model.nodes.some((v) => v.id === n.attachTo)) errors.push(`Note ${n.id}: attachTo "${n.attachTo}" does not exist`);
    }
    const endpoint = (id) => ids.get(id) === 'node' || ids.get(id) === 'region';
    for (const e of model.edges) {
      claim(e.id, 'edge');
      if (!EDGE_KINDS.includes(e.kind)) errors.push(`Edge ${e.id}: kind must be one of ${EDGE_KINDS.join(', ')}`);
      if (!endpoint(e.source)) errors.push(`Edge ${e.id}: source "${e.source}" is not a node or region`);
      if (!endpoint(e.target)) errors.push(`Edge ${e.id}: target "${e.target}" is not a node or region`);
      if (e.sourcePin && pinOwners.get(e.sourcePin) !== e.source) errors.push(`Edge ${e.id}: sourcePin "${e.sourcePin}" is not a pin of ${e.source}`);
      if (e.targetPin && pinOwners.get(e.targetPin) !== e.target) errors.push(`Edge ${e.id}: targetPin "${e.targetPin}" is not a pin of ${e.target}`);
      for (const key of ['points', 'waypoints']) {
        if (e[key] != null && (!Array.isArray(e[key]) || e[key].some((p) => !Array.isArray(p) || !finite(p[0]) || !finite(p[1])))) {
          errors.push(`Edge ${e.id}: ${key} must be a list of [x, y] number pairs`);
        }
      }
      if (e.points && e.points.length < 2) errors.push(`Edge ${e.id}: points needs at least two points`);
    }
    return errors;
  }

  AD.model = { emptyModel, validateModel, EDGE_KINDS, REGION_KINDS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
