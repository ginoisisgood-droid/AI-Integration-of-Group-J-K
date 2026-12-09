# PrettyAD library (static Activity Diagram renderer)

These files come unchanged from the static renderer
[julie0128ni/pretty-activity-diagrams](https://github.com/julie0128ni/pretty-activity-diagrams)
(`final-app/src/*.js` and `final-app/examples/examples.js`, commit `570edd5`).

They provide:

| File | Used by the integrated editor for |
| --- | --- |
| `text.js` | Arial text metrics and wrapping (node sizes) |
| `symbols.js` | The UML symbol of every node kind (drawing, size, pins) |
| `model.js` | Validation of the drawing model |
| `geometry.js` | Outline attachment points, lightning position of interrupt / exception edges |
| `renderer.js` | Draws the canvas and the exported SVG |
| `parser.js`, `builder.js` | Process algebra → semantic model (import) |
| `layout.js` | Structured layout for process-algebra input (optional placement) |
| `api.js`, `examples.js` | Public API and the 34 process-algebra examples |

Do not edit them here. The glue code between this library and the editor is
`../uml-bridge.js`.
