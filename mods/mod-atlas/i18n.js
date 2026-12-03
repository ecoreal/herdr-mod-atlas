const messages = {
  zh: {
    subtitle: "本机插件图鉴 · 版本、来源与加载诊断",
    search: "搜索名称、版本、描述或安装路径…",
    refresh: "刷新", reading: "读取中…", close: "关闭",
    all: "全部", custom: "自行安装", builtin: "Herdr 内置", unknown: "来源未知", issues: "配置异常",
    checking: "检查中", passed: "检查通过", failed: "检查失败", unchecked: "未运行检查",
    choose: "选择一个 Mod 查看详情", loading: "正在读取插件…", noMatch: "没有符合条件的 Mod",
    noMods: "尚未发现已安装的 Mod", noDescription: "作者未提供插件简介。",
    version: "版本", undeclared: "未声明", package: "软件包", entry: "入口文件", missing: "未找到",
    folder: "安装目录", shortcuts: "快捷键", unbound: "未绑定",
    diagnostics: "加载检查", runCheck: "运行检查",
    checkHint: "按需执行 Herdr 检查，会调用此插件的初始化代码。通过仅代表初始加载正常。",
    waiting: "正在验证，最多等待 30 秒…",
    copyPath: "复制路径", copyReport: "复制诊断", copied: "已复制到剪贴板", copyFailed: "复制失败：{error}",
    showing: "显示 {shown} / {total} · 刷新清除上次检查结果",
    keyboard: "Ctrl/Cmd+F 搜索 · F5 刷新 · Esc 关闭",
    back: "返回列表", clear: "清空搜索", builtInShort: "内置",
  },
  en: {
    subtitle: "Local mods · Versions, provenance and load diagnostics",
    search: "Search names, versions, descriptions or paths…",
    refresh: "Refresh", reading: "Reading…", close: "Close",
    all: "All", custom: "Custom", builtin: "Built-in", unknown: "Unknown", issues: "Issues",
    checking: "Checking", passed: "Passed", failed: "Failed", unchecked: "Not checked",
    choose: "Select a mod to see its details", loading: "Reading installed mods…", noMatch: "No matching mods",
    noMods: "No installed mods found", noDescription: "No description provided.",
    version: "Version", undeclared: "Undeclared", package: "Package", entry: "Entry", missing: "Not found",
    folder: "Folder", shortcuts: "Shortcuts", unbound: "Unbound",
    diagnostics: "Load diagnostics", runCheck: "Run check",
    checkHint: "Runs Herdr's check on demand, including this mod's initialization code. A pass covers initial loading only.",
    waiting: "Validating, with a 30-second timeout…",
    copyPath: "Copy path", copyReport: "Copy report", copied: "Copied to clipboard", copyFailed: "Copy failed: {error}",
    showing: "Showing {shown} / {total} · Refresh clears check results",
    keyboard: "Ctrl/Cmd+F search · F5 refresh · Esc close",
    back: "Back to list", clear: "Clear search", builtInShort: "Built-in",
  },
};

export function message(language, key, values = {}) {
  let result = messages[language]?.[key] ?? messages.zh[key] ?? key;
  for (const [name, value] of Object.entries(values)) result = result.replaceAll(`{${name}}`, String(value));
  return result;
}

export const messageKeys = Object.keys(messages.zh);
