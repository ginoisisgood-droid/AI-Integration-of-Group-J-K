/*
 * layout.js — gives a semantic Diagram Model coordinates.
 *
 *   layoutDiagram(model) -> new model with x/y/w/h on nodes, regions,
 *                           partitions and notes, and points on edges.
 *
 * This is a simple structured layout (top-to-bottom, branches side by side),
 * deliberately not an optimising graph-layout algorithm. It follows the
 * builder's layoutTree. Models without a layoutTree get a basic rank layout.
 * Models that already carry coordinates are only completed (sizes, routes).
 */
(function (root) {
  'use strict';
  const AD = (root.PrettyAD = root.PrettyAD || {});
  const { measureNode, nodeExtent, measureNote } = AD.symbols;
  const { textWidth } = AD.text;
  const G = AD.geometry;

  const GAP = 40;          // vertical distance between consecutive elements
  const COL = 48;          // horizontal distance between branch columns
  const GUARD_ROOM = 12;   // extra room under a decision for guard labels
  const REGION_PAD = 18;   // padding inside interruptible / structured regions
  const KEYWORD_ROOM = 16; // «structured» keyword line
  const LOOP_GUTTER = 36;  // room beside a loop for its return / exit edges
  const LANE_PAD = 40;     // horizontal padding inside a swimlane
  const LANE_MIN = 170;
  const HEADER = 30;       // height of one partition header row
  const MARGIN = 24;

  const clone = (v) => JSON.parse(JSON.stringify(v));

  // ---------------- fragments ----------------
  function makeLayout(model) {
    const nodes = new Map(model.nodes.map((n) => [n.id, n]));
    const regions = new Map(model.regions.map((r) => [r.id, r]));
    const points = new Map(); // bypass placeholders
    const extentOf = (n) => nodeExtent(n);

    const frag = () => ({ ids: [], regs: [], pts: [], l: Infinity, r: -Infinity, t: Infinity, b: -Infinity, inX: 0, outX: 0 });

    function shift(f, dx, dy) {
      for (const id of f.ids) { const n = nodes.get(id); n.x += dx; n.y += dy; }
      for (const id of f.regs) { const r = regions.get(id); r.x += dx; r.y += dy; }
      for (const k of f.pts) { const p = points.get(k); p.x += dx; p.y += dy; }
      f.l += dx; f.r += dx; f.t += dy; f.b += dy; f.inX += dx; f.outX += dx;
      return f;
    }

    function union(parts, inX, outX) {
      const f = frag();
      for (const p of parts) {
        f.ids.push(...p.ids); f.regs.push(...p.regs); f.pts.push(...p.pts);
        f.l = Math.min(f.l, p.l); f.r = Math.max(f.r, p.r); f.t = Math.min(f.t, p.t); f.b = Math.max(f.b, p.b);
      }
      f.inX = inX; f.outX = outX;
      return f;
    }

    function leaf(id) {
      const n = nodes.get(id);
      n.x = 0; n.y = 0;
      const e = extentOf(n);
      return { ids: [id], regs: [], pts: [], l: -e.l, r: e.r, t: -e.t, b: e.b, inX: 0, outX: 0 };
    }

    function edgesFrom(id) { return model.edges.filter((e) => e.source === id); }
    function guardHasConstraint(id) { return edgesFrom(id).some((e) => e.constraint); }

    function lay(tree) {
      switch (tree.t) {
        case 'node': return leaf(tree.id);
        case 'empty': { const f = frag(); f.l = f.r = f.t = f.b = 0; return f; }
        case 'seq': {
          let cur = null;
          for (const item of tree.items) {
            const f = lay(item);
            if (!cur) { cur = f; continue; }
            shift(f, cur.outX - f.inX, cur.b + GAP - f.t);
            cur = union([cur, f], cur.inX, f.outX);
          }
          return cur;
        }
        case 'branch': return layBranch(tree);
        case 'loop': return layLoop(tree);
        case 'events': return layEvents(tree);
        case 'catch': return layCatch(tree);
        case 'region': return layRegion(tree);
        default: throw new Error('Unknown layout tree node ' + tree.t);
      }
    }

    function layBranch(tree) {
      const head = nodes.get(tree.head);
      const isBar = head.kind === 'fork';
      const cols = tree.branches.map((b, i) => {
        if (b) return lay(b);
        const key = `${tree.head}#${i}`;
        points.set(key, { x: 0, y: 0 });
        const f = frag();
        f.pts.push(key); f.l = -12; f.r = 12; f.t = 0; f.b = 0;
        return f;
      });
      const hf = leaf(tree.head);
      const top = hf.b + GAP + (isBar ? 0 : GUARD_ROOM);
      let cursor = 0;
      for (const c of cols) { shift(c, cursor - c.l, top - (c.t === Infinity ? top : c.t)); cursor = c.r + COL; }
      const first = cols[0].inX, last = cols[cols.length - 1].inX;
      const cx = (first + last) / 2;
      if (isBar) head.w = Math.max(70, last - first + 48);
      const headFrag = leaf(tree.head); // re-measure after resizing
      shift(headFrag, cx, 0);
      // guard labels above the horizontal segments must fit between columns
      let parts = [headFrag, ...cols];
      let outX = cx;
      if (tree.tail) {
        const tail = nodes.get(tree.tail);
        if (tail.kind === 'join') tail.w = Math.max(70, last - first + 48);
        const bottom = Math.max(...cols.map((c) => c.b));
        const tf = leaf(tree.tail);
        shift(tf, cx, bottom + GAP - tf.t);
        parts.push(tf);
      }
      return union(parts, cx, outX);
    }

    function layLoop(tree) {
      const mf = leaf(tree.merge);
      const df = leaf(tree.decision);
      shift(df, 0, mf.b + GAP - df.t);
      const body = lay(tree.body);
      shift(body, -body.inX, df.b + GAP + GUARD_ROOM + (guardHasConstraint(tree.decision) ? 14 : 0) - body.t);
      const f = union([mf, df, body], 0, 0);
      const guard = edgesFrom(tree.decision).find((e) => e.target !== tree.merge && e.guard);
      const gw = guard ? textWidth(guard.guard, AD.STYLE.labelSize) + 16 : 0;
      const cw = guard && guard.constraint ? textWidth(guard.constraint, AD.STYLE.labelSize) + 16 : 0;
      f.l -= LOOP_GUTTER;
      f.r = Math.max(f.r + LOOP_GUTTER, gw, cw);
      f.b += 18;
      return f;
    }

    function boxAround(f, pad, keyword) {
      return { x: f.l - pad, y: f.t - pad - (keyword ? KEYWORD_ROOM : 0), w: f.r - f.l + 2 * pad, h: f.b - f.t + 2 * pad + (keyword ? KEYWORD_ROOM : 0) };
    }

    function layRegion(tree) {
      const body = lay(tree.body);
      const r = regions.get(tree.region);
      Object.assign(r, boxAround(body, REGION_PAD, true));
      for (const p of r.pins || []) if (p.offset === 'top' || p.topAligned) { p.topAligned = true; p.offset = -r.h / 2 + 44; }
      const f = union([body], body.inX, body.outX);
      f.regs.push(r.id);
      f.l = r.x - (r.pins && r.pins.length ? AD.STYLE.pinSize : 0); f.r = r.x + r.w; f.t = r.y; f.b = r.y + r.h;
      return f;
    }

    function layEvents(tree) {
      const body = lay(tree.body);
      const parts = [body];
      let cursor = body.r + COL;
      const placed = [];
      for (const tr of tree.triggers) {
        const af = leaf(tr.accept);
        shift(af, cursor - af.l, body.t - af.t);
        cursor = af.r + COL;
        parts.push(af);
        placed.push({ tr, af });
      }
      let bottom = Math.max(...parts.map((p) => p.b));
      let regionFrag = null;
      if (tree.region) {
        const inner = union(parts, 0, 0);
        const r = regions.get(tree.region);
        Object.assign(r, boxAround(inner, REGION_PAD, false));
        regionFrag = frag();
        regionFrag.regs.push(r.id);
        regionFrag.l = r.x; regionFrag.r = r.x + r.w; regionFrag.t = r.y; regionFrag.b = r.y + r.h;
        bottom = r.y + r.h;
        parts.push(regionFrag);
      }
      for (const { tr, af } of placed) {
        if (!tr.handler) continue;
        const hf = lay(tr.handler);
        shift(hf, nodes.get(tr.accept).x - hf.inX, bottom + GAP + 8 - hf.t);
        parts.push(hf);
      }
      let f = union(parts, body.inX, body.outX);
      if (tree.tail) {
        const tf = leaf(tree.tail);
        shift(tf, body.outX, f.b + GAP - tf.t);
        f = union([f, tf], body.inX, body.outX);
      }
      return f;
    }

    function layCatch(tree) {
      const pf = lay(tree.protected);
      const labels = model.edges.filter((e) => e.kind === 'exception' && e.source === tree.protectedRef).map((e) => textWidth(e.label || '', AD.STYLE.labelSize));
      const gap = Math.max(110, Math.max(0, ...labels) + 70);
      let y = pf.t;
      const parts = [pf];
      for (const h of tree.handlers) {
        const hf = lay(h.tree);
        shift(hf, pf.r + gap - hf.l, y - hf.t);
        y = hf.b + GAP;
        parts.push(hf);
      }
      return union(parts, pf.inX, pf.outX);
    }

    return { lay, nodes, regions, points, shift };
  }

  // ---------------- pins ----------------
  function assignPins(model) {
    const nodes = new Map(model.nodes.map((n) => [n.id, n]));
    const owners = new Map();
    for (const n of [...model.nodes, ...model.regions]) for (const p of n.pins || []) owners.set(p.id, p);
    for (const e of model.edges) {
      const sp = e.sourcePin && owners.get(e.sourcePin);
      const tp = e.targetPin && owners.get(e.targetPin);
      if (e.flowStyle === 'inline') { if (sp && !sp.side) sp.side = 'bottom'; if (tp && !tp.side) tp.side = 'top'; }
      if (e.flowStyle === 'side') { if (sp && !sp.side) sp.side = 'right'; if (tp && !tp.side) tp.side = 'right'; }
    }
    for (const n of model.nodes) {
      const pins = n.pins || [];
      for (const p of pins) if (!p.side) p.side = p.dir === 'in' ? 'left' : 'right';
      for (const side of ['left', 'right', 'top', 'bottom']) {
        const list = pins.filter((p) => p.side === side && p.offset == null);
        if (!list.length) continue;
        if (side === 'left' || side === 'right') {
          const step = 24;
          n.h = Math.max(n.h, list.length * step + 12);
          list.forEach((p, i) => { p.offset = (i - (list.length - 1) / 2) * step; });
        } else {
          const widths = list.map((p) => textWidth(AD.symbols.pinLabel(p), AD.STYLE.pinLabelSize) + 28);
          const total = widths.reduce((s, w) => s + w, 0);
          n.w = Math.max(n.w, total + 20);
          let x = -total / 2;
          list.forEach((p, i) => { p.offset = list.length === 1 ? 0 : x + 6; x += widths[i]; });
        }
      }
    }
    for (const r of model.regions) for (const p of r.pins || []) { if (!p.side) p.side = 'left'; if (p.offset == null) p.offset = 'top'; }
    return nodes;
  }

  // ---------------- swimlanes ----------------
  function partitionTree(model) {
    const parts = model.partitions;
    const children = new Map(parts.map((p) => [p.id, []]));
    const roots = [];
    for (const p of parts) (p.parent ? children.get(p.parent) : roots).push(p);
    const leaves = [];
    const depthOf = new Map();
    const walk = (p, d) => { depthOf.set(p.id, d); const c = children.get(p.id); if (!c.length) leaves.push(p); c.forEach((k) => walk(k, d + 1)); };
    roots.forEach((p) => walk(p, 0));
    const depth = Math.max(1, ...[...depthOf.values()].map((d) => d + 1));
    return { roots, children, leaves, depthOf, depth };
  }

  function placeInLanes(model, L) {
    const tree = partitionTree(model);
    const lanes = new Map(tree.leaves.map((p) => [p.id, []]));
    const unassigned = [];
    for (const n of model.nodes) {
      if (n.placement === 'side') continue;
      if (n.lane && lanes.has(n.lane)) lanes.get(n.lane).push(n);
      else unassigned.push(n);
    }
    // widths, bottom-up
    const width = new Map();
    const laneBox = new Map();
    for (const p of tree.leaves) {
      const members = lanes.get(p.id);
      let l = 0, r = 0;
      if (members.length) {
        l = Math.min(...members.map((n) => n.x - nodeExtent(n).l));
        r = Math.max(...members.map((n) => n.x + nodeExtent(n).r));
      }
      laneBox.set(p.id, { l, r });
      width.set(p.id, Math.max(LANE_MIN, r - l + 2 * LANE_PAD, textWidth(p.label, 13) + 32));
    }
    const widthOf = (p) => {
      const kids = tree.children.get(p.id);
      if (!kids.length) return width.get(p.id);
      let sum = kids.reduce((s, k) => s + widthOf(k), 0);
      const need = textWidth(p.label, 13) + 32;
      if (need > sum) { const lastLeaf = rightmostLeaf(kids[kids.length - 1]); width.set(lastLeaf.id, width.get(lastLeaf.id) + need - sum); sum = need; }
      width.set(p.id, sum);
      return sum;
    };
    const rightmostLeaf = (p) => { const kids = tree.children.get(p.id); return kids.length ? rightmostLeaf(kids[kids.length - 1]) : p; };
    tree.roots.forEach(widthOf);
    // x positions
    let cursor = 0;
    const assignX = (p) => {
      p.x = cursor;
      const kids = tree.children.get(p.id);
      if (!kids.length) cursor += width.get(p.id);
      else kids.forEach(assignX);
      p.w = cursor - p.x;
    };
    tree.roots.forEach(assignX);
    for (const p of tree.leaves) {
      const box = laneBox.get(p.id);
      const dx = p.x + p.w / 2 - (box.l + box.r) / 2;
      for (const n of lanes.get(p.id)) { n.x += dx; }
    }
    // control nodes outside partitions follow their neighbours
    const byId = new Map(model.nodes.map((n) => [n.id, n]));
    const placed = new Set(model.nodes.filter((n) => n.lane && lanes.has(n.lane)).map((n) => n.id));
    const preds = (id) => model.edges.filter((e) => e.target === id).map((e) => byId.get(e.source)).filter(Boolean);
    const succs = (id) => model.edges.filter((e) => e.source === id).map((e) => byId.get(e.target)).filter(Boolean);
    const mean = (list) => list.reduce((s, n) => s + n.x, 0) / list.length;
    for (let pass = 0; pass < 8 && unassigned.some((n) => !placed.has(n.id)); pass++) {
      for (const n of unassigned) {
        if (placed.has(n.id)) continue;
        const p = preds(n.id).filter((v) => placed.has(v.id));
        const s = succs(n.id).filter((v) => placed.has(v.id));
        let x = null;
        if (n.kind === 'fork' || n.kind === 'join') { if (p.length + s.length) x = mean([...p, ...s]); }
        else if (n.kind === 'initial') { if (s.length) x = s[0].x; }
        else if (n.kind === 'merge') { if (s.length) x = s[0].x; else if (p.length) x = mean(p); }
        else if (p.length) x = n.kind === 'decision' ? p[0].x : mean(p);
        else if (s.length && pass > 2) x = s[0].x;
        if (x != null) { n.x = x; placed.add(n.id); }
      }
    }
    for (const n of unassigned) if (!placed.has(n.id)) n.x = (tree.leaves[0].x + tree.leaves[0].w / 2);
    // vertical offset for the header rows
    const headerH = tree.depth * HEADER;
    for (const n of model.nodes) n.y += headerH + 26;
    for (const p of L.points.values()) p.y += headerH + 26;
    for (const r of model.regions) if (r.y != null) r.y += headerH + 26;
    for (const p of model.partitions) {
      const d = tree.depthOf.get(p.id);
      p.y = d * HEADER;
      p.headerH = tree.children.get(p.id).length ? HEADER : (tree.depth - d) * HEADER;
    }
    return tree;
  }

  // ---------------- post-placement steps ----------------
  function resizeBars(model) {
    const byId = new Map(model.nodes.map((n) => [n.id, n]));
    const regionById = new Map(model.regions.map((r) => [r.id, r]));
    const xOf = (ref) => { const n = byId.get(ref); if (n) return n.x; const r = regionById.get(ref); return r ? r.x + r.w / 2 : null; };
    for (const n of model.nodes) {
      if ((n.kind !== 'fork' && n.kind !== 'join') || n.orientation === 'vertical') continue;
      const xs = [];
      for (const e of model.edges) {
        if (e.route === 'bypass') continue;
        // a fork spans its outgoing branches, a join its incoming branches
        if (n.kind === 'fork' && e.source === n.id) xs.push(xOf(e.target));
        if (n.kind === 'join' && e.target === n.id) xs.push(xOf(e.source));
      }
      const ok = xs.filter((v) => v != null);
      if (ok.length < 2) continue;
      const lo = Math.min(...ok), hi = Math.max(...ok);
      n.w = Math.max(70, hi - lo + 48);
      n.x = (lo + hi) / 2;
    }
  }

  function regionDepthOrder(model) {
    const byId = new Map(model.regions.map((r) => [r.id, r]));
    const depth = (r) => (r.children || []).reduce((d, c) => Math.max(d, 1 + depth(byId.get(c))), 0);
    return [...model.regions].sort((a, b) => depth(a) - depth(b));
  }

  function fitRegions(model, withEdges) {
    const byId = new Map(model.nodes.map((n) => [n.id, n]));
    const regionById = new Map(model.regions.map((r) => [r.id, r]));
    for (const r of regionDepthOrder(model)) {
      let l = Infinity, rr = -Infinity, t = Infinity, b = -Infinity;
      for (const id of r.members || []) {
        const n = byId.get(id); if (!n) continue;
        const e = nodeExtent(n);
        l = Math.min(l, n.x - e.l); rr = Math.max(rr, n.x + e.r); t = Math.min(t, n.y - e.t); b = Math.max(b, n.y + e.b);
      }
      for (const id of r.children || []) {
        const c = regionById.get(id);
        l = Math.min(l, c.x - 12); rr = Math.max(rr, c.x + c.w); t = Math.min(t, c.y); b = Math.max(b, c.y + c.h);
      }
      if (withEdges) {
        const members = new Set(r.members || []);
        for (const e of model.edges) {
          if (!members.has(e.source) || !members.has(e.target) || !e.points) continue;
          for (const [x, y] of e.points) { l = Math.min(l, x - 4); rr = Math.max(rr, x + 4); t = Math.min(t, y); b = Math.max(b, y); }
        }
      }
      if (!Number.isFinite(l)) continue;
      const keyword = r.kind === 'structured' ? KEYWORD_ROOM : 0;
      r.x = l - REGION_PAD; r.y = t - REGION_PAD - keyword; r.w = rr - l + 2 * REGION_PAD; r.h = b - t + 2 * REGION_PAD + keyword;
      for (const p of r.pins || []) if (p.offset === 'top' || p.topAligned) { p.topAligned = true; p.offset = -r.h / 2 + 44; }
    }
  }

  function placeSideObjects(model) {
    const byId = new Map(model.nodes.map((n) => [n.id, n]));
    const fixed = model.nodes.filter((n) => n.placement !== 'side');
    const placed = [];
    for (const o of model.nodes.filter((n) => n.placement === 'side')) {
      const [a, b] = o.objectFlowOf.map((id) => byId.get(id));
      const y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
      o.y = (y1 + y2) / 2;
      const top = o.y - o.h / 2 - 8, bottom = o.y + o.h / 2 + 8;
      let right = -Infinity;
      for (const n of fixed) {
        const e = nodeExtent(n);
        if (n.y + e.b >= Math.min(top, y1) && n.y - e.t <= Math.max(bottom, y2)) right = Math.max(right, n.x + e.r);
      }
      for (const r of model.regions) if (r.y + r.h >= top && r.y <= bottom) right = Math.max(right, r.x + r.w);
      for (const p of placed) if (p.y + p.h / 2 + 8 >= top && p.y - p.h / 2 - 8 <= bottom) right = Math.max(right, p.x + p.w / 2);
      o.x = right + 56 + o.w / 2;
      placed.push(o);
    }
  }

  function placeNotes(model) {
    const index = G.indexOf(model);
    const placed = [];
    for (const note of model.notes) {
      Object.assign(note, measureNote(note));
      let target = null;
      if (note.attachTo) target = index.nodes.get(note.attachTo) || index.regions.get(note.attachTo);
      const cy = target ? (target.w != null && target.x != null && index.nodes.has(note.attachTo) ? target.y : target.y + target.h / 2) : null;
      const top = cy == null ? null : cy - note.h / 2 - 6, bottom = cy == null ? null : cy + note.h / 2 + 6;
      let right = -Infinity;
      const overlaps = (t, b) => top == null || (b >= top && t <= bottom);
      for (const n of model.nodes) { const e = nodeExtent(n); if (overlaps(n.y - e.t, n.y + e.b)) right = Math.max(right, n.x + e.r); }
      for (const r of model.regions) if (overlaps(r.y, r.y + r.h)) right = Math.max(right, r.x + r.w);
      for (const e of model.edges) for (let i = 0; i < (e.points || []).length - 1; i++) {
        const [p, q] = [e.points[i], e.points[i + 1]];
        if (overlaps(Math.min(p[1], q[1]), Math.max(p[1], q[1]))) right = Math.max(right, p[0], q[0]);
      }
      for (const q of placed) if (overlaps(q.y - q.h / 2, q.y + q.h / 2)) right = Math.max(right, q.x + q.w / 2);
      if (!Number.isFinite(right)) right = 0;
      note.x = right + 44 + note.w / 2;
      if (cy == null) {
        const b = G.bounds({ ...model, notes: placed });
        note.y = b.t + note.h / 2;
      } else note.y = cy;
      placed.push(note);
    }
  }

  function translate(model, dx, dy, points) {
    for (const n of model.nodes) { n.x += dx; n.y += dy; }
    for (const r of model.regions) { r.x += dx; r.y += dy; }
    for (const p of model.partitions) { p.x += dx; p.y += dy; }
    for (const q of model.notes) { q.x += dx; q.y += dy; }
    for (const e of model.edges) {
      if (e.points) e.points = e.points.map(([x, y]) => [x + dx, y + dy]);
      if (e.lightning) e.lightning = [e.lightning[0] + dx, e.lightning[1] + dy];
    }
    if (points) for (const p of points.values()) { p.x += dx; p.y += dy; }
  }

  // ---------------- fallback for models without a layout tree ----------------
  function rankLayout(model) {
    const ids = model.nodes.map((n) => n.id);
    const incoming = new Map(ids.map((id) => [id, 0]));
    const out = new Map(ids.map((id) => [id, []]));
    for (const e of model.edges) if (out.has(e.source) && incoming.has(e.target)) { out.get(e.source).push(e.target); }
    const rank = new Map();
    const visiting = new Set();
    const visit = (id, r) => {
      if (visiting.has(id)) return; // ignore back edges
      if ((rank.get(id) ?? -1) >= r) return;
      rank.set(id, r);
      visiting.add(id);
      for (const t of out.get(id)) visit(t, r + 1);
      visiting.delete(id);
    };
    for (const e of model.edges) if (incoming.has(e.target)) incoming.set(e.target, incoming.get(e.target) + 1);
    const starts = ids.filter((id) => incoming.get(id) === 0);
    (starts.length ? starts : ids.slice(0, 1)).forEach((id) => visit(id, 0));
    ids.forEach((id) => { if (!rank.has(id)) visit(id, 0); });
    const rows = new Map();
    for (const n of model.nodes) { const r = rank.get(n.id); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(n); }
    let y = 0;
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      const row = rows.get(r);
      const h = Math.max(...row.map((n) => n.h));
      let x = 0;
      const widths = row.map((n) => nodeExtent(n).l + nodeExtent(n).r);
      const total = widths.reduce((s, w) => s + w, 0) + COL * (row.length - 1);
      x = -total / 2;
      row.forEach((n, i) => { n.x = x + nodeExtent(n).l; n.y = y + h / 2; x += widths[i] + COL; });
      y += h + GAP + GUARD_ROOM;
    }
  }

  // ---------------- entry point ----------------
  function layoutDiagram(input, options = {}) {
    const model = clone(input);
    model.regions = model.regions || [];
    model.partitions = model.partitions || [];
    model.notes = model.notes || [];
    model.warnings = model.warnings || [];
    for (const n of model.nodes) measureNode(n);
    const hasPositions = model.nodes.length && model.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y));
    assignPins(model);
    let L = null;
    if (!hasPositions) {
      if (model.layoutTree) {
        L = makeLayout(model);
        L.lay(model.layoutTree);
      } else rankLayout(model);
      let lanes = null;
      if (model.partitions.length) lanes = placeInLanes(model, L || { points: new Map() });
      resizeBars(model);
      placeSideObjects(model);
      fitRegions(model, false);
      G.routeAll(model, L ? L.points : null);
      // regions must also enclose the routes inside them (e.g. loop gutters); then route again
      fitRegions(model, true);
      for (const e of model.edges) { delete e.points; delete e.lightning; }
      G.routeAll(model, L ? L.points : null);
      placeNotes(model);
      // normalise to positive coordinates with a margin
      const b = G.bounds(model);
      if (model.partitions.length) {
        const pl = Math.min(...model.partitions.map((p) => p.x));
        const left = Math.min(b.l, pl), top = Math.min(b.t, 0);
        translate(model, MARGIN - left, MARGIN - top, null);
        const contentBottom = Math.max(...model.nodes.map((n) => n.y + nodeExtent(n).b), ...model.edges.flatMap((e) => (e.points || []).map((p) => p[1])));
        for (const p of model.partitions) p.h = contentBottom + 30 - p.y;
      } else {
        translate(model, MARGIN - b.l, MARGIN - b.t, null);
      }
    } else {
      fitRegionsIfMissing(model);
      G.routeAll(model, null);
      for (const note of model.notes) Object.assign(note, { ...measureNote(note), x: note.x, y: note.y });
    }
    const fin = G.bounds(model);
    model.width = Math.ceil(fin.r + MARGIN);
    model.height = Math.ceil(fin.b + MARGIN);
    delete model.layoutTree;
    return model;
  }

  function fitRegionsIfMissing(model) {
    if (model.regions.some((r) => ![r.x, r.y, r.w, r.h].every(Number.isFinite))) fitRegions(model);
  }

  AD.layoutDiagram = layoutDiagram;
  AD.layout = { GAP, COL, HEADER, layoutDiagram };
})(typeof globalThis !== 'undefined' ? globalThis : this);
