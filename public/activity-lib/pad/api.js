/*
 * api.js — public integration interface (window.PrettyAD in the browser).
 *
 *   parseProcessAlgebra(source, context?)          -> AST
 *   buildActivityDiagram(ast, context?)            -> semantic Diagram Model (no coordinates)
 *   layoutDiagram(model)                           -> positioned Diagram Model
 *   renderActivityDiagram(model, container?, opts) -> SVG markup (or SVG element when a container is given)
 *   renderFromProcessAlgebra(source, context?, container?) -> { ast, model, svg, warnings }
 *
 * Errors thrown carry a `stage` property: 'parse', 'build', 'layout' or 'render'.
 */
(function (root) {
  'use strict';
  const AD = (root.PrettyAD = root.PrettyAD || {});

  function staged(stage, fn) {
    try { return fn(); } catch (err) { if (!err.stage) err.stage = stage; throw err; }
  }

  function renderFromProcessAlgebra(source, context, container, options) {
    const ast = staged('parse', () => AD.parseProcessAlgebra(source, context));
    const semantic = staged('build', () => AD.buildActivityDiagram(ast, context));
    const model = staged('layout', () => AD.layoutDiagram(semantic));
    const svg = staged('render', () => AD.renderActivityDiagram(model, container, options));
    return { ast, model, svg, warnings: model.warnings || [] };
  }

  AD.renderFromProcessAlgebra = renderFromProcessAlgebra;
  AD.version = '1.0.0';
})(typeof globalThis !== 'undefined' ? globalThis : this);
