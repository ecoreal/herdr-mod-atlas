import { test } from "node:test";
import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanCatalog, filterMods, modShortcuts, checkResult, catalogCounts, buildReport } from "../mods/mod-atlas/catalog.js";

const fs = {
  readdir: nodeFs.readdir,
  readFile: nodeFs.readFile,
  exists: async (path) => { try { await nodeFs.access(path); return true; } catch { return false; } },
};

async function fixture(t, files) {
  const root = await nodeFs.mkdtemp(join(tmpdir(), "herdr-mod-atlas-test-"));
  t.after(() => nodeFs.rm(root, { recursive: true, force: true }));
  await nodeFs.mkdir(join(root, "mods"));
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, name);
    await nodeFs.mkdir(join(path, ".."), { recursive: true });
    await nodeFs.writeFile(path, typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

test("catalog reads installation versions, distinguishes built-ins, and never loads mod code", async (t) => {
  const root = await fixture(t, {
    "installed.json": { files: { "main.js": "hash" } },
    "mods/files/mod.json": { title: "Files" },
    "mods/files/main.js": "throw new Error('must not run while browsing')",
    "mods/agent-resume/mod.json": { title: "Agent resume", place: "none" },
    "mods/agent-resume/main.js": "throw new Error('must not run while browsing')",
    "mods/agent-resume/.agent-resume-install.json": { package: "herdr-agent-resume", version: "0.4.2" },
    "mods/notes.txt": "this is not a mod",
    "mods/.staging/main.js": "ignored",
  });
  const { mods, warnings } = await scanCatalog(root, fs);
  assert.deepEqual(warnings, []);
  assert.deepEqual(mods.map(({ id, kind, version }) => ({ id, kind, version })), [
    { id: "agent-resume", kind: "custom", version: "0.4.2" },
    { id: "files", kind: "builtin", version: "" },
  ]);
});

test("one broken manifest or missing entry does not hide other mods", async (t) => {
  const root = await fixture(t, {
    "installed.json": {},
    "mods/broken/mod.json": "{ broken JSON",
    "mods/broken/main.js": "",
    "mods/empty/mod.json": { title: "No entry" },
    "mods/link/mod.json": { link_handlers: [{ kind: "file", pattern: ".*" }] },
    "mods/link/link.js": "export function handleLink() {}",
    "mods/defaults/main.js": "",
  });
  const { mods } = await scanCatalog(root, fs);
  assert.equal(mods.length, 4);
  assert.match(mods.find((mod) => mod.id === "broken").issues[0], /mod.json/);
  assert.match(mods.find((mod) => mod.id === "empty").issues[0], /缺少入口文件/);
  assert.deepEqual(mods.find((mod) => mod.id === "link").issues, []);
  assert.equal(mods.find((mod) => mod.id === "defaults").notes.length, 1);
});

test("missing built-in manifest gives unknown provenance, never false custom status", async (t) => {
  const root = await fixture(t, { "mods/a/main.js": "" });
  const { mods, warnings } = await scanCatalog(root, fs);
  assert.equal(mods[0].kind, "unknown");
  assert.equal(warnings.length, 1);
});

test("shortcut matching is exact and understands object bindings", () => {
  const keys = [
    { section: "global", keys: "ctrl-shift-r", action: "mod.open:agent-resume" },
    { section: "global", keys: "wrong", action: "mod.open:agent-resume-plus" },
    { section: "terminal", keys: "f7", action: JSON.stringify({ command: "mod.open", args: { name: "agent-resume" } }) },
    { section: "global", keys: "f8", action: "agent-resume.status" },
    { section: "global", keys: "bad", action: "{bad" },
  ];
  assert.deepEqual(modShortcuts(keys, "agent-resume").map((key) => key.keys), ["ctrl-shift-r", "f7", "f8"]);
});

test("search combines words and provenance, check output retains failures", () => {
  const mods = [{ id: "agent-resume", title: "Agent resume", version: "0.4.2", kind: "custom" },
    { id: "agents", title: "Agents", kind: "builtin" }];
  assert.deepEqual(filterMods(mods, "agent 0.4", "custom"), [mods[0]]);
  assert.deepEqual(filterMods(mods, "resume", "builtin"), []);
  assert.equal(checkResult({ code: 1, stdout: "", stderr: "Parse error" }).ok, false);
  assert.match(checkResult({ code: 0, stdout: "passed", stderr: "" }).output, /passed/);
});

test("malformed registry shapes never mislabel installed mods as custom", async (t) => {
  for (const registry of [["a"], { a: null }, { a: "hash" }, { a: { "main.js": 123 } }, "{bad"]) {
    const root = await fixture(t, { "installed.json": registry, "mods/a/main.js": "" });
    const { mods, warnings } = await scanCatalog(root, fs, "en");
    assert.equal(mods[0].kind, "unknown");
    assert.match(warnings[0], /registry unavailable/);
  }
});

test("unknown and issue filters, path search, and counts agree", () => {
  const mods = [
    { id: "a", kind: "custom", path: "/home/my mods", packageName: "example-package", issues: ["broken"] },
    { id: "b", kind: "builtin", issues: [] },
    { id: "c", kind: "unknown", issues: ["broken too"] },
  ];
  assert.deepEqual(catalogCounts(mods), { all: 3, custom: 1, builtin: 1, unknown: 1, issues: 2 });
  assert.deepEqual(filterMods(mods, "", "unknown"), [mods[2]]);
  assert.deepEqual(filterMods(mods, "", "issues"), [mods[0], mods[2]]);
  assert.deepEqual(filterMods(mods, "example-package /home", "issues"), [mods[0]]);
  assert.deepEqual(filterMods(mods, null), mods);
});

test("array metadata and unsupported manifest field types remain isolated", async (t) => {
  const root = await fixture(t, {
    "installed.json": {},
    "mods/array/main.js": "",
    "mods/array/mod.json": [],
    "mods/wrong/main.js": "",
    "mods/wrong/mod.json": { title: [], version: 123, description: {}, palette: [{}], link_handlers: true, place: "anywhere" },
    "mods/wrong/package.json": [],
    "mods/valid/main.js": "",
    "mods/valid/mod.json": { title: "Good" },
  });
  const { mods } = await scanCatalog(root, fs, "en");
  assert.equal(mods.length, 3);
  assert.match(mods.find((mod) => mod.id === "array").issues[0], /object/);
  const bad = mods.find((mod) => mod.id === "wrong");
  assert.equal(bad.title, "wrong");
  assert.equal(bad.issues.length, 6);
  assert.match(bad.notes[0], /package.json/);
  assert.deepEqual(mods.find((mod) => mod.id === "valid").issues, []);
});

test("missing or unreadable mods directory returns a useful empty catalog", async (t) => {
  const root = await fixture(t, { "installed.json": {} });
  await nodeFs.rmdir(join(root, "mods"));
  const missingResult = await scanCatalog(root, fs, "en");
  assert.deepEqual(missingResult.mods, []);
  assert.match(missingResult.warnings[0], /has not been created/);
  const denied = { ...fs, readdir: async () => { throw new Error("EACCES permission denied"); } };
  const deniedResult = await scanCatalog(root, denied, "en");
  assert.match(deniedResult.warnings[0], /Cannot read.*EACCES/);
});

test("an unreadable mod remains visible without hiding neighboring mods", async (t) => {
  const root = await fixture(t, { "installed.json": {}, "mods/bad/main.js": "", "mods/good/main.js": "" });
  const denied = { ...fs, readdir: async (path, options) => {
    if (path.endsWith("/mods/bad")) throw new Error("EACCES permission denied");
    return fs.readdir(path, options);
  } };
  const { mods } = await scanCatalog(root, denied, "en");
  assert.equal(mods.length, 2);
  assert.match(mods.find((mod) => mod.id === "bad").issues[0], /Cannot read mod directory/);
  assert.deepEqual(mods.find((mod) => mod.id === "good").issues, []);
});

test("scanner preserves literal shell metacharacters and strips metadata control characters", async (t) => {
  const name = "quote' ; $(touch NEVER)";
  const root = await fixture(t, {
    "installed.json": {},
    ["mods/" + name + "/main.js"]: "throw new Error('not run')",
    ["mods/" + name + "/mod.json"]: { title: "Hello\u001b\u0000\u202eWorld\nTest", description: "safe\tmetadata", version: "0.2.0" },
  });
  const { mods } = await scanCatalog(root, fs);
  assert.equal(mods.length, 1);
  assert.equal(mods[0].id, name);
  assert.equal(mods[0].path, join(root, "mods", name));
  assert.equal(mods[0].title, "HelloWorld Test");
  assert.equal(mods[0].description, "safe metadata");
});

test("scanner skips filesystem symlink entries rather than following them", async (t) => {
  const root = await fixture(t, { "installed.json": {}, "mods/real/main.js": "", "outside/mod.json": { title: "Outside" }, "outside/main.js": "" });
  await nodeFs.symlink(join(root, "outside"), join(root, "mods", "linked"));
  await nodeFs.symlink(join(root, "outside", "mod.json"), join(root, "mods", "real", "mod.json"));
  const { mods } = await scanCatalog(root, fs);
  assert.deepEqual(mods.map((mod) => mod.id), ["real"]);
  assert.equal(mods[0].title, "real");
});

test("shortcut matching tolerates malformed bindings and native object actions", () => {
  const keys = [null, undefined, false, { action: "mod.open:a" }, { keys: "f1", action: { command: "mod.open", args: { name: "a" } } },
    { keys: "f2", action: { command: "a.refresh" } }, { keys: "f3", action: "mod.open:ab" }, { keys: "f4", action: "ab.refresh" }];
  assert.deepEqual(modShortcuts(keys, "a").map((key) => key.keys), ["f1", "f2"]);
  assert.deepEqual(modShortcuts(null, "a"), []);
  assert.deepEqual(modShortcuts(keys, ""), []);
});

test("check output removes terminal escapes and bounds long output while preserving its tail", () => {
  const result = checkResult({ code: 1, stdout: "\u001b[31mError\u001b[0m\r\n\u001b]0;Bad title\u0007Details\u0000\u202e", stderr: "stderr" });
  assert.equal(result.output, "Error\nDetails\nstderr");
  assert.equal(result.ok, false);
  const long = checkResult({ code: 0, stdout: "x".repeat(7000) + "the end" });
  assert.equal(long.output.length, 6000);
  assert.match(long.output, /^\[… truncated …\]/);
  assert.match(long.output, /the end$/);
  assert.equal(checkResult(null).output, "Exit code: unknown");
});

test("selected-mod report includes declared metadata and qualifies initial-load checks", () => {
  const mod = { id: "a", title: "Alpha", version: "1.2.3", packageName: "example-a", path: "/mods/a", kind: "custom", entry: "main.js", issues: ["missing config"], notes: ["note"] };
  const bindings = [{ section: "global", keys: "f1", action: "mod.open:a" }];
  const report = buildReport(mod, bindings, { ok: true, output: "passed", at: "12:00" });
  assert.match(report, /Herdr Mod Atlas/);
  assert.match(report, /Shortcuts: f1 \(global\)/);
  assert.match(report, /Metadata issues: 1\n- missing config/);
  assert.match(report, /Initial-load check: Passed/);
  assert.match(report, /not complete behavior or a security audit/);
  assert.match(buildReport(mod, [], null, "zh"), /初始加载检查: 未运行/);
  assert.equal(buildReport(null), "");
});

test("scanner limits parallel metadata reads for large catalogs", async (t) => {
  const files = { "installed.json": {} };
  for (let i = 0; i < 32; i++) {
    files["mods/mod-" + i + "/main.js"] = "";
    files["mods/mod-" + i + "/mod.json"] = { title: "Mod " + i };
  }
  const root = await fixture(t, files);
  let active = 0, maximum = 0;
  const tracked = { ...fs, readFile: async (...args) => {
    active++;
    maximum = Math.max(maximum, active);
    try { return await fs.readFile(...args); } finally { active--; }
  } };
  const { mods } = await scanCatalog(root, tracked);
  assert.equal(mods.length, 32);
  assert.ok(maximum <= 8, "maximum metadata read concurrency: " + maximum);
});
