const KEY = "mod-atlas.preferences.v1";
const scopes = ["all", "custom", "builtin", "unknown", "issues"];

export function readPreferences(storage) {
  const defaults = { language: "zh", scope: "all", selected: null };
  try {
    const value = JSON.parse(storage.getItem(KEY));
    if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
    return {
      language: value.language === "en" ? "en" : "zh",
      scope: scopes.includes(value.scope) ? value.scope : "all",
      selected: typeof value.selected === "string" ? value.selected : null,
    };
  } catch { return defaults; }
}

export function writePreferences(storage, { language, scope, selected }) {
  try { storage.setItem(KEY, JSON.stringify({ language, scope, selected })); }
  catch { /* Storage errors must not prevent browsing or checking a mod. */ }
}
