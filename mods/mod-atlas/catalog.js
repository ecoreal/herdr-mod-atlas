// Metadata only: never import, read, or initialize another mod's JavaScript.
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clean = (value) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "") : "";
const text = (value, max = 2000) => clean(value).replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
const message = (error) => text(String(error?.message || error));
const missing = (error) => /ENOENT|no such file|not found|cannot find/i.test(String(error?.message || error));
const safeName = (value) => typeof value === "string" && value !== "." && value !== ".." && !/[\\/\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value);

async function jsonFile(fs, path) {
  try {
    const source = await fs.readFile(path, "utf8");
    if (source.length > 1024 * 1024) return { value: null, error: "JSON exceeds 1 MiB" };
    const value = JSON.parse(source);
    if (!object(value)) return { value: null, error: "JSON must contain an object" };
    return { value, error: null };
  } catch (error) { return { value: null, error: message(error) }; }
}

function matchesAction(action, name) {
  if (typeof action === "string") {
    if (action === "mod.open:" + name || action.startsWith(name + ".")) return true;
    try { action = JSON.parse(action); } catch { return false; }
  }
  return object(action) && ((action.command === "mod.open" && action.args?.name === name)
    || (typeof action.command === "string" && action.command.startsWith(name + ".")));
}

export function modShortcuts(bindings, name) {
  if (!Array.isArray(bindings) || !text(name)) return [];
  return bindings.filter((binding) => object(binding) && typeof binding.keys === "string"
    && matchesAction(binding.action, name))
    .map(({ section, keys, action }) => ({ section: text(section), keys: text(keys), action }));
}

export function filterMods(mods, query = "", scope = "all") {
  const words = text(query).toLowerCase().split(/\s+/).filter(Boolean);
  return mods.filter((mod) => (scope === "all" || (scope === "issues" ? mod.issues?.length > 0 : mod.kind === scope))
    && words.every((word) => [mod.id, mod.title, mod.description, mod.version, mod.packageName, mod.path]
      .join(" ").toLowerCase().includes(word)));
}

export function catalogCounts(mods) {
  const counts = { all: mods.length, custom: 0, builtin: 0, unknown: 0, issues: 0 };
  for (const mod of mods) {
    if (["custom", "builtin", "unknown"].includes(mod.kind)) counts[mod.kind]++;
    if (mod.issues?.length) counts.issues++;
  }
  return counts;
}

async function mapLimited(items, action, limit = 8) {
  const result = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      result[index] = await action(items[index]);
    }
  }));
  return result;
}

export async function scanCatalog(root, fs, locale = "zh") {
  const say = (zh, en) => locale === "en" ? en : zh;
  const warnings = [];
  const installed = await jsonFile(fs, root + "/installed.json");
  const registry = installed.value && Object.values(installed.value).every((files) => object(files)
    && Object.values(files).every((hash) => typeof hash === "string")) ? installed.value : null;
  if (!registry) warnings.push(say("内置组件清单不可用，未确认的来源将标为“未知”。", "Built-in registry unavailable; unconfirmed origins are marked unknown."));
  let entries;
  try { entries = await fs.readdir(root + "/mods", { withFileTypes: true }); }
  catch (error) {
    warnings.push(missing(error)
      ? say("尚未创建 mods 目录。", "The mods directory has not been created yet.")
      : say("无法读取 mods 目录：" + message(error), "Cannot read the mods directory: " + message(error)));
    return { mods: [], warnings };
  }
  // Directory entries avoid probing regular files or known directory links as mods.
  const names = entries.filter((entry) => safeName(entry.name) && !entry.name.startsWith(".")
    && entry.isDirectory() && !(typeof entry.isSymbolicLink === "function" && entry.isSymbolicLink())).map((entry) => entry.name);
  const kindFor = (id) => registry ? (Object.hasOwn(registry, id) ? "builtin" : "custom") : "unknown";
  const rows = await mapLimited(names, async (id) => {
    const path = root + "/mods/" + id;
    const row = { id, title: id, description: "", version: "", packageName: "", path,
      kind: kindFor(id), issues: [], notes: [], entry: "", manifest: {} };
    const { issues, notes } = row;
    let children;
    try { children = await fs.readdir(path, { withFileTypes: true }); }
    catch (error) {
      issues.push(say("无法读取插件目录：" + message(error), "Cannot read mod directory: " + message(error)));
      return row;
    }
    const files = new Set(children.filter((entry) => safeName(entry.name) && !entry.isDirectory()
      && !(typeof entry.isSymbolicLink === "function" && entry.isSymbolicLink())).map((entry) => entry.name));
    const manifestFile = files.has("mod.json") ? await jsonFile(fs, path + "/mod.json") : { value: null, error: null };
    const manifest = manifestFile.value || {};
    if (manifestFile.error) issues.push("mod.json: " + manifestFile.error);
    else if (!manifestFile.value) notes.push(say("未声明 mod.json，将使用 Herdr 的默认设置。", "No mod.json; Herdr defaults apply."));
    const main = files.has("main.js"), link = files.has("link.js");
    if (!main && !link) issues.push(say("缺少入口文件 main.js 或 link.js。", "Missing entry file main.js or link.js."));
    if (Array.isArray(manifest.link_handlers) && manifest.link_handlers.length && !link) issues.push(say("声明了链接处理器，但缺少 link.js。", "Link handlers declared, but link.js is missing."));
    if (manifest.link_handlers !== undefined && !Array.isArray(manifest.link_handlers)) issues.push(say("mod.json 的 link_handlers 必须是数组。", "mod.json link_handlers must be an array."));
    if (manifest.palette !== undefined && !Array.isArray(manifest.palette)) issues.push(say("mod.json 的 palette 必须是数组。", "mod.json palette must be an array."));
    else if (manifest.palette?.some((entry) => !object(entry) || !text(entry.title) || !text(entry.command)
      || (entry.args !== undefined && !object(entry.args)))) issues.push(say("mod.json 的 palette 包含无效的命令项。", "mod.json palette contains an invalid command entry."));
    if (manifest.place !== undefined && !["none", "left", "right", "top", "bottom"].includes(manifest.place)) issues.push(say("mod.json 的 place 不是有效位置。", "mod.json place is not a valid position."));
    for (const field of ["title", "description", "version"]) {
      if (manifest[field] !== undefined && typeof manifest[field] !== "string") issues.push(say("mod.json 的 " + field + " 必须是字符串。", "mod.json " + field + " must be a string."));
    }
    const packageFile = files.has("package.json") ? await jsonFile(fs, path + "/package.json") : { value: null, error: null };
    if (packageFile.error) notes.push(say("package.json 无法读取：" + packageFile.error, "Cannot read package.json: " + packageFile.error));
    const pkg = packageFile.value || {};
    row.version = text(manifest.version, 100) || text(pkg.version, 100);
    row.packageName = text(pkg.name, 200);
    for (const name of [...files].filter((name) => /^\..*-install\.json$/.test(name)).sort().slice(0, 8)) {
      const marker = await jsonFile(fs, path + "/" + name);
      if (marker.error) { notes.push(say(name + " 无法读取。", "Cannot read " + name + ".")); continue; }
      row.version ||= text(marker.value?.version, 100);
      row.packageName ||= text(marker.value?.package, 200);
    }
    row.title = text(manifest.title, 160) || text(pkg.displayName, 160) || id;
    row.description = text(manifest.description) || text(pkg.description);
    row.entry = [main && "main.js", link && "link.js"].filter(Boolean).join(" + ");
    row.manifest = manifest;
    return row;
  });
  const priority = { custom: 0, unknown: 1, builtin: 2 };
  return { mods: rows.sort((a, b) => priority[a.kind] - priority[b.kind] || a.id.localeCompare(b.id)), warnings };
}

export function checkResult(result) {
  const raw = [result?.stdout, result?.stderr].filter((value) => typeof value === "string").join("\n");
  // Strip CSI/OSC terminal escapes before displaying subprocess output as plain text.
  const output = clean(raw.replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\u001b[@-_]/g, "")).replace(/\r\n?/g, "\n").trim();
  const limit = 6000, prefix = "[… truncated …]\n";
  return {
    ok: result?.code === 0,
    output: (output.length > limit ? prefix + output.slice(-(limit - prefix.length)) : output)
      || "Exit code: " + (result?.code ?? "unknown"),
    at: new Date().toLocaleTimeString(),
  };
}

export function buildReport(mod, bindings = [], result = null, locale = "en") {
  if (!mod) return "";
  const say = (zh, en) => locale === "zh" ? zh : en;
  const value = (item) => text(item) || say("未声明", "Not declared");
  const sources = { builtin: say("Herdr 内置", "Herdr built-in"), custom: say("自行安装", "User-installed"), unknown: say("来源未知", "Unknown origin") };
  const shortcuts = modShortcuts(bindings, mod.id).map((key) => key.keys + " (" + (key.section || "global") + ")").join(", ");
  const lines = ["Herdr Mod Atlas — " + say("插件诊断", "Mod diagnostic"),
    say("名称", "Name") + ": " + value(mod.title), "ID: " + value(mod.id),
    say("版本", "Version") + ": " + value(mod.version), say("软件包", "Package") + ": " + value(mod.packageName),
    say("来源", "Origin") + ": " + (sources[mod.kind] || sources.unknown),
    say("目录", "Directory") + ": " + value(mod.path), say("入口", "Entry") + ": " + value(mod.entry),
    say("快捷键", "Shortcuts") + ": " + (shortcuts || say("未绑定", "None")),
    say("元数据问题", "Metadata issues") + ": " + (mod.issues?.length || 0)];
  for (const issue of mod.issues || []) lines.push("- " + text(issue));
  for (const note of mod.notes || []) lines.push(say("提示", "Note") + ": " + text(note));
  lines.push(say("初始加载检查", "Initial-load check") + ": " + (result ? (result.ok ? say("通过", "Passed") : say("失败", "Failed")) : say("未运行", "Not run")));
  if (result) lines.push(say("检查时间", "Checked at") + ": " + value(result.at), result.output || "");
  lines.push(say("检查通过仅代表初始加载正常，不是完整功能验证或安全审计。", "A pass covers initial loading only, not complete behavior or a security audit."));
  return lines.join("\n");
}
