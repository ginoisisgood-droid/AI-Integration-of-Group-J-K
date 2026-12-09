import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeInitialLayout } from "../web/layout/layoutEngine.js";
import { moveLifeline, moveMessage } from "../web/editor/editorState.js";
import { parseImportedJson, serializeLayout } from "../web/persistence/storage.js";
import { renderModelToSvgString } from "../web/renderer/sequenceSvgRenderer.js";

function open(file) {
  return parseImportedJson(readFileSync(new URL("../web/pretty/" + file + ".json", import.meta.url), "utf8"), computeInitialLayout);
}

for (const [file, count] of [["workflow",13], ["messages",10], ["fragments",11]]) {
  test("Pretty / " + file + " reaches the editor, SVG and saved-layout reader", () => {
    const { model, source } = open(file);
    assert.equal(source, "imported-pretty");
    assert.equal(model.messages.length, count);
    assert.equal(new Set(model.messages.map(m => m.id)).size, count);
    assert.ok(renderModelToSvgString(model).includes(model.messages[0].label.split(" ")[0]));
    const restored = parseImportedJson(serializeLayout(model), () => assert.fail("recomputed a snapshot"));
    assert.deepEqual(restored.model, JSON.parse(serializeLayout(model)));
  });
}

test("nested operands, repeated occurrences and interaction filters keep distinct IDs after drag", () => {
  let {model} = open("fragments");
  const parent = model.fragments.find(f => f.type === "par");
  const child = model.fragments.find(f => f.type === "seq");
  assert.equal(child.parentId, parent.id);
  assert.deepEqual(parent.operands[0].messageIds, child.messageIds);
  assert.deepEqual(model.fragments.find(f => f.type === "ignore").interactions, ["i1","i2"]);
  assert.ok(model.messages.filter(m => m.interaction === "i1").length > 1);
  assert.equal(model.references[0].label, "PersistAuditEvent");
  model = moveLifeline(model, "a", 800);
  model = moveMessage(model, child.messageIds[0], 800);
  for (const f of model.fragments.filter(f => f.parentId)) {
    const outer = model.fragments.find(p => p.id === f.parentId);
    assert.ok(outer.x < f.x && outer.y < f.y);
    assert.ok(outer.x + outer.width > f.x + f.width && outer.y + outer.height > f.y + f.height);
  }
});

test("invalid Pretty endpoint produces a readable import error", () => {
  const bad = { algebra: "i . C", model: {participants: [{id:"A"}],
    interactions: {i: {type:"sync",label:"ping",from:"A",to:"missing"}}} };
  assert.throws(() => parseImportedJson(JSON.stringify(bad), computeInitialLayout), /Invalid interaction or endpoint: i/);
});
