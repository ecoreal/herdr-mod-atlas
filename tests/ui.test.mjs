import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as catalog from "../mods/mod-atlas/catalog.js";
import { message, messageKeys } from "../mods/mod-atlas/i18n.js";
import { readPreferences, writePreferences } from "../mods/mod-atlas/preferences.js";

const source = (await readFile(new URL("../mods/mod-atlas/main.js", import.meta.url), "utf8"))
  .replace(/^import .*;\n/gm, "")
  .replace("export default class ModAtlas", "return class ModAtlas");
const createClass = new Function("dependencies", "const { " + [
  "View", "div", "svg", "v_flex", "h_flex", "InputState", "Input", "ScrollHandle", "fs", "appHome", "checking",
  "closeOverlay", "exec", "keys", "nextCommand", "props", "theme", "scanCatalog", "filterMods", "modShortcuts",
  "checkResult", "catalogCounts", "buildReport", "message", "readPreferences", "writePreferences", "localStorage",
].join(", ") + " } = dependencies;\n" + source);

// Stable builder whose child collection does not shadow the native children() method.
function nativeElement(type) {
  const node = { type, nodes: [], handlers: {}, attrs: {} };
  let proxy;
  proxy = new Proxy(node, { get(target, key) {
    if (key in target) return target[key];
    if (key === "child") return (child) => { node.nodes.push(child); return proxy; };
    if (key === "children") return (children) => { node.nodes.push(...children); return proxy; };
    if (key === "when") return (condition, body) => condition ? body(proxy) : proxy;
    if (String(key).startsWith("on_")) return (handler) => { node.handlers[key] = handler; return proxy; };
    return (...args) => { node.attrs[key] = args; return proxy; };
  }});
  return proxy;
}

const mods = [
  { id: "atlas", title: "Atlas", description: "Plugin catalog", version: "1.0", packageName: "atlas", path: "/mods/a; echo x", kind: "custom", issues: [], notes: [], entry: "main.js" },
  { id: "broken", title: "Broken", description: "", version: "", packageName: "", path: "/mods/broken", kind: "custom", issues: ["Missing entry"], notes: [], entry: "" },
  { id: "files", title: "Files", description: "", version: "", packageName: "", path: "/mods/files", kind: "builtin", issues: [], notes: [], entry: "main.js" },
];

function harness(options = {}) {
  const queue = [], inputs = [], scrolls = [], clipboard = [], timers = [], writes = [];
  const data = new Map(Object.entries(options.storage || {}));
  let nativeCheck = options.checking ?? false;
  const state = { notifications: 0, stopped: 0, focus: 0 };
  const storage = options.storageObject || { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); writes.push([key, value]); } };
  const cx = {
    focus_handle: () => ({ focus: () => state.focus++ }),
    notify: () => state.notifications++, stop_propagation: () => state.stopped++,
    spawn: (fn) => { queue.push(fn); return { cancel() {} }; },
    write_to_clipboard: (value) => clipboard.push(value),
    timer: { after: (_ms, fn) => { const task = { fn, cancelled: false, cancel() { this.cancelled = true; } }; timers.push(task); return task; } },
  };
  const Mod = createClass({
    ...catalog, View: class {}, div: () => nativeElement("div"), svg: () => nativeElement("svg"),
    v_flex: () => nativeElement("v"), h_flex: () => nativeElement("h"),
    Input: { new: () => nativeElement("input") },
    InputState: { new: ({ value = "", placeholder }) => {
      const input = { value: () => value, placeholder, handlers: {}, released: false,
        on(event, fn) { this.handlers[event] = fn; },
        focus() { this.handlers.focus?.({}, cx); }, blur() { this.handlers.blur?.({}, cx); },
        release() { this.released = true; },
        set_value(next) { value = next; this.handlers.change?.({}, cx); },
      };
      inputs.push(input); return input;
    } },
    ScrollHandle: { new: () => { const scroll = { last: null, released: false, scroll_to_item(index) { this.last = index; }, release() { this.released = true; } }; scrolls.push(scroll); return scroll; } },
    fs: {}, appHome: () => "/test", checking: () => nativeCheck, closeOverlay() {},
    exec: options.exec || (async () => ({ code: 0, stdout: "passed" })), keys: () => [],
    nextCommand: () => new Promise(() => {}), props: () => ({ overlay: "test" }),
    theme: () => new Proxy({}, { get: (_, key) => key }),
    scanCatalog: options.scanCatalog || (async () => ({ mods, warnings: [] })),
    message, readPreferences, writePreferences, localStorage: storage,
  });
  const view = new Mod();
  view.init({}, cx);
  return { view, cx, queue, inputs, scrolls, state, clipboard, timers, writes, data,
    setChecking(value) { nativeCheck = value; },
    async ready() { await queue.shift()(cx); },
  };
}

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.attrs?.id?.[0] === id) return node;
  for (const child of node.nodes || []) { const match = find(child, id); if (match) return match; }
  return null;
}

test("check mode does not read storage, scan, focus, or start tasks", () => {
  const h = harness({ checking: true, storageObject: new Proxy({}, { get() { assert.fail("check touched storage"); } }) });
  assert.equal(h.queue.length, 0);
  assert.equal(h.state.focus, 0);
  assert.equal(h.view.inputFocused, false);
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.view.mods, []);
  assert.ok(h.view.render());
});

test("preferences restore validated language, scope and selected item", async () => {
  const h = harness({ storage: { "mod-atlas.preferences.v1": JSON.stringify({ language: "en", scope: "custom", selected: "broken" }) } });
  await h.ready();
  assert.equal(h.view.language, "en");
  assert.equal(h.view.scope, "custom");
  assert.equal(h.view.selected, "broken");
  assert.match(h.inputs[0].placeholder, /Search/);
  h.view.setScope("issues", h.cx);
  assert.deepEqual(h.view.rows().map((mod) => mod.id), ["broken"]);
  assert.equal(JSON.parse(h.writes.at(-1)[1]).scope, "issues");
});

test("refresh is serialized and clears old results before new metadata arrives", async () => {
  const h = harness();
  const pendingCount = h.queue.length;
  h.view.refresh(h.cx);
  assert.equal(h.queue.length, pendingCount);
  await h.ready();
  h.view.checks.atlas = { ok: true };
  h.view.refresh(h.cx);
  assert.deepEqual(h.view.checks, {});
  assert.equal(h.view.loading, true);
  h.view.checkSelected(h.cx);
  assert.equal(h.view.checkingId, null);
});

test("checks use one argv path, reject duplicates and display sanitized failures", async () => {
  const calls = [];
  const h = harness({ exec: async (...args) => { calls.push(args); return { code: 1, stderr: "\u001b[31mInvalid\u001b[0m" }; } });
  await h.ready();
  h.queue.length = 0;
  h.view.checkSelected(h.cx);
  h.view.checkSelected(h.cx);
  h.view.refresh(h.cx);
  assert.equal(h.queue.length, 1);
  await h.queue.shift()(h.cx);
  assert.deepEqual(calls[0], ["herdr-app", ["check", "/mods/a; echo x"], { timeout: 30000 }]);
  assert.equal(h.view.checks.atlas.ok, false);
  assert.equal(h.view.checks.atlas.output, "Invalid");
});

test("late checks cannot mutate or notify a closed view", async () => {
  let finish;
  const h = harness({ exec: () => new Promise((resolve) => { finish = resolve; }) });
  await h.ready(); h.queue.length = 0;
  h.view.checkSelected(h.cx);
  const task = h.queue.shift()(h.cx);
  h.view.close();
  const before = h.state.notifications;
  finish({ code: 0, stdout: "passed" });
  await task;
  assert.equal(h.state.notifications, before);
  assert.deepEqual(h.view.checks, {});
  assert.equal(h.inputs[0].released, true);
  assert.equal(h.scrolls[0].released, true);
});

test("late directory scans cannot replace the catalog or notify after close", async () => {
  let finish;
  const h = harness({ scanCatalog: () => new Promise((resolve) => { finish = resolve; }) });
  const task = h.queue.shift()(h.cx);
  h.view.close(); const before = h.state.notifications;
  finish({ mods, warnings: [] });
  await task;
  assert.deepEqual(h.view.mods, []);
  assert.equal(h.state.notifications, before);
});

test("copy is explicit, selected-only, and feedback timers are cancelled on close", async () => {
  const h = harness(); await h.ready();
  assert.equal(h.clipboard.length, 0);
  h.view.copySelected(h.cx, true);
  assert.deepEqual(h.clipboard, [mods[0].path]);
  h.view.copySelected(h.cx);
  assert.match(h.clipboard[1], /Atlas/);
  assert.doesNotMatch(h.clipboard[1], /Broken|\/mods\/files/);
  assert.equal(h.timers[0].cancelled, true);
  h.view.close();
  assert.equal(h.timers[1].cancelled, true);
});

test("search editing keeps navigation keys; list navigation and find shortcuts work", async () => {
  const h = harness(); await h.ready();
  h.view.onKey({ key: "end", keystroke: "end", modifiers: {} }, h.cx);
  assert.equal(h.view.selected, "atlas");
  h.view.input.blur();
  h.view.onKey({ key: "end", keystroke: "end", modifiers: {} }, h.cx);
  assert.equal(h.view.selected, "files");
  h.view.onKey({ key: "home", keystroke: "ctrl-home", modifiers: { control: true } }, h.cx);
  assert.equal(h.view.selected, "files");
  h.view.onKey({ key: "f", keystroke: "cmd-f", modifiers: { platform: true } }, h.cx);
  assert.equal(h.view.inputFocused, true);
});

test("language switch preserves query and recreates localized input, guarded while working", async () => {
  const h = harness();
  h.view.switchLanguage(h.cx);
  assert.equal(h.view.language, "zh");
  await h.ready();
  h.view.input.set_value("atlas");
  h.view.switchLanguage(h.cx);
  assert.equal(h.view.language, "en");
  assert.equal(h.inputs[0].released, true);
  assert.equal(h.view.input.value(), "atlas");
  assert.match(h.view.input.placeholder, /Search/);
});

test("compact layout switches list/details and returns to a two-column layout", async () => {
  const h = harness(); await h.ready();
  let tree = h.view.render();
  assert.ok(find(tree, "mod-list")); assert.ok(find(tree, "mod-details"));
  tree.handlers.on_size_change({ width: 500, height: 600 }, h.cx);
  tree = h.view.render();
  assert.ok(find(tree, "mod-list")); assert.equal(find(tree, "mod-details"), null);
  h.view.select("atlas", h.cx, true);
  tree = h.view.render();
  assert.equal(find(tree, "mod-list"), null); assert.ok(find(tree, "mod-details"));
  find(tree, "back").handlers.on_click({}, h.cx);
  assert.ok(find(h.view.render(), "mod-list"));
  tree.handlers.on_size_change({ width: 920, height: 660 }, h.cx);
  assert.ok(find(h.view.render(), "mod-details"));
});

test("invalid or unavailable preference storage falls back safely", () => {
  for (const raw of ["{oops", "null", "[]", "42", JSON.stringify({ language: "invalid", scope: "invalid", selected: 3 })]) {
    assert.deepEqual(readPreferences({ getItem: () => raw }), { language: "zh", scope: "all", selected: null });
  }
  assert.doesNotThrow(() => writePreferences({ setItem() { throw new Error("disk full"); } }, { language: "en", scope: "all", selected: null }));
});

test("both interface languages contain every message and interpolate counts", () => {
  for (const key of messageKeys) {
    assert.notEqual(message("zh", key), key);
    assert.notEqual(message("en", key), key);
  }
  assert.match(message("en", "showing", { shown: 2, total: 10 }), /2 \/ 10/);
});
