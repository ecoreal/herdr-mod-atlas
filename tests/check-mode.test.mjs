import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { message } from "../mods/mod-atlas/i18n.js";

const source = (await readFile(new URL("../mods/mod-atlas/main.js", import.meta.url), "utf8"))
  .replace(/^import .*;\n/gm, "")
  .replace("export default class ModAtlas", "return class ModAtlas");

test("native check initializes the view without file scans, background tasks or recursive checks", () => {
  const Mod = new Function("View", "checking", "ScrollHandle", "InputState", "message", source)(
    class {}, () => true,
    { new: () => ({ scroll_to_item() {} }) },
    { new: () => ({ on() {}, focus() { assert.fail("check must not steal focus"); } }) },
    message,
  );
  const view = new Mod();
  view.refresh = () => assert.fail("check scanned plugins");
  view.init({}, { focus_handle: () => ({}), spawn: () => assert.fail("check started a background task") });
  assert.deepEqual(view.mods, []);
  assert.equal(view.checkingId, null);
});
