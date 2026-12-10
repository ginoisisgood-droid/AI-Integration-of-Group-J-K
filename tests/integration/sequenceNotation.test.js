import { it, expect } from 'vitest';
import { createSvgRoot, drawArrowhead, drawPentagonTab } from '../../src/sequence/renderer/umlPrimitives.js';

// Geometry from Remixfan0912/group_project @ 29f137e, src/messageArrows.js and src/fragments.js.
it('uses J arrow points and fill at either end of a horizontal message', () => {
  for (const direction of [-1, 1]) {
    for (const filled of [true, false]) {
      const group = createSvgRoot(200,100,'reference',null);
      drawArrowhead(group,null,100,50,direction,filled);
      const head = group.children.at(-1);
      const back = 100 - direction * 11;
      expect(head.localName).toBe(filled ? 'polygon' : 'polyline');
      expect(head.getAttribute('points')).toBe(filled ? `100,50 ${back},45 ${back},55` : `${back},45 100,50 ${back},55`);
      expect(head.getAttribute('fill')).toBe(filled ? '#111' : 'none');
    }
  }
});
it('matches J operator-tab outline at a known frame origin', () => {
  const path = drawPentagonTab(null,{x:20,y:40,width:80,height:25,notch:10});
  expect(path.getAttribute('d')).toBe('M 20 40 H 100 V 55 L 90 65 H 20 Z');
});
