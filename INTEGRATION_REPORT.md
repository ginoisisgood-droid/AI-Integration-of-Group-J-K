# Stage 2 Unified Behavioral Diagram Integration Report (Groups J&K + M&N + Q&T)

## 1. Architecture Summary

Following the assignment specification, this unified application is built on **Group M&N's State Machine Diagram editor** (React 19 + TypeScript + Vite) as the single application base, integrating:

1. **State Machine Diagram** (`src/ui/StateMachineWorkspace.tsx` — Groups M&N): Sugiyama hierarchical layout, orthogonal regions, pseudostates, diagnostics, metrics, JSON/SVG export.
2. **Sequence Diagram** (`src/ui/SequenceWorkspace.tsx` + `src/sequence/*` — Groups J&K): Optimal lifeline ordering engine, interactive UML 2.5.1 editor (all 8 UML message arrow types, actor/stereotype lifelines, activation bars, 12 combined fragment operators with pentagon tabs, draggable operand dividers & guards, interaction references `ref`, and browser/JSON/SVG persistence).
3. **Activity Diagram** (`src/ui/ActivityWorkspace.tsx` + `public/activity-lib/*` — Groups Q&T): Swimlane-aware Sugiyama layout + PrettyAD structured layout, 17 UML node shapes, pins, interruptible/structured regions, Process Algebra import, undo/redo, metrics, and JSON/SVG/PNG export.

### Shared Infrastructure & Consistency
- Single top application header with live tab switching (**State Machine Diagram** | **Sequence Diagram** | **Activity Diagram**) that preserves unsaved edits and viewport state across tabs.
- Shared reusable utilities (`src/shared/download.ts`, `src/ui/FileButton.tsx`) and consistent toolbar groupings, button semantics, right-side panels, and bottom status bar across all three diagram types.
- Active-tab keyboard isolation so `Delete`, `Escape`, `Ctrl+Z`, and `Ctrl+S` only affect the currently visible diagram workspace.

## 2. Verification Results
- Stage 1 Sequence Diagram suite (`dynamic_sequence_diagrams`, `node --test tests/*.test.js`): **21 / 21 passed**.
- Stage 1 Activity Diagram suite (`group_qt_statemachine`, `node --test tests/*.test.js`): **43 / 43 passed**.
- Stage 2 Unified Application (`group_mn_activity`, `tsc --noEmit`, `vitest run`, `vite build`): **19 test files, 209 / 209 tests passed**, production bundle built cleanly.

## 3. Remaining Integration Items (Future Work)
1. **Unified Process-Algebra Bridge**: Activity Diagram already includes a Process Algebra dialog (`PrettyAD.parser`), whereas State Machine and Sequence currently import their own JSON schemas (`RawDiagram` / `StateMachineDocument`). Connecting a single shared Process-Algebra AST importer to generate all three diagrams simultaneously is the next natural step.
2. **Unified Storage Backend**: Sequence and Activity currently persist to browser `localStorage` (with JSON export/import), while State Machine uses JSON file save/load. Unifying all three behind a shared browser workspace store (with optional REST persistence) would make project-level saving seamless.
3. **Full ES-Module Migration of Activity Engine**: Activity Diagram's PrettyAD and Sugiyama engines are loaded natively into the SPA via `src/activity/loadActivityEngine.ts` (zero iframes, scoped DOM & keyboard lifecycle). Converting those 16 classic UMD scripts into TypeScript/ES modules would allow tighter compile-time typing across all three engines.

## Follow-up verification on the production build

All three workspaces expose Open JSON and Save JSON. Ctrl+S (or Command+S) invokes the active workspace's JSON file download. Browser storage remains an additional option for Sequence and Activity. Each diagram retains its own schema.

The Edge scenario reorders A past B, compares all eleven occurrence endpoints to the new participant coordinates, drags occ8 more than 100 SVG units, and checks every generated frame against its member endpoints and the par frame against both corners of its consider child. It also compares all measured columns, arrows and frame rectangles after saving and reloading the preset. This browser scenario is separate from the 209 Vitest tests. Edge now sends Ctrl+S in each workspace, reads the downloaded JSON from disk, opens the file in the same workspace and compares a second export. Activity savedAt is excluded because each export generates a timestamp. The Activity classic-script syntax is checked by loading the production build. Geometry tests cover filled/open arrowheads in both directions and the operator tab outline against Group J at 29f137e. Operand separators use the same 6 4 dash pattern and 1.2 stroke width as J. Full pixel-level comparison and cross-team signoff remain outstanding.

