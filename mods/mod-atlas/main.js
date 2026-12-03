import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import * as fs from "fs/promises";
import { appHome, checking, closeOverlay, exec, keys, nextCommand, props, theme } from "herdr";
import { scanCatalog, filterMods, modShortcuts, checkResult, catalogCounts, buildReport } from "./catalog.js";
import { message } from "./i18n.js";
import { readPreferences, writePreferences } from "./preferences.js";

const SCOPES = ["all", "custom", "builtin", "unknown", "issues"];
const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export default class ModAtlas extends View {
  init(_props, cx) {
    this.mods = [];
    this.warnings = [];
    this.query = "";
    this.language = "zh";
    this.scope = "all";
    this.selected = null;
    this.loading = false;
    this.error = null;
    this.checks = {};
    this.checkingId = null;
    this.closed = false;
    this.compact = false;
    this.detailOpen = false;
    this.notice = null;
    this.inputFocused = false;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    // Native validation must not read storage, scan mods or start work.
    if (!checking()) Object.assign(this, readPreferences(localStorage));
    this.createInput();
    if (checking()) return;
    this.input.focus();
    this.refresh(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (this.closed) return;
        if (command === "refresh") this.refresh(cx);
        else if (command === "check") this.checkSelected(cx);
        else if (SCOPES.includes(command)) this.setScope(command, cx);
        else if (command === "focus") this.focusSearch(cx);
        else if (command === "copy") this.copySelected(cx);
      }
    });
  }

  text(key, values) { return message(this.language, key, values); }

  createInput() {
    this.inputFocused = false;
    this.input = InputState.new({ placeholder: this.text("search"), value: this.query });
    this.input.on("focus", () => { this.inputFocused = true; });
    this.input.on("blur", () => { this.inputFocused = false; });
    this.input.on("change", (_event, cx) => {
      this.query = this.input.value();
      this.ensureSelection();
      this.detailOpen = false;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.input.on("submit", (_event, cx) => {
      this.input.blur();
      this.handle.focus();
      this.detailOpen = Boolean(this.selected);
      cx.notify();
    });
  }

  savePreferences() {
    if (!checking() && !this.closed) writePreferences(localStorage, this);
  }

  close() {
    this.savePreferences();
    this.closed = true;
    this.noticeTask?.cancel();
    this.input.release();
    this.scroll.release();
  }

  dismiss() { if (props().overlay) closeOverlay(props().overlay); }
  rows() { return filterMods(this.mods, this.query, this.scope); }

  ensureSelection() {
    const rows = this.rows();
    if (!rows.some((row) => row.id === this.selected)) this.selected = rows[0]?.id || null;
    this.savePreferences();
  }

  select(id, cx, open = false) {
    this.selected = id;
    this.detailOpen = open;
    this.input.blur();
    this.handle.focus();
    this.savePreferences();
    cx.notify();
  }

  focusSearch(cx) {
    this.detailOpen = false;
    this.input.focus();
    cx.notify();
  }

  setScope(scope, cx) {
    if (!SCOPES.includes(scope)) return;
    this.scope = scope;
    this.ensureSelection();
    this.detailOpen = false;
    this.scroll.scroll_to_item(0);
    cx.notify();
  }

  switchLanguage(cx) {
    if (this.closed || this.loading || this.checkingId) return;
    this.language = this.language === "zh" ? "en" : "zh";
    this.input.release();
    this.createInput();
    this.input.focus();
    this.savePreferences();
    this.refresh(cx);
  }

  refresh(cx) {
    if (checking() || this.closed || this.loading || this.checkingId) return;
    this.loading = true;
    this.error = null;
    this.checks = {};
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const catalog = await scanCatalog(appHome(), fs, this.language);
        if (this.closed) return;
        this.mods = catalog.mods;
        this.warnings = catalog.warnings;
        this.ensureSelection();
      } catch (error) {
        if (!this.closed) this.error = String(error?.message || error);
      } finally {
        if (!this.closed) { this.loading = false; cx.notify(); }
      }
    });
  }

  checkSelected(cx) {
    const mod = this.mods.find((item) => item.id === this.selected);
    if (checking() || this.closed || !mod || this.checkingId || this.loading) return;
    this.checkingId = mod.id;
    delete this.checks[mod.id];
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        // Pass the selected path as one argv element, never through a shell.
        const result = await exec("herdr-app", ["check", mod.path], { timeout: 30000 });
        if (!this.closed) this.checks[mod.id] = checkResult(result);
      } catch (error) {
        if (!this.closed) this.checks[mod.id] = checkResult({ code: -1, stderr: String(error?.message || error) });
      } finally {
        if (!this.closed) { this.checkingId = null; cx.notify(); }
      }
    });
  }

  copySelected(cx, pathOnly = false) {
    const mod = this.mods.find((item) => item.id === this.selected);
    if (this.closed || !mod) return;
    try {
      cx.write_to_clipboard(pathOnly ? mod.path : buildReport(mod, keys(), this.checks[mod.id], this.language));
      this.notice = this.text("copied");
    } catch (error) { this.notice = this.text("copyFailed", { error: String(error?.message || error) }); }
    this.noticeTask?.cancel();
    this.noticeTask = cx.timer.after(2200, (cx) => {
      if (!this.closed) { this.notice = null; cx.notify(); }
    });
    cx.notify();
  }

  button(id, title, action, t, { primary = false, disabled = false } = {}) {
    return div().id(id).h(30).px(10).rounded(7).flex_none().flex().items_center().justify_center()
      .text_size(12).font_medium().text_color(disabled ? t.dim : primary ? t.accent_foreground : t.foreground)
      .bg(primary && !disabled ? t.accent : t.raised)
      .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(primary ? t.solid : t.hover))
        .on_click((_event, cx) => action(cx)))
      .child(title);
  }

  pill(text, color, t) {
    return div().px(7).py(3).rounded(5).flex_none().bg(t.raised).text_size(10.5).text_color(color).child(text);
  }

  state(mod, t) {
    if (this.checkingId === mod.id) return [this.text("checking"), t.working];
    const result = this.checks[mod.id];
    if (result) return result.ok ? [this.text("passed"), t.done] : [this.text("failed"), t.blocked];
    return mod.issues.length ? [this.text("issues"), t.blocked] : [this.text("unchecked"), t.dim];
  }

  modRow(mod, t) {
    const [label, color] = this.state(mod, t);
    const selected = mod.id === this.selected;
    return h_flex().id("mod-" + mod.id).h(70).flex_none().px(12).gap(10).items_center().rounded(8)
      .bg(selected ? t.selected : t.popover).cursor_pointer().hover((s) => s.bg(selected ? t.selected : t.hover))
      .on_click((_event, cx) => this.select(mod.id, cx, true))
      .child(div().size(32).rounded(8).bg(t.raised).flex_none().flex().items_center().justify_center()
        .child(svg("mods/mod-atlas/box.svg").size(18).text_color(selected ? t.accent : t.muted)))
      .child(v_flex().flex_1().min_w(0).gap(5)
        .child(div().text_size(12.5).font_medium().text_color(t.foreground).truncate().child(mod.title))
        .child(div().text_size(10.5).text_color(t.dim).truncate().child(mod.id)))
      .child(v_flex().flex_none().items_end().gap(6)
        .child(div().text_size(10).text_color(t.dim).child(mod.version ? "v" + mod.version : this.text(mod.kind === "builtin" ? "builtInShort" : mod.kind)))
        .child(div().text_size(10).text_color(color).child(label)));
  }

  field(label, value, t) {
    return h_flex().gap(12).py(7).items_start()
      .child(div().w(this.language === "en" ? 66 : 62).flex_none().text_size(11.5).text_color(t.dim).child(label))
      .child(div().flex_1().min_w(0).overflow_x_scrollbar().text_size(12).text_color(t.foreground).child(value));
  }

  details(mod, t) {
    if (!mod) return v_flex().flex_1().h_full().items_center().justify_center().gap(10)
      .child(svg("mods/mod-atlas/atlas.svg").size(32).text_color(t.dim))
      .child(div().text_size(13).text_color(t.muted).child(this.text(this.loading ? "loading" : "choose")));
    const [label, color] = this.state(mod, t);
    const bindings = modShortcuts(keys(), mod.id);
    const result = this.checks[mod.id];
    const details = v_flex().id("mod-details").flex_1().h_full().min_w(0).min_h(0).overflow_y_scrollbar().p(this.compact ? 16 : 22).gap(16)
      .when(this.compact, (el) => el.child(this.button("back", "← " + this.text("back"), (cx) => { this.detailOpen = false; cx.notify(); }, t)))
      .child(v_flex().gap(8)
        .child(div().text_size(21).font_semibold().text_color(t.foreground).child(mod.title))
        .child(div().text_size(12).text_color(t.dim).child(mod.id))
        .child(h_flex().gap(6).child(this.pill(this.text(mod.kind), t.muted, t)).child(this.pill(label, color, t))))
      .child(div().text_size(12).text_color(t.muted).child(mod.description || this.text("noDescription")))
      .child(v_flex().border_t(1).border_b(1).border_color(t.border).py(6)
        .child(this.field(this.text("version"), mod.version || this.text("undeclared"), t))
        .when(Boolean(mod.packageName), (el) => el.child(this.field(this.text("package"), mod.packageName, t)))
        .child(this.field(this.text("entry"), mod.entry || this.text("missing"), t))
        .child(this.field(this.text("folder"), mod.path, t))
        .child(this.field(this.text("shortcuts"), bindings.length ? bindings.map((binding) => binding.keys + (binding.section === "global" ? "" : " (" + binding.section + ")")).join(" · ") : this.text("unbound"), t)))
      .child(h_flex().gap(7).flex_wrap()
        .child(this.button("copy-path", this.text("copyPath"), (cx) => this.copySelected(cx, true), t))
        .child(this.button("copy-report", this.text("copyReport"), (cx) => this.copySelected(cx), t)))
      .when(mod.issues.length > 0, (el) => el.child(v_flex().gap(6).children(mod.issues.map((issue) => div().text_size(12).text_color(t.blocked).child(issue)))))
      .when(mod.notes.length > 0, (el) => el.child(v_flex().gap(6).children(mod.notes.map((note) => div().text_size(11.5).text_color(t.muted).child(note)))))
      .child(v_flex().gap(9)
        .child(h_flex().items_center().justify_between().gap(10)
          .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(this.text("diagnostics")))
          .child(this.button("check-selected", this.text(this.checkingId === mod.id ? "checking" : "runCheck"), (cx) => this.checkSelected(cx), t, { primary: true, disabled: Boolean(this.checkingId) || this.loading })))
        .child(div().text_size(11).text_color(t.dim).child(this.text("checkHint"))));
    if (this.checkingId === mod.id) details.child(h_flex().gap(7).items_center()
      .child(div().text_color(t.working).frames(SPIN, 90))
      .child(div().text_size(12).text_color(t.muted).child(this.text("waiting"))));
    if (result) details.child(v_flex().gap(8).p(12).rounded(8).bg(t.background)
      .child(div().text_size(11).text_color(result.ok ? t.done : t.blocked).child(this.text(result.ok ? "passed" : "failed") + " · " + result.at))
      .child(v_flex().min_w(0).overflow_x_scrollbar().children(result.output.split("\n").slice(-35).map((line) => div().text_size(11).text_color(t.muted).child(line || " ")))));
    return details;
  }

  onKey(event, cx) {
    if (event.key === "escape") { this.dismiss(); return; }
    if (["ctrl-f", "cmd-f"].includes(event.keystroke)) {
      this.focusSearch(cx); cx.stop_propagation(); return;
    }
    if (["f5", "ctrl-r", "cmd-r"].includes(event.keystroke)) {
      this.refresh(cx); cx.stop_propagation(); return;
    }
    const rows = this.rows();
    if (!rows.length || !["up", "down", "home", "end"].includes(event.key)) return;
    const modifiers = event.modifiers || {};
    if (this.inputFocused || modifiers.control || modifiers.platform || modifiers.alt || modifiers.shift) return;
    const index = rows.findIndex((row) => row.id === this.selected);
    const next = event.key === "home" ? 0 : event.key === "end" ? rows.length - 1
      : Math.max(0, Math.min(rows.length - 1, index + (event.key === "down" ? 1 : -1)));
    this.select(rows[next].id, cx);
    this.scroll.scroll_to_item(next);
    cx.stop_propagation();
  }

  render() {
    const t = theme();
    const rows = this.rows();
    const mod = rows.find((row) => row.id === this.selected);
    const counts = catalogCounts(this.mods);
    const list = v_flex().h_full().min_h(0).px(10).py(8)
      .when(!this.compact, (el) => el.w(310).flex_none().border_r(1).border_color(t.border))
      .when(this.compact, (el) => el.flex_1())
      .child(v_flex().id("mod-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).gap(4)
        .children(rows.map((row) => this.modRow(row, t)))
        .when(!rows.length, (el) => el.child(div().p(16).text_size(12).text_color(t.dim).child(this.text(this.loading ? "loading" : this.mods.length ? "noMatch" : "noMods")))));
    return v_flex().id("mod-atlas").size_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .on_size_change((size, cx) => {
        const compact = size.width > 0 && size.width < 720;
        if (compact !== this.compact) { this.compact = compact; cx.notify(); }
      })
      .track_focus(this.handle).on_key_down((event, cx) => this.onKey(event, cx))
      .child(h_flex().flex_none().h(70).px(this.compact ? 14 : 22).gap(10).items_center()
        .child(div().size(36).rounded(10).bg(t.raised).flex_none().flex().items_center().justify_center()
          .child(svg("mods/mod-atlas/atlas.svg").size(21).text_color(t.accent)))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().text_size(17).font_semibold().truncate().child(this.compact ? "Mod Atlas" : "Herdr Mod Atlas"))
          .when(!this.compact, (el) => el.child(div().text_size(11).text_color(t.dim).truncate().child(this.text("subtitle")))))
        .child(this.button("language", this.language === "zh" ? "EN" : "中文", (cx) => this.switchLanguage(cx), t, { disabled: this.loading || Boolean(this.checkingId) }))
        .child(this.button("refresh", this.text(this.loading ? "reading" : "refresh"), (cx) => this.refresh(cx), t, { disabled: this.loading || Boolean(this.checkingId) }))
        .child(this.button("close", this.compact ? "×" : this.text("close"), () => this.dismiss(), t)))
      .child(v_flex().flex_none().px(this.compact ? 14 : 22).pb(16).gap(12)
        .child(Input.new(this.input).h(35).px(11).rounded(8).border_1().border_color(t.border).bg(t.background).text_size(12).text_color(t.foreground))
        .child(h_flex().gap(6).flex_wrap().children(SCOPES.map((scope) =>
          div().id("scope-" + scope).px(10).py(6).rounded(6).text_size(11.5).cursor_pointer()
            .bg(this.scope === scope ? t.selected : t.popover).text_color(this.scope === scope ? t.accent : t.muted)
            .hover((s) => s.bg(t.hover)).on_click((_event, cx) => this.setScope(scope, cx)).child(this.text(scope) + "  " + counts[scope])))))
      .when(Boolean(this.error) || this.warnings.length > 0, (el) => el.child(div().flex_none().px(22).pb(12).text_size(11).text_color(t.blocked).child(this.error || this.warnings.join(" "))))
      .child(h_flex().flex_1().min_h(0).items_stretch().border_t(1).border_color(t.border)
        .when(!this.compact || !this.detailOpen, (el) => el.child(list))
        .when(!this.compact || this.detailOpen, (el) => el.child(this.details(mod, t))))
      .child(v_flex().flex_none().px(this.compact ? 14 : 22).py(8).gap(4).border_t(1).border_color(t.border)
        .child(div().text_size(10.5).text_color(this.notice ? t.accent : t.dim).child(this.notice || this.text("showing", { shown: rows.length, total: this.mods.length })))
        .child(div().text_size(10).text_color(t.dim).child(this.text("keyboard"))));
  }
}
