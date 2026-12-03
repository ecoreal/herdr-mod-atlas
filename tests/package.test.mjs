import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const json = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

test("release metadata and default opening command agree", async () => {
  const pkg = await json("../package.json");
  const mod = await json("../mods/mod-atlas/mod.json");
  const keys = await json("../keys.json");
  assert.equal(pkg.name, "herdr-mod-atlas");
  assert.equal(mod.title, "Herdr Mod Atlas");
  assert.equal(mod.version, pkg.version);
  assert.equal(pkg.license, "MIT");
  assert.equal(mod.palette[0].args.name, "mod-atlas");
  assert.equal(keys.global["ctrl-shift-m"], "mod.open:mod-atlas");
});
