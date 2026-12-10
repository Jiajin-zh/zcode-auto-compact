/* zcode-auto-compact 主进程 loader：由 app.asar 入口尾部的 dynamic import 加载。
 * 只做四件事：读写阈值配置（全局 + 按模型）、告诉渲染层当前模型对应的值、
 * 给渲染层提供改值通道、把渲染层脚本注入每个窗口。
 * 全部包在 try/catch 里：任何异常都不影响 ZCode 本身。 */
(function () {
  "use strict";
  var ROOT, CFG, RENDERER, electron, fs, path, os;
  try {
    path = require("path"); fs = require("fs"); os = require("os");
    ROOT = path.join(os.homedir(), ".zcode", "zcode-auto-compact");
    CFG = path.join(ROOT, "config.json");
    RENDERER = path.join(ROOT, "inject-renderer.js");
  } catch (e) { return; }
  function logEvent(ev, extra) {
    try {
      var line = JSON.stringify(Object.assign({ time: Date.now(), pid: process.pid, event: ev }, extra || {})) + "\n";
      fs.appendFileSync(path.join(ROOT, "inject-log.jsonl"), line);
    } catch (e) { }
  }
  function validPct(v, dflt) {
    var n = Number(v);
    return (Number.isFinite(n) && n >= 10 && n <= 95) ? Math.floor(n) : dflt;
  }
  /* 模型下拉打开时，渲染层拿到的 aria-label 会是「选择模型」「管理模型」等占位文字。
     它们不是模型名，不能写入按模型阈值表，也不能拿来解析阈值。 */
  var BAD_MODEL = { "选择模型": 1, "管理模型": 1, "模型": 1, "模型管理": 1, "添加模型": 1,
                    "model": 1, "models": 1, "select model": 1, "select a model": 1,
                    "choose a model": 1, "manage models": 1, "add model": 1 };
  function badModel(m) {
    var t = String(m || "").replace(/[…\.\s]+$/, "").trim().toLowerCase();
    return !t || !!BAD_MODEL[t];
  }
  /* 宿主 DOM 里的 providerId 可能带 %3A 编码，配置/引擎里是原文；统一解码后匹配。 */
  function dec(s) {
    s = String(s || "");
    if (s.indexOf("%") < 0) return s;
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }
  function readRaw() {
    try {
      var raw = JSON.parse(fs.readFileSync(CFG, "utf8"));
      return raw && typeof raw === "object" ? raw : {};
    } catch (e) { return {}; }
  }
  /* 与引擎一致的解析顺序：provider/model 精确 → modelId 精确 → 前缀*（最长）→ 全局。
     没写的软/硬项沿用全局值。 */
  function resolveFor(raw, m, pr) {
    raw = raw && typeof raw === "object" ? raw : {};
    var p = validPct(raw.autoCompactPercent, 30), h = validPct(raw.hardCompactPercent, 40);
    if (h < p) h = p;
    var table = raw.modelThresholds && typeof raw.modelThresholds === "object" ? raw.modelThresholds : {};
    var mid = dec(String(m || "")).toLowerCase().trim();
    if (badModel(mid)) mid = "";
    var pid = dec(String(pr || "")).toLowerCase().trim();
    var full = pid + "/" + mid;
    var keys = Object.keys(table), hit = null, hitKey = null, i, k, kl, best = -1;
    if (mid) {
      if (pid) {
        for (i = 0; i < keys.length; i++) {
          k = keys[i]; kl = String(k).toLowerCase();
          if (kl === full) { hit = table[k]; hitKey = k; break; }
        }
      }
      if (!hit) {
        for (i = 0; i < keys.length; i++) {
          k = keys[i]; kl = String(k).toLowerCase();
          if (kl === mid) { hit = table[k]; hitKey = k; break; }
        }
      }
      if (!hit) {
        for (i = 0; i < keys.length; i++) {
          k = keys[i]; kl = String(k).toLowerCase();
          if (kl.slice(-1) === "*" &&
              (mid.indexOf(kl.slice(0, -1)) === 0 || full.indexOf(kl.slice(0, -1)) === 0) &&
              kl.length > best) {
            best = kl.length; hit = table[k]; hitKey = k;
          }
        }
      }
      if (!hit && table["*"]) { hit = table["*"]; hitKey = "*"; }
    }
    if (hit && typeof hit === "object") {
      p = validPct(hit.autoCompactPercent, p);
      h = validPct(hit.hardCompactPercent, h);
      if (h < p) h = p;
    }
    return { p: p, h: h, key: hitKey, override: !!hit };
  }
  /* 滑钮要写的键：已有 provider/model 或 modelId 精确项就改它，否则新建 modelId 项。
     通配项不覆盖（在弹窗里拖动应当只影响当前模型）。 */
  function pickWriteKey(raw, m, pr) {
    var table = raw && raw.modelThresholds && typeof raw.modelThresholds === "object" ? raw.modelThresholds : {};
    var keys = Object.keys(table);
    var mid = dec(String(m || "")).toLowerCase().trim();
    if (badModel(mid)) return "";
    var pid = dec(String(pr || "")).toLowerCase().trim();
    var full = pid + "/" + mid, i, kl;
    if (!mid) return "";
    if (pid) {
      for (i = 0; i < keys.length; i++) {
        kl = String(keys[i]).toLowerCase();
        if (kl === full) return keys[i];
      }
    }
    for (i = 0; i < keys.length; i++) {
      kl = String(keys[i]).toLowerCase();
      if (kl === mid) return keys[i];
    }
    return dec(String(m)).trim().slice(0, 80);
  }
  function applySet(raw, p, h, m, pr) {
    raw = raw && typeof raw === "object" ? raw : {};
    var key = pickWriteKey(raw, m, pr);
    if (!key) {
      raw.autoCompactPercent = p;
      raw.hardCompactPercent = h;
      return raw;
    }
    var table = raw.modelThresholds && typeof raw.modelThresholds === "object" ? raw.modelThresholds : {};
    var entry = table[key] && typeof table[key] === "object" ? table[key] : {};
    entry.autoCompactPercent = p;
    entry.hardCompactPercent = h;
    table[key] = entry;
    raw.modelThresholds = table;
    return raw;
  }
  function readConfig() {
    var r = resolveFor(readRaw(), "", "");
    return { p: r.p, h: r.h };
  }
  function writeConfig(p, h, m, pr) {
    var raw = readRaw();
    var cur = resolveFor(raw, m, pr);
    p = validPct(p, cur.p);
    h = validPct(h, cur.h);
    if (h < p) h = p;
    var key = pickWriteKey(raw, m, pr);
    raw = applySet(raw, p, h, m, pr);
    try {
      var tmp = CFG + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(raw, null, 2) + "\n");
      fs.renameSync(tmp, CFG);
    } catch (e) { logEvent("write-failed", { percent: p, hard: h, model: String(m || "") }); }
    return { p: p, h: h, key: key };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { resolveFor: resolveFor, pickWriteKey: pickWriteKey, applySet: applySet,
                       readConfig: readConfig, writeConfig: writeConfig };
  }
  try { electron = require("electron"); } catch (e) { return; }
  var app = electron.app, BrowserWindow = electron.BrowserWindow, session = electron.session;

  /* 每个窗口当前会话的模型。窗口间模型可能不同，推送时各自解析各自的键。 */
  var winModel = {};
  function wcOf(id) {
    try { return electron.webContents.fromId(Number(id)); } catch (e) { return null; }
  }
  function pushTo(wc, mm) {
    try {
      if (!wc || wc.isDestroyed()) return;
      var m = mm ? String(mm.m || "") : "", pr = mm ? String(mm.pr || "") : "";
      var r = resolveFor(readRaw(), m, pr);
      var label = mm && mm.label ? String(mm.label) : m;
      wc.executeJavaScript("window.__accUpdate&&window.__accUpdate(" + r.p + "," + r.h +
                           ");window.__accModel&&window.__accModel(" + JSON.stringify(label.slice(0, 80)) + ")")
        .catch(function () { });
    } catch (e) { }
  }
  function pushAll() {
    Object.keys(winModel).forEach(function (id) { pushTo(wcOf(id), winModel[id]); });
  }
  function injectInto(wc) {
    try {
      if (!wc || wc.isDestroyed()) return;
      var stat = fs.statSync(RENDERER);   // kill-switch：删掉渲染脚本即不再注入
      if (!stat.isFile()) return;
      var js = fs.readFileSync(RENDERER, "utf8");
      /* 重放脚本时带上该窗口当前模型解析出的值，而不是全局值：
         否则每 15 秒重放一次就会把按模型的滑钮值打回全局值。 */
      var wm = winModel[wc.id] || { m: "", pr: "" };
      var c = resolveFor(readRaw(), wm.m, wm.pr);
      wc.executeJavaScript(js + "\n;window.__accInit&&window.__accInit(" + c.p + "," + c.h + ");")
        .catch(function () { });
    } catch (e) { }
  }
  function wireWindow(w) {
    try {
      injectInto(w.webContents);
      w.webContents.on("did-finish-load", function () { injectInto(w.webContents); });
    } catch (e) { }
  }
  function wireSession() {
    try {
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ["https://acc-inject.local/*"] },
        function (details, cb) {
          var u = null;
          try { u = new URL(details.url); } catch (e) { return cb({ cancel: true }); }
          var wid = details.webContentsId;
          var p = u.searchParams.get("p"), h = u.searchParams.get("h");
          var m = dec(u.searchParams.get("m") || ""), pr = dec(u.searchParams.get("pr") || "");
          if (u.pathname === "/set" && (p !== null || h !== null)) {
            /* 模型未知（下拉打开中）时沿用该窗口上一个真实模型，绝不落一个
               「选择模型」键，也绝不在模型切换空窗期把值写到全局。 */
            if (badModel(m)) {
              var wm = winModel[wid] || { m: "", pr: "" };
              m = wm.m; pr = wm.pr;
            } else if (m || pr) {
              winModel[wid] = { m: m, pr: pr, label: m };
            }
            var v = writeConfig(p, h, m, pr);
            logEvent("set", { percent: v.p, hard: v.h, model: m, provider: pr, key: v.key });
            pushAll();
          } else if (u.pathname === "/model") {
            if (badModel(m)) { cb({ cancel: true }); return; }   // 占位文字：保留上一个已知模型
            if (m || pr) winModel[wid] = { m: m, pr: pr, label: m };
            pushTo(wcOf(wid), winModel[wid]);
            if (!u.searchParams.get("poll")) logEvent("model", { model: m, provider: pr });
          } else if (u.pathname === "/attach") {
            var cur = resolveFor(readRaw(), m, pr);
            logEvent("attach", { percent: cur.p, hard: cur.h, model: m });
          } else if (u.pathname === "/diag") {
            var d = {};
            u.searchParams.forEach(function (val, key) { d[key] = String(val).slice(0, 140); });
            logEvent("diag", d);
          }
          cb({ cancel: true });
        });
    } catch (e) { }
  }
  try {
    app.whenReady().then(function () {
      wireSession();
      try { BrowserWindow.getAllWindows().forEach(wireWindow); } catch (e) { }
      try { app.on("browser-window-created", function (_e, w) { wireWindow(w); }); } catch (e) { }
      try {
        setInterval(function () {
          try { BrowserWindow.getAllWindows().forEach(wireWindow); } catch (e) { }
        }, 15000);
      } catch (e) { }
      var c = readConfig();
      logEvent("boot", { percent: c.p, hard: c.h });
    }).catch(function () { });
  } catch (e) { }
})();
