/*
 * text.js — deterministic text measurement and wrapping.
 *
 * Layout must give identical results in the browser and in Node tests, so text
 * width is computed from an Arial/Helvetica advance-width table rather than from
 * a canvas. CJK and other full-width characters count as one em.
 */
(function (root) {
  'use strict';
  const AD = (root.PrettyAD = root.PrettyAD || {});

  // Advance widths in 1/1000 em for Arial (ASCII 32..126).
  const ASCII_WIDTHS = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space .. /
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 0 .. ?
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // @ .. O
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // P .. _
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // ` .. o
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584        // p .. ~
  ];

  function charWidth(ch) {
    const code = ch.codePointAt(0);
    if (code >= 32 && code <= 126) return ASCII_WIDTHS[code - 32];
    if (ch === '«' || ch === '»') return 556;
    if (code >= 0x2e80) return 1000; // CJK, full-width forms
    return 600;
  }

  /** Width in px of `text` rendered at `size` px. */
  function textWidth(text, size) {
    let total = 0;
    for (const ch of String(text)) total += charWidth(ch);
    return (total * size) / 1000;
  }

  const isWide = (ch) => ch.codePointAt(0) >= 0x2e80;

  /**
   * Wrap text into lines no wider than maxWidth. Words wrap at spaces; CJK text
   * may wrap between any two characters; explicit "\n" always breaks. A single
   * word longer than maxWidth is split.
   */
  function wrapText(text, maxWidth, size) {
    const lines = [];
    for (const paragraph of String(text == null ? '' : text).split('\n')) {
      const tokens = paragraph.match(/\s+|[⺀-￿]|[^\s⺀-￿]+/g) || [''];
      let current = '';
      let space = false;
      for (const token of tokens) {
        if (/^\s+$/.test(token)) { space = true; continue; }
        const candidate = current ? current + (space ? ' ' : '') + token : token;
        space = false;
        if (current && textWidth(candidate, size) > maxWidth) {
          lines.push(current);
          current = token;
        } else {
          current = candidate;
        }
        while (textWidth(current, size) > maxWidth && Array.from(current).length > 1) {
          const chars = Array.from(current);
          let k = chars.length - 1;
          while (k > 1 && textWidth(chars.slice(0, k).join(''), size) > maxWidth) k--;
          lines.push(chars.slice(0, k).join(''));
          current = chars.slice(k).join('');
        }
      }
      lines.push(current);
    }
    return lines;
  }

  function escapeXml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  AD.text = { textWidth, wrapText, escapeXml, isWide };
})(typeof globalThis !== 'undefined' ? globalThis : this);
