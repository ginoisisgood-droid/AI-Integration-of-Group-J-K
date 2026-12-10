# Diagram Data Model Specification

All three modules (**Part 1: Layout Engine**, **Part 2: Interactive Editor**, **Part 3: Persistence & App Shell**) share this JSON contract.

## 1. `RawDiagram` (Input to Layout Engine)

```json
{
  "diagramId": "example1",
  "lifelines": ["A", "B", "C", "D", "E", "F"],
  "messages": [
    {
      "id": "occ1",
      "interaction": "i1",
      "sender": "A",
      "receiver": "B"
    }
  ],
  "fragments": [
    {
      "id": "frag1",
      "type": "alt",
      "origin": "generated",
      "messageIds": ["occ1", "occ2"],
      "lifelineIds": [],
      "interactions": [],
      "label": "alt"
    }
  ]
}
```

### Field Notes
- `lifelines`: Array of string IDs (`"A"`) or objects `{ "id": "A", "label"?: "Actor A" }`.
- `messages`:
  - `id`: Unique **message occurrence** ID (the same `interaction` may appear multiple times).
  - `interaction`: Process-algebra interaction identifier (e.g. `"i1"`).
  - `sender`, `receiver`: Lifeline IDs.
- `fragments`:
  - `id`: Unique fragment ID.
  - `type`: `"alt" | "par" | "loop" | "opt" | "break" | "neg" | "critical" | "assert" | "ignore" | "consider"`.
  - `origin`: `"generated"` (from process algebra / initial diagram) or `"user"` (drawn interactively).
  - `messageIds`: Optional array of message occurrence IDs enclosed by this fragment.
  - `lifelineIds`: Optional explicit lifeline IDs (useful if a fragment has no messages yet).
  - `interactions`: Array of interaction names (used especially by `"ignore"` and `"consider"` fragments).
  - `label`: Optional display label.

---

## 2. `LayoutModel` (Output of Layout Engine / Input & Output of Editor & Persistence)

```json
{
  "diagramId": "example1",
  "lifelines": [
    { "id": "C", "x": 100 },
    { "id": "D", "x": 260 },
    { "id": "E", "x": 420 },
    { "id": "A", "x": 580 },
    { "id": "B", "x": 740 },
    { "id": "F", "x": 900 }
  ],
  "messages": [
    {
      "id": "occ1",
      "interaction": "i1",
      "sender": "A",
      "receiver": "B",
      "y": 120
    }
  ],
  "fragments": [
    {
      "id": "frag1",
      "type": "alt",
      "origin": "generated",
      "x": 540,
      "y": 88,
      "width": 400,
      "height": 116,
      "messageIds": ["occ1", "occ2"],
      "interactions": []
    }
  ],
  "layoutMeta": {
    "orderingMethod": "exhaustive",
    "cost": {
      "total": 12,
      "fragmentWidth": 4,
      "messageLength": 4,
      "unwantedLifelines": 0
    }
  }
}
```

---

## 3. Module Integration Contract

- **Part 1 (`web/layout/layoutEngine.js`)**:
  - `computeInitialLayout(rawDiagram, config?) -> LayoutModel`
- **Part 2 (`web/editor/...`)**:
  - Renders `LayoutModel` in SVG, mutates/produces updated `LayoutModel` on drag, resize, right-click `ignore`/`consider` creation, and interaction-list edits.
- **Part 3 (`web/persistence/...` + `index.html`)**:
  - Calls `computeInitialLayout(rawDiagram)` only when no saved `LayoutModel` exists for `diagramId` (or when the user explicitly clicks Reset Layout).
  - Restores saved `LayoutModel` directly on reopen without re-running initial layout.

---

## 4. Backward-Compatible UML 2.5.1 Extensions (Stage 1 Integration)

All existing `RawDiagram` and `LayoutModel` files remain 100% valid without modification. Optional UML 2.5.1 fields supported by the unified renderer (`web/renderer/sequenceSvgRenderer.js`) and interactive editor:

- Top-level: `title?: string`, `showFrame?: boolean` (defaults to `true`, renders `sd <title>`), `activations?: Array`, `references?: Array`, `notes?: Array`.
- `lifelines[]`: `role?: "participant" | "actor" | "boundary" | "control" | "entity" | "database"`, `headerWidth?: number`.
- `messages[]`: `type?: "synchronous" | "asynchronous" | "reply" | "self" | "create" | "destroy" | "found" | "lost"`, `label?: string`, `guard?: string`, `side?: "left" | "right"`.
- `fragments[]`: supports all 12 UML operators (`alt`, `par`, `loop`, `opt`, `break`, `critical`, `neg`, `assert`, `ignore`, `consider`, `strict`, `seq`), plus optional `guard?: string`, `operands?: Array<{ guard?: string, messageIds?: string[], dividerY?: number }>`, `dividers?: number[]`.
- `references[]`: `{ id, label, x, y, width, height, lifelineIds? }` (UML `ref` interaction use frame).
- `activations[]`: `{ id?, lifeline, startMessageId?, endMessageId?, startY?, endY?, level? }`.
- `notes[]`: `{ id, text, x, y, width, height, targetLifeline? }`.
