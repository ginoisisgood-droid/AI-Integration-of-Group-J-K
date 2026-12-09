import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rawUrl = new URL('../web/shared/six-eleven.json', import.meta.url);
const raw = JSON.parse(readFileSync(rawUrl, 'utf8'));
const key = id => `dsd:layout:${id}`;
const statusSelector = '#status-text';

function readDiagram(driver) {
  return driver.evaluate(() => {
    const groups = selector => [...document.querySelectorAll(selector)];
    const num = (el, attr) => Number(el.getAttribute(attr));
    return {
      lifelines: groups('g.dsd-lifeline').map(group => ({ id: group.dataset.id, x: num(group.querySelector('line'), 'x1') })),
      messages: groups('g.dsd-message').map(group => {
        const line = group.querySelector('.dsd-message-line');
        const hit = group.querySelector('.dsd-message-hit');
        const label = group.querySelector('.dsd-message-label');
        return { id: group.dataset.id, fromX: num(hit, 'x1'), toX: num(hit, 'x2'), y: num(line, 'y1'), labelY: num(label, 'y'), label: label.textContent };
      }),
      frames: groups('g.dsd-fragment').map(group => {
        const rect = group.querySelector('.dsd-fragment-rect');
        return { id: group.dataset.id, x: num(rect, 'x'), y: num(rect, 'y'), width: num(rect, 'width'), height: num(rect, 'height') };
      }),
    };
  });
}

function readSaved(driver, id) {
  return driver.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)), key(id));
}

async function waitStatus(driver, until, needle) {
  return until(async () => {
    try {
      const status = await driver.evaluate(selector => document.querySelector(selector)?.textContent, statusSelector);
      return status?.includes(needle) && status;
    } catch (error) {
      if (!String(error).includes('context')) throw error;
      return false;
    }
  }, `Expected page status: ${needle}`);
}

async function dragMessage(driver, id, className, delta) {
  const point = await driver.elementCenter(`.dsd-message[data-id="${id}"] .${className}`);
  await driver.drag(point, { ...point, y: point.y + delta });
}

function assertEndpoints(diagram, source) {
  const positions = new Map(diagram.lifelines.map(line => [line.id, line.x]));
  assert.equal(diagram.messages.length, source.length);
  for (const { id, sender, receiver, interaction } of source) {
    const arrow = diagram.messages.find(message => message.id === id);
    assert.deepEqual([arrow.fromX, arrow.toX, arrow.label], [positions.get(sender), positions.get(receiver), interaction]);
  }
}

function inside(outer, x, y) {
  return x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.height;
}

export async function scenarios({ driver, cdp, until, t }) {
  await waitStatus(driver, until, 'Computed initial layout');

  await t.test('R7 original normal entry reopens the default diagram after Save Layout', async () => {
    const initial = (await readDiagram(driver)).messages.find(m => m.id === 'occ2').y;
    await dragMessage(driver, 'occ2', 'dsd-message-label', 21);
    const before = await readDiagram(driver);
    const movedY = before.messages.find(m => m.id === 'occ2').y;
    assert.ok(movedY > initial);
    await driver.click('#btn-save');
    const saved = await readSaved(driver, 'demo-sequence-1');
    assert.equal(saved.messages.find(m => m.id === 'occ2').y, movedY);
    await cdp.send('Page.reload');
    await waitStatus(driver, until, 'Restored saved layout for "demo-sequence-1"');
    assert.deepEqual(await readDiagram(driver), before);
  });

  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#input-import' });
  assert.ok(nodeId);
  await cdp.send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(rawUrl)] });
  await waitStatus(driver, until, 'Imported raw diagram');
  const first = await readDiagram(driver);

  await t.test('R1 initial order and R4 starting containment on the adapted six-lifeline input', () => {
    assert.deepEqual(first.lifelines.map(l => l.id), [...'ABFECD']);
    assertEndpoints(first, raw.messages);
    for (const fragment of raw.fragments) {
      const frame = first.frames.find(item => item.id === fragment.id);
      for (const id of fragment.messageIds) {
        const { fromX, toX, y } = first.messages.find(message => message.id === id);
        assert.ok(inside(frame, fromX, y));
        assert.ok(inside(frame, toX, y));
      }
    }
    const child = first.frames.find(item => item.id === 'f-consider');
    const parent = first.frames.find(item => item.id === 'f-par');
    assert.ok(inside(parent, child.x, child.y));
    assert.ok(inside(parent, child.x + child.width, child.y + child.height));
  });

  await t.test('R2 and R3 drag with real browser mouse events', async () => {
    const a = await driver.elementCenter('.dsd-lifeline[data-id="A"] .dsd-lifeline-box');
    const d = await driver.elementCenter('.dsd-lifeline[data-id="D"] .dsd-lifeline-box');
    await driver.drag(a, { x: d.x + 64, y: a.y });
    let diagram = await readDiagram(driver);
    assert.deepEqual(diagram.lifelines.map(l => l.id), [...'BFECDA']);
    assertEndpoints(diagram, raw.messages);
    for (const [className, delta] of [['dsd-message-label', 19], ['dsd-message-line', -14]]) {
      const old = diagram.messages.find(m => m.id === 'occ5');
      await dragMessage(driver, 'occ5', className, delta);
      diagram = await readDiagram(driver);
      const next = diagram.messages.find(m => m.id === 'occ5');
      assert.deepEqual([next.y - old.y, next.labelY - old.labelY], [delta, delta]);
    }
  });

  await t.test('R4 long vertical drag keeps members inside the generated frame', async () => {
    const before = await readDiagram(driver);
    const old = before.messages.find(m => m.id === 'occ5');
    const frame = before.frames.find(item => item.id === 'f-alt');
    const delta = frame.y + frame.height + 40 - old.y;
    await dragMessage(driver, 'occ5', 'dsd-message-line', delta);
    const after = await readDiagram(driver);
    const expanded = after.frames.find(item => item.id === 'f-alt');
    assert.ok(expanded.y + expanded.height >= after.messages.find(m => m.id === 'occ5').y);
    assert.ok(after.messages.find(m => m.id === 'occ5').y > frame.y + frame.height);
    await dragMessage(driver, 'occ5', 'dsd-message-label', -delta);
  });

  const drawn = [];
  await t.test('R5 actual right-click creates each block type in both diagonal directions', async () => {
    for (const [index, [type, reverse]] of [['ignore', false], ['ignore', true], ['consider', false], ['consider', true]].entries()) {
      const previous = await readDiagram(driver);
      const clickPoint = await driver.toClient(31, 73);
      await driver.click(clickPoint, 'right');
      await driver.click(`.dsd-context-menu-item:nth-child(${type === 'ignore' ? 2 : 1})`);
      const x = 965;
      const y = 95 + 135 * index;
      const a = await driver.toClient(x, y);
      const b = await driver.toClient(x + 127, y + 59);
      await driver.drag(reverse ? b : a, reverse ? a : b);
      const { frames } = await readDiagram(driver);
      const added = frames.filter(frame => previous.frames.every(old => old.id !== frame.id));
      assert.equal(added.length, 1);
      assert.match(added[0].id, new RegExp(`^frag_user_${type}_`));
      for (const key of ['x', 'y', 'width', 'height']) {
        const expected = { x, y, width: 127, height: 59 }[key];
        assert.ok(Math.abs(added[0][key] - expected) <= 2, `${key}: ${added[0][key]} vs ${expected}`);
      }
      drawn.push(added[0].id);
    }
  });

  await t.test('R6 six list editors add and remove interaction IDs while retaining all arrows', async () => {
    const arrows = (await readDiagram(driver)).messages;
    for (const id of ['f-ignore', 'f-consider', ...drawn]) {
      await driver.click(`.dsd-fragment[data-id="${id}"] .dsd-fragment-tag`);
      assert.ok(await driver.evaluate(() => !document.querySelector('.dsd-modal-backdrop').hidden));
      const chosen = await driver.evaluate(() => document.querySelector('.dsd-suggestion-btn').textContent.slice(2));
      await driver.click('.dsd-suggestion-btn');
      assert.ok(await driver.evaluate(id => [...document.querySelectorAll('.dsd-chip button')].some(button => button.title === `Remove ${id}`), chosen));
      await driver.click(`.dsd-chip button[title="Remove ${chosen}"]`);
      assert.ok(await driver.evaluate(id => [...document.querySelectorAll('.dsd-chip button')].every(button => button.title !== `Remove ${id}`), chosen));
      await driver.click('.dsd-suggestion-btn');
      await driver.click('.dsd-modal-footer .dsd-btn-primary');
    }
    assert.deepEqual((await readDiagram(driver)).messages, arrows);
  });

  await t.test('R7 imported diagram reopens with all saved geometry and lists', async () => {
    await driver.click('#btn-save');
    const saved = await readSaved(driver, raw.diagramId);
    assert.equal(saved.lifelines.length, 6);
    assert.equal(saved.messages.length, 11);
    assert.equal(saved.fragments.length, 8);
    assert.equal(saved.fragments.filter(frame => frame.interactions.length > 0).length, 6);
    const before = await readDiagram(driver);
    await cdp.send('Page.reload');
    await waitStatus(driver, until, 'Restored saved layout for "' + raw.diagramId + '"');
    assert.deepEqual(await readDiagram(driver), before);
    assert.deepEqual(await readSaved(driver, raw.diagramId), saved);
  });
  await t.test('Pretty preset opens through the normal diagram selector', async () => {
    await driver.evaluate(() => {
      const select = document.querySelector('#select-demo');
      select.value = 'pretty-workflow';
      select.dispatchEvent(new Event('change'));
    });
    await waitStatus(driver, until, '"pretty-workflow"');
    assert.equal((await driver.evaluate(() => document.querySelectorAll('.dsd-message').length)), 13);
  });
}
