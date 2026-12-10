/* zcode-auto-compact 渲染层：在「上下文容量」弹窗里注入自动压缩阈值分区。
 * 标题行直接克隆原生标题行 DOM（样式与「上下文容量」完全一致）；滑块与原生
 * 进度条同视觉重量。两个滑钮：左=轮次开始软阈值，右=任务中硬阈值，两钮之间
 * 的区间就是「任务中找合适时机（自然检查点）压缩」的区域。改动即时写入配置（经主进程），运行中
 * 的引擎每次判定都会重读该值——即改即生效，全部会话生效。
 * 带版本守卫：主进程每 15 秒重放本脚本，版本号变化时先清掉旧实例再重装。 */
(function () {
  var VER = 19;
  if (window.__accVer === VER) return;
  if (window.__accCleanup) { try { window.__accCleanup(); } catch (e) { } }
  window.__accVer = VER;
  var P = 30, H = 40, modelName = "", lastModel = null;
  /* 模型下拉打开时触发按钮会暂时失去 data-model-current-value，aria-label 变成
     「选择模型」「管理模型」这类占位文字。它们不是模型，不能拿去查按模型阈值，
     否则会把滑钮推回全局值（表现为打开下拉时数字跳变）。 */
  var BAD_MODEL = { "选择模型": 1, "管理模型": 1, "模型": 1, "模型管理": 1, "添加模型": 1,
                    "model": 1, "models": 1, "select model": 1, "select a model": 1,
                    "choose a model": 1, "manage models": 1, "add model": 1 };
  function badModel(m) {
    var t = String(m || "").replace(/[…\.\s]+$/, "").trim().toLowerCase();
    return !t || !!BAD_MODEL[t];
  }
  /* 宿主把 providerId 里的冒号编码成 %3A（data-model-current-value 形如
     custom:account%3Abigmodel-individual-coding-plan:GLM-5.4），而配置里和引擎
     用的都是原文 account:bigmodel-individual-coding-plan。这里解码后再匹配。 */
  function dec(s) {
    s = String(s || "");
    if (s.indexOf("%") < 0) return s;
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }
  var HC = '[data-slot="hover-card-content"]';
  var ROW = "acc-ac-sec";
  var MIN = 10, MAX = 95;
  var cleanups = [];
  window.__accCleanup = function () {
    cleanups.forEach(function (f) { try { f(); } catch (e) { } });
    try {
      var rows = document.querySelectorAll("." + ROW);
      for (var i = 0; i < rows.length; i++) rows[i].remove();
    } catch (e) { }
  };

  function send(path) {
    try {
      fetch("https://acc-inject.local" + path, { mode: "no-cors" }).catch(function () { });
    } catch (e) { }
  }
  var diagSeen = {};
  function diag(reason, extra) {
    var key = reason + "|" + String(extra || "");
    var now = Date.now();
    if (diagSeen[key] && now - diagSeen[key] < 60000) return;
    diagSeen[key] = now;
    send("/diag?r=" + encodeURIComponent(reason) + "&x=" + encodeURIComponent(String(extra || "").slice(0, 400)));
  }
  function norm(p, h) {
    p = Math.floor(Number(p)); h = Math.floor(Number(h));
    if (!(p >= MIN && p <= MAX)) p = P;
    if (!(h >= MIN && h <= MAX)) h = H;
    if (h < p) h = p;
    return [p, h];
  }
  window.__accSet = function (p, h) {
    var v = norm(p, h); P = v[0]; H = v[1];
    paint();
    var cm = currentModel() || lastModel || { m: "", pr: "" };
    send("/set?p=" + P + "&h=" + H + "&m=" + encodeURIComponent(cm.m) + "&pr=" + encodeURIComponent(cm.pr));
  };
  window.__accUpdate = function (p, h) {
    if (drag) return;   // 拖动中不覆盖用户当前值
    var v = norm(p, h); P = v[0]; H = v[1];
    paint();
  };
  window.__accModel = function (name) {
    if (badModel(name)) return;
    modelName = String(name || "").slice(0, 24);
    paint();
  };
  window.__accInit = function (p, h) {
    /* 主进程每 15 秒会重放本脚本并调用 __accInit；重放时不能再用全局值覆盖
       已经按当前模型解析好的滑钮值，否则每 15 秒跳一次。只有还没认出模型
       （首次加载）时才采用传入的初始值。 */
    if (!modelName) { var v = norm(p, h); P = v[0]; H = v[1]; }
    scan();
  };

  /* 样式：与原生上下文进度条同一套观感（高度/圆角/轨道与填充色都取自原生元素）。
     轨道上两个滑钮，之间的半透明带子表示「任务中先找检查点、到硬阈值必压」的区间。 */
  var STYLE_ID = "acc-ac-style";
  var ACC = "var(--color-primary, var(--primary, #3370ff))";
  var FILL = ACC, TRACK = "rgba(128,128,128,.18)";
  function ensureStyle() {
    var st = document.getElementById(STYLE_ID);
    if (st) return;
    st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = ""
      + ".acc-ac-r2{margin:12px 0 0;}"
      + ".acc-ac-track{position:relative;height:8px;border-radius:6px;background:rgba(128,128,128,.18);"
      + "outline:none;cursor:pointer;touch-action:none;}"
      + ".acc-ac-fill,.acc-ac-band{position:absolute;top:0;bottom:0;left:0;border-radius:6px;pointer-events:none;}"
      + ".acc-ac-fill{background:var(--acc-fill," + ACC + ");}"
      + ".acc-ac-band{background:var(--acc-fill," + ACC + ");opacity:.28;}"
      + ".acc-ac-thumb{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;"
      + "background:#fff;border:2px solid var(--acc-fill," + ACC + ");box-shadow:0 1px 2px rgba(0,0,0,.2);"
      + "cursor:grab;touch-action:none;}"
      + ".acc-ac-thumb:active{cursor:grabbing;}"
      + ".acc-ac-thumb:focus{outline:none;box-shadow:0 0 0 3px rgba(51,112,255,.22);}";
    document.head.appendChild(st);
    cleanups.push(function () { try { st.remove(); } catch (e) { } });
  }
  /* 取原生进度条的尺寸与颜色：轨道 = progress 的背景，填充 = indicator（或首个分段）的背景 */
  function syncNativeLook(card) {
    if (!card || !track) return;
    try {
      var prog = card.querySelector('[data-slot="progress"]');
      if (!prog) return;
      var cs = getComputedStyle(prog);
      var h = parseFloat(cs.height);
      if (h > 0) track.style.height = cs.height;
      if (cs.borderRadius) track.style.borderRadius = cs.borderRadius;
      if (cs.backgroundColor) TRACK = cs.backgroundColor;
      track.style.background = TRACK;
      var ind = prog.querySelector('[data-slot="progress-indicator"]');
      if (ind) {
        var fill = getComputedStyle(ind).backgroundColor;
        if (!fill || /rgba\(0, 0, 0, 0\)|transparent/.test(fill)) {
          var seg = ind.firstElementChild;
          if (seg) fill = getComputedStyle(seg).backgroundColor;
        }
        if (fill && !/rgba\(0, 0, 0, 0\)|transparent/.test(fill)) FILL = fill;
      }
      if (track.parentElement) track.parentElement.style.setProperty("--acc-fill", FILL);
      paint();
      diag("look", "h=" + track.style.height + " r=" + track.style.borderRadius
        + " fill=" + FILL + " track=" + TRACK);
    } catch (e) { }
  }

  var track = null, fill = null, band = null, thumbL = null, thumbR = null;
  var valEl = null, labEl = null, fontOk = false;

  /* 字体对齐：克隆行会丢掉祖先节点提供的字号/字重，这里从原生标题（「上下文容量」）
     和原生标值上取计算样式，逐项内联到本分区，保证与原生完全一致。 */
  function gs(el) {
    try {
      var c = getComputedStyle(el);
      return c.fontSize + "/" + c.fontWeight + "/" + c.lineHeight;
    } catch (e) { return ""; }
  }
  function setFont(dst, src) {
    if (!dst || !src) return;
    try {
      var c = getComputedStyle(src), props = ["fontSize", "fontFamily", "fontWeight", "fontStyle",
        "lineHeight", "letterSpacing", "fontVariantNumeric", "color"], i;
      for (i = 0; i < props.length; i++) {
        var v = c[props[i]];
        if (v) dst.style[props[i]] = v;
      }
      dst.style.opacity = "1";
    } catch (e) { }
  }
  function nativeLabelEl(card) {
    var best = null;
    try {
      var all = card.querySelectorAll("*");
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (el.children.length === 0 && String(el.textContent || "").trim() === "上下文容量") best = el;
      }
    } catch (e) { }
    return best;
  }
  /* 原生标题行：「上下文容量」那个 span 所在的父行。
     4.0.0 起该行不再带 justify-between，按类名找会误选下面的小字行（字号偏小）。 */
  function nativeHeader(card) {
    var lab = nativeLabelEl(card);
    if (!lab || !lab.parentElement) return null;
    var row = lab.parentElement;
    var val = row.lastElementChild;
    return { row: row, lab: lab, val: val && val !== lab ? val : null };
  }
  function matchFonts(card) {
    if (!card || !labEl) return false;
    var nat = nativeHeader(card);   // 原生还没渲染出标题时留待下次 scan 重试
    if (!nat) return false;
    setFont(labEl, nat.lab);
    if (nat.val) setFont(valEl, nat.val);
    fontOk = true;
    diag("font", "lab=" + gs(labEl) + " ref=" + gs(nat.lab)
      + (nat.val ? " val=" + gs(valEl) + " valref=" + gs(nat.val) : ""));
    return true;
  }
  function cloneText(src, text) {
    var el = src.cloneNode(false);   // 只保留标签与类名，文字重写
    el.removeAttribute("id");
    el.removeAttribute("aria-label");
    el.removeAttribute("data-testid");
    el.textContent = text;
    return el;
  }
  function headerValue() { return P + "% - " + H + "%" + (modelName ? " · " + modelName : ""); }
  function buildHeader(card) {
    var nat = nativeHeader(card);
    if (nat) {
      try {
        var row = document.createElement("div");
        /* 用原生行的布局类，但去掉外边距/上下内边距/上边框（本分区在卡片顶部） */
        var keep = [], raw = String(nat.row.className || "").split(/\s+/);
        for (var i = 0; i < raw.length; i++) {
          var c = raw[i];
          if (!c || /^(m[trblxy]?|p[trblxy]?|border)(-|$)/.test(c)) continue;
          keep.push(c);
        }
        row.className = keep.join(" ");
        row.style.marginTop = "0";
        var lab = cloneText(nat.lab, "自动压缩阈值");   // 类名与「上下文容量」完全一致
        row.appendChild(lab);
        var val = nat.val ? cloneText(nat.val, headerValue()) : document.createElement("span");
        if (!nat.val) val.textContent = headerValue();
        row.appendChild(val);
        labEl = lab;
        valEl = val;
        fontOk = false;
        diag("header-built", String(nat.lab.className || "").slice(0, 120));
        return row;
      } catch (e) { diag("header-clone-failed", String(e).slice(0, 100)); }
    }
    /* 兜底：照 4.0.0 原生标题的类名（原生标题还没渲染出来时用） */
    var fb = document.createElement("div");
    fb.className = "flex min-w-0 items-center gap-3";
    var l = document.createElement("span");
    l.className = "shrink-0 text-ui-base font-medium text-foreground";
    l.textContent = "自动压缩阈值";
    valEl = document.createElement("span");
    valEl.className = "ml-auto shrink-0 text-right font-mono text-ui-sm text-foreground-subtle";
    valEl.textContent = headerValue();
    fb.appendChild(l);
    fb.appendChild(valEl);
    labEl = l;
    fontOk = false;
    return fb;
  }
  function pct(v) { return (v - MIN) * 100 / (MAX - MIN); }
  function paint() {
    if (valEl) {
      var t = headerValue();
      if (valEl.textContent !== t) valEl.textContent = t;
    }
    if (!track) return;
    var lp = pct(P), hp = pct(H);
    fill.style.width = lp + "%";
    band.style.left = lp + "%";
    band.style.width = Math.max(0, hp - lp) + "%";
    thumbL.style.left = lp + "%";
    thumbR.style.left = hp + "%";
    thumbL.setAttribute("aria-valuenow", String(P));
    thumbR.setAttribute("aria-valuenow", String(H));
  }
  var drag = 0, timer = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { window.__accSet(P, H); }, 250);   // 拖动停顿再落盘
  }
  function valueAt(e) {
    var r = track.getBoundingClientRect();
    var x = r.width > 0 ? (e.clientX - r.left) / r.width : 0;
    return Math.round(MIN + Math.max(0, Math.min(1, x)) * (MAX - MIN));
  }
  function clampSoft(v) { return Math.max(MIN, Math.min(H - 1, v)); }
  function clampHard(v) { return Math.max(P + 1, Math.min(MAX, v)); }
  function applyDrag(v) {
    if (drag === 1) P = clampSoft(v); else H = clampHard(v);
    paint();
    schedule();
  }
  function wireThumb(el, which) {
    el.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      if (which === 1) P = clampSoft(P + d); else H = clampHard(H + d);
      paint();
      schedule();
    });
  }
  function build(card) {
    ensureStyle();
    var sec = document.createElement("div");
    sec.className = ROW;
    sec.appendChild(buildHeader(card));

    var wrap = document.createElement("div");
    wrap.className = "acc-ac-r2";
    track = document.createElement("div");
    track.className = "acc-ac-track";
    fill = document.createElement("div"); fill.className = "acc-ac-fill";
    band = document.createElement("div"); band.className = "acc-ac-band";
    thumbL = document.createElement("div"); thumbL.className = "acc-ac-thumb";
    thumbR = document.createElement("div"); thumbR.className = "acc-ac-thumb";
    [[thumbL, 1, "轮次开始软阈值（也是任务中找时机的起点）"], [thumbR, 2, "任务中硬阈值（到值必压）"]].forEach(function (it) {
      it[0].tabIndex = 0;
      it[0].setAttribute("role", "slider");
      it[0].setAttribute("aria-valuemin", String(MIN));
      it[0].setAttribute("aria-valuemax", String(MAX));
      it[0].setAttribute("aria-label", it[2]);
      wireThumb(it[0], it[1]);
    });
    track.appendChild(fill);
    track.appendChild(band);
    track.appendChild(thumbL);
    track.appendChild(thumbR);
    wrap.appendChild(track);
    sec.appendChild(wrap);

    track.addEventListener("pointerdown", function (e) {
      try { e.preventDefault(); } catch (_) { }
      var v = valueAt(e);
      drag = Math.abs(v - P) <= Math.abs(v - H) ? 1 : 2;
      applyDrag(v);
      try { track.setPointerCapture(e.pointerId); } catch (_) { }
    });
    track.addEventListener("pointermove", function (e) { if (drag) applyDrag(valueAt(e)); });
    function endDrag() { if (!drag) return; drag = 0; schedule(); }
    track.addEventListener("pointerup", endDrag);
    track.addEventListener("pointercancel", endDrag);

    paint();
    return sec;
  }
  function clsOf(el) { try { return String(el.className || "").slice(0, 100); } catch (e) { return ""; } }
  /* 当前会话模型：从输入框旁模型按钮的 data-model-current-value 读取
     （形如 custom:<providerId>:<modelId>），读不到返回 null。 */
  function currentModel() {
    var el = null;
    try { el = document.querySelector('[data-testid="chat-model-select-trigger"]'); } catch (e) { }
    if (!el) return null;
    var v = "", lab = "";
    try { v = String(el.getAttribute("data-model-current-value") || "").trim(); } catch (e) { }
    try { lab = String(el.getAttribute("aria-label") || "").trim(); } catch (e) { }
    var parts = v.split(":"), m = parts.length ? dec(parts[parts.length - 1].trim()) : "", pr = "";
    if (parts.length >= 3) pr = dec(parts[1].trim());
    else if (parts.length === 2) pr = dec(parts[0].trim());
    if (badModel(m)) {
      /* 属性缺失/变化中：只在 aria-label 看起来像真正的模型名时才回退采用。
         「选择模型」「管理模型」等占位文字直接忽略，保留上一个已知模型。 */
      var t = lab.replace(/\s+(最高|高|中|低)$/, "").trim();
      var sl = t.split("/");
      m = dec((sl.length > 1 ? sl[sl.length - 1] : t).trim());
      pr = "";
      if (badModel(m)) return null;
    }
    return m ? { m: m.slice(0, 80), pr: pr.slice(0, 80) } : null;
  }
  var lastModelKey = "";
  function announceModel(force) {
    var cm = currentModel();
    if (!cm) return;
    var key = cm.pr + "/" + cm.m;
    if (!force && key === lastModelKey) return;
    if (key !== lastModelKey) { lastModelKey = key; modelName = cm.m; lastModel = cm; paint(); }
    send("/model?m=" + encodeURIComponent(cm.m) + "&pr=" + encodeURIComponent(cm.pr) +
         (force ? "&poll=1" : ""));
  }
  function scan() {
    announceModel();
    var cards;
    try { cards = document.querySelectorAll(HC); } catch (e) { return; }
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var cls = c.classList;
      if (!cls || !cls.contains("!w-80")) { diag("hc-no-w80", clsOf(c)); continue; }
      if (!c.querySelector('[data-slot="progress"]')) { diag("hc-no-progress", clsOf(c)); continue; }
      var body = c.querySelector("div.space-y-3");
      if (!body) { diag("hc-no-body", clsOf(c)); continue; }
      if (body.querySelector("." + ROW)) { if (!fontOk) matchFonts(c); syncNativeLook(c); paint(); continue; }
      body.insertBefore(build(c), body.firstChild);
      if (!fontOk) matchFonts(c);
      syncNativeLook(c);
      send("/attach");
    }
  }
  scan();
  try {
    var obs = new MutationObserver(function () { setTimeout(scan, 50); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    cleanups.push(function () { try { obs.disconnect(); } catch (e) { } });
  } catch (e) { }
  var iv = setInterval(scan, 2000);
  cleanups.push(function () { clearInterval(iv); });
  var mv = setInterval(function () {
    if (valEl && document.body && document.body.contains(valEl)) announceModel(true);
  }, 5000);   // 弹窗开着时定期同步（设置窗口改完也尽快生效）
  cleanups.push(function () { clearInterval(mv); });
})();
