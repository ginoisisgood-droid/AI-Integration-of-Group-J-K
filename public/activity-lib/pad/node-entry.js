/*
 * Loads the PrettyAD library (UML symbols, process-algebra parser/builder,
 * structured layout and static renderer) in Node.js. The browser loads the
 * same files with <script> tags in this order.
 */
'use strict';
const FILES = ['text', 'parser', 'symbols', 'model', 'geometry', 'builder', 'layout', 'renderer', 'api', 'examples'];
for (const f of FILES) require(`./${f}.js`);
module.exports = globalThis.PrettyAD;
module.exports.FILES = FILES;
