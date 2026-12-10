import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, copyFile, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { preview } from 'vite';




function browserExecutable() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;

  const windowsRoots = [
    process.env.LOCALAPPDATA,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter(Boolean);
  const candidates = windowsRoots.flatMap((root) => [
    join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ]);
  candidates.push(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  );
  const browser = candidates.find((candidate) => existsSync(candidate));
  assert.ok(browser, 'Chrome or Edge not found. Set BROWSER_PATH to the browser executable.');
  return browser;
}

async function until(probe, message) {
  const deadline = Date.now() + 10_000;
  do {
    const result = await probe();
    if (result) return result;
    await delay(75);
  } while (Date.now() < deadline);
  assert.fail(message);
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let sequence = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method) {
      listeners.get(`${message.sessionId}:${message.method}`)?.(message.params);
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timeout);
    if (message.error) request.reject(new Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(new Error('Chromium DevTools WebSocket closed.'));
    }
    pending.clear();
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', (event) => {
      reject(new Error(`Chromium DevTools WebSocket failed at ${url}.`, { cause: event.error }));
    }, { once: true });
  });

  return {
    socket,
    on(sessionId, method, listener) {
      listeners.set(`${sessionId}:${method}`, listener);
    },
    send(method, params = {}, sessionId) {
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Chromium DevTools timed out: ${method}`));
        }, 30_000);
        pending.set(id, { resolve, reject, timeout });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      });
    },
  };
}

async function startBrowser(t) {
  assert.equal(typeof WebSocket, 'function', 'Browser acceptance requires Node.js 22 or newer.');
  const executable = browserExecutable();
  const temp = await realpath(tmpdir());
  const profile = await mkdtemp(join(temp, 'sequence-diagram-browser-'));
  const browser = spawn(executable, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let launchError;
  let stderr = '';
  browser.once('error', (error) => { launchError = error; });
  browser.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-3000); });
  const exited = new Promise((resolve) => browser.once('exit', resolve));
  let connection;

  t.after(async () => {
    if (connection) {
      await connection.send('Browser.close').catch(() => {});
      connection.socket.close();
    }
    if (browser.exitCode === null && browser.signalCode === null) {
      const exitedNormally = await Promise.race([exited.then(() => true), delay(1500, false)]);
      if (!exitedNormally) browser.kill();
    }
    if (!await Promise.race([exited.then(() => true), delay(3000, false)])) {
      throw new Error('Browser did not exit during cleanup.');
    }
    const target = await realpath(profile);
    assert.equal(dirname(target), temp);
    assert.match(basename(target), /^sequence-diagram-browser-/);
    await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  let sessionId;
  try {
    const [port, browserPath] = (await until(async () => {
      if (launchError) throw launchError;
      if (browser.exitCode !== null) throw new Error(`Browser exited with code ${browser.exitCode}.`);
      return readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch((error) => {
        if (!['ENOENT','EBUSY'].includes(error.code)) throw error;
        return undefined;
      });
    }, 'Chromium did not open its DevTools endpoint.')).trim().split(/\r?\n/);
    connection = await connect(`ws://127.0.0.1:${port}${browserPath}`);
    const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank' });
    ({ sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true }));
  } catch (error) {
    throw new Error(`Unable to start Chromium at ${executable}. ${stderr}`, { cause: launchError ?? error });
  }
  const send = (method, params) => connection.send(method, params, sessionId);
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1600, height: 1050, deviceScaleFactor: 1, mobile: false,
  });
  return { send, on: (method, listener) => connection.on(sessionId, method, listener) };
}

async function proxyTestServer(cdp, url) {
  cdp.on('Fetch.requestPaused', async ({ requestId, request }) => {
    try {
      const response = await fetch(request.url, {
        method: request.method,
        signal: AbortSignal.timeout(5000),
      });
      await cdp.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: response.status,
        responseHeaders: [...response.headers].map(([name, value]) => ({ name, value })),
        body: Buffer.from(await response.arrayBuffer()).toString('base64'),
      });
    } catch (error) {
      console.error(`Proxying local test route failed: ${request.url}`, error);
      await cdp.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
    }
  });
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: `${url}*` }] });
}

function diagramDriver(cdp) {
  const evaluate = async (fn, ...args) => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
      expression: `(${fn})(${args.map((arg) => JSON.stringify(arg)).join(', ')})`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  const mouse = (type, point, button = 'none', buttons = 0) => cdp.send('Input.dispatchMouseEvent', {
    type, x: point.x, y: point.y, button, buttons, clickCount: button === 'none' ? 0 : 1,
  });

  const waitForSvg = () => until(
    () => evaluate(() => document.querySelectorAll('g[data-message-id]').length === 11),
    'The diagram did not render all eleven message occurrences.',
  );

  return {
    evaluate,
    waitForSvg,
    elementCenter(selector) {
      return evaluate((locator) => {
        const element = document.querySelector(locator);
        if (!element) throw new Error(`Missing element: ${locator}`);
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const rect = element.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, selector);
    },
    async click(target, button = 'left') {
      const point = typeof target === 'string' ? await this.elementCenter(target) : target;
      const pressed = button === 'right' ? 2 : 1;
      await mouse('mouseMoved', point);
      await mouse('mousePressed', point, button, pressed);
      await mouse('mouseReleased', point, button);
    },
    async drag(from, to) {
      await mouse('mouseMoved', from);
      await mouse('mousePressed', from, 'left', 1);
      for (const fraction of [0.25, 0.5, 0.75, 1]) {
        await mouse('mouseMoved', {
          x: from.x + (to.x - from.x) * fraction,
          y: from.y + (to.y - from.y) * fraction,
        }, 'none', 1);
      }
      await mouse('mouseReleased', to, 'left');
    },
    async toClient(x, y) {
      return evaluate((svgX, svgY) => {
        const matrix = document.querySelector('.dsd-svg-canvas').getScreenCTM();
        const point = new DOMPoint(svgX, svgY).matrixTransform(matrix);
        return { x: point.x, y: point.y };
      }, x, y);
    },
  };
}


test('Three workspaces and editable J/K checkout in the unified host', async t => {
  const cdp = await startBrowser(t);
  const driver = diagramDriver(cdp);
  const server = process.env.STUDIO_URL ? null : await preview({preview:{host:'127.0.0.1',port:0}});
  if (server) t.after(() => server.close());
  const url = new URL(process.env.STUDIO_URL || server.resolvedUrls.local[0]).href;
  if (process.env.BROWSER_PROXY_LOCAL === '1') await proxyTestServer(cdp,url);
  await cdp.send('Page.navigate',{url});
  await until(() => driver.evaluate(() => document.querySelectorAll('[role=tab]').length === 3),'three tabs');
  for (const index of [0,2,1]) {
    await driver.evaluate(i => document.querySelectorAll('[role=tab]')[i].click(), index);
    await until(() => driver.evaluate(() => !!document.querySelector('.workspace-slot:not([hidden]) svg')), 'workspace SVG');
  }
  await driver.evaluate(() => {
    const el=document.querySelector('.sequence-workspace select');
    el.value=[...el.options].find(o=>o.textContent.includes('Six-Lifeline')).value;
    el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const data = JSON.parse(await readFile(new URL('../src/sequence/shared/six-eleven.json', import.meta.url)));
  const geometry = () => driver.evaluate(() => {
    const attr = (el, key) => Number(el.getAttribute(key));
    const entries = (selector, read) => Object.fromEntries([...document.querySelectorAll('.sequence-workspace '+selector)].map(g => [g.dataset.id, read(g)]));
    return {
      columns: entries('.dsd-lifeline', g => attr(g.querySelector('line'),'x1')),
      arrows: entries('.dsd-message', g => ['x1','x2','y1'].map(k=>attr(g.querySelector('.dsd-message-hit'),k))),
      frames: entries('.dsd-fragment', g => ['x','y','width','height'].map(k=>attr(g.querySelector('.dsd-fragment-rect'),k))),
    };
  });
  const a = await driver.elementCenter('.dsd-lifeline[data-id="A"] .dsd-lifeline-box');
  const b = await driver.elementCenter('.dsd-lifeline[data-id="B"] .dsd-lifeline-box');
  await driver.drag(a,{x:b.x+55,y:a.y});
  let state = await geometry();
  assert.ok(state.columns.A > state.columns.B);
  for (const m of data.messages) assert.deepEqual(state.arrows[m.id].slice(0,2),[state.columns[m.sender],state.columns[m.receiver]]);
  const innerLine = await driver.elementCenter('.dsd-message[data-id="occ8"] .dsd-message-line');
  const oldY = state.arrows.occ8[2];
  await driver.drag(innerLine,{x:innerLine.x,y:innerLine.y+190});
  state = await geometry();
  assert.ok(state.arrows.occ8[2] > oldY+100);
  const inside = ([x,y,w,h], px,py) => px>=x && px<=x+w && py>=y && py<=y+h;
  for (const f of data.fragments) for (const id of f.messageIds) {
    const [start,end,y] = state.arrows[id];
    assert.ok(inside(state.frames[f.id],start,y) && inside(state.frames[f.id],end,y),f.id+' / '+id);
  }
  const [x,y0,w,h] = state.frames['f-consider'];
  assert.ok(inside(state.frames['f-par'],x,y0) && inside(state.frames['f-par'],x+w,y0+h));
  const selector='.sequence-workspace .dsd-message[data-id="occ5"] .dsd-message-line';
  const y=()=>driver.evaluate(s=>Number(document.querySelector(s).getAttribute('y1')),selector);
  const initial=await y();
  const p=await driver.elementCenter(selector);
  await driver.drag(p,{x:p.x,y:p.y+20});
  const moved=await y();
  const beforeSave=await geometry();
  assert.notEqual(moved,initial);
  await driver.evaluate(()=>[...document.querySelectorAll('.sequence-workspace button')].find(b=>b.textContent.includes('Save to Browser')).click());
  await driver.evaluate(()=>[...document.querySelectorAll('.sequence-workspace button')].find(b=>b.textContent.includes('Load Preset')).click());
  assert.deepEqual(await geometry(),beforeSave);
  for (const [index, name] of ['State Machine', 'Sequence', 'Activity'].entries()) {
    await t.test(name + ' shortcut downloads JSON and Open JSON restores the file', async () => {
      await driver.evaluate(i => document.querySelectorAll('[role=tab]')[i].click(), index);
      const current = '.workspace-slot:not([hidden])';
      if (index === 0) await driver.evaluate(s => [...document.querySelector(s).querySelectorAll('button')].find(b => b.textContent.trim() === 'Load Preset').click(), current);
      async function download(shortcut) {
        const dir = await mkdtemp(join(tmpdir(), 'jk-json-'));
        t.after(() => rm(dir, {recursive:true,force:true}));
        await cdp.send('Page.setDownloadBehavior', {behavior:'allow', downloadPath:dir});
        if (shortcut) {
          for (const type of ['keyDown','keyUp']) await cdp.send('Input.dispatchKeyEvent',{type,modifiers:2,key:'s',code:'KeyS',windowsVirtualKeyCode:83});
        } else await driver.click(current+' [data-save-json]');
        const file = await until(async () => (await readdir(dir)).find(f=>f.endsWith('.json')), 'expected downloaded JSON');
        const path = join(dir,file);
        return {path, model:JSON.parse(await readFile(path,'utf8'))};
      }
      const first = await download(true);
      cdp.on('Page.javascriptDialogOpening', () => cdp.send('Page.handleJavaScriptDialog',{accept:true}));
      const input = current + (index===2 ? ' #file-input' : ' input[aria-label="Open JSON"]');
      const {root} = await cdp.send('DOM.getDocument');
      const {nodeId} = await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:input});
      const imported = join(dirname(first.path),'roundtrip-proof.json');
      await copyFile(first.path,imported);
      await cdp.send('DOM.setFileInputFiles',{nodeId,files:[imported]});
      if(index!==2) await until(()=>driver.evaluate(s=>/已匯入|還原|載入儲存檔完成/.test(document.querySelector(s).innerText),current),'JSON loaded');
      if(index===2) await until(()=>driver.evaluate(()=>document.querySelector('.activity-workspace #doc-name')?.value === 'roundtrip-proof'), 'Activity JSON restored');
      const second = await download(false);
      if(index===2) {
        delete first.model.meta.savedAt;
        delete second.model.meta.savedAt;
      }
      assert.deepEqual(second.model,first.model);
    });
  }
});








