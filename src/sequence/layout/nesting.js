// Honor explicit AST parents, including equal occurrence sets. Older K diagrams
// express nesting through strict inclusion of their message occurrence IDs.
export function encloseChildren(fragments, padding = 12) {
  const generated = fragments.filter(frame => frame.origin === "generated");
  const seen = new Set();
  const visiting = new Set();
  const memberships = new Map(generated.map(f => [f, new Set(f.messageIds)]));
  function visit(outer) {
    if (seen.has(outer)) return;
    if (visiting.has(outer)) throw new Error("Cyclic fragment membership at " + outer.id);
    visiting.add(outer);
    for (const inner of generated) {
      if (inner === outer) continue;
      const members = memberships.get(inner);
      const enclosing = Object.hasOwn(inner, "parentId") ? inner.parentId === outer.id :
        members.size > 0 && memberships.get(outer).size > members.size &&
        [...members].every(id => memberships.get(outer).has(id));
      if (!enclosing) continue;
      visit(inner);
      const right = Math.max(outer.x + outer.width, inner.x + inner.width + padding);
      const bottom = Math.max(outer.y + outer.height, inner.y + inner.height + padding);
      outer.x = Math.min(outer.x, inner.x - padding);
      outer.y = Math.min(outer.y, inner.y - padding);
      outer.width = right - outer.x;
      outer.height = bottom - outer.y;
    }
    visiting.delete(outer);
    seen.add(outer);
  }
  generated.forEach(visit);
}
