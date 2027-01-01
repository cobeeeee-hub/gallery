"use strict";
(function () {
  const I = ZhenjianInk;
  let ui, mode = "keyboard", pageIndex = 0, boundUid = null, boundInk = null;
  let previewTemplate = I.DEFAULT_TEMPLATE;
  let tool = "pen", color = I.COLORS[0], width = 3, finger = false;
  let gesture = null, penUntil = 0, frame = 0, undo = [], redo = [];
  // Touch Events own fingers on touch-capable browsers; Pointer Events still own
  // Pencil/mouse. Never process both streams for the same finger contact.
  const nativeTouch = "ontouchstart" in window && (navigator.maxTouchPoints || 0) > 0;
  const touches = new Map(), TAP_JOIN_MS = 240, TAP_DURATION_MS = 450, TAP_MOVE_PX = 12;
  let touchSession = null;
  function visiblePages() { const pages = getActiveCase()?.ink?.pages || []; return mode === "prescription" ? pages.filter((p) => p.template === "prescription-v1") : pages; }
  function defaultPaper() { return mode === "prescription" ? "prescription-v1" : I.DEFAULT_TEMPLATE; }
  function activePage() { return visiblePages()[pageIndex] || null; }
  function currentTemplate() { const page = activePage(); return page ? page.template || null : previewTemplate; }
  function canEdit() { return Boolean(getActiveCase()) && !state.storageError && window.zhenjianSync?.canSave() !== false; }
  function remember(page) { undo.push(I.copy(page.strokes)); if (undo.length > 40) undo.shift(); redo = []; }
  function saveInk() {
    const item = getActiveCase(); if (!item) return;
    item.updatedAt = new Date().toISOString(); markChanged(item); saveNow(); updateControls();
  }
  function ensurePage() {
    const item = getActiveCase(); if (!item) return null;
    item.ink ||= I.empty();
    if (!visiblePages().length) {
      if (item.ink.pages.length >= 50) { showToast("手写页已达上限，请另建病例继续", "warning"); return null; }
      item.ink.pages.push(I.createPage(makeUid(), previewTemplate));
      if (previewTemplate) item.ink.version = 2;
    }
    return activePage();
  }
  function paint(ctx, stroke) {
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width; ctx.lineCap = ctx.lineJoin = "round";
    if (stroke.points.length === 1) {
      ctx.beginPath(); ctx.arc(...stroke.points[0], stroke.width / 2, 0, Math.PI * 2); ctx.fill();
    } else ctx.stroke(new Path2D(I.path(stroke.points)));
  }
  function clear(canvas) { const ctx = canvas.getContext("2d"); ctx.clearRect(0, 0, I.WIDTH, I.HEIGHT); return ctx; }
  function draw() {
    if (!ui || mode === "keyboard" || !getActiveCase()) return;
    const rect = ui.paper.getBoundingClientRect(); if (!rect.width) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2) * rect.width / I.WIDTH;
    for (const canvas of [ui.base, ui.live]) {
      const w = Math.round(I.WIDTH * scale), h = Math.round(I.HEIGHT * scale);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      canvas.getContext("2d").setTransform(w / I.WIDTH, 0, 0, h / I.HEIGHT, 0, 0);
    }
    const ctx = clear(ui.base); I.paintTemplate(ctx, currentTemplate());
    (activePage()?.strokes || []).forEach((s) => paint(ctx, s));
    const live = clear(ui.live); if (gesture?.stroke) paint(live, gesture.stroke);
    ui.empty.hidden = Boolean(currentTemplate() || activePage()?.strokes.length || gesture?.stroke);
  }
  function drawLive() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; const ctx = clear(ui.live); if (gesture?.stroke) paint(ctx, gesture.stroke); });
  }
  function point(event) {
    const box = ui.live.getBoundingClientRect();
    return [Math.round(Math.max(0, Math.min(I.WIDTH, (event.clientX - box.left) / box.width * I.WIDTH)) * 10) / 10,
      Math.round(Math.max(0, Math.min(I.HEIGHT, (event.clientY - box.top) / box.height * I.HEIGHT)) * 10) / 10];
  }
  function finish() {
    // Navigation, exports, tool changes and backgrounding must disarm unfinished taps.
    touchSession = null; touches.clear(); finishStroke();
  }
  function finishStroke() {
    if (!gesture) return;
    const current = gesture; gesture = null;
    if (current.stroke) current.page.strokes.push(current.stroke);
    if (current.changed || current.stroke) { saveInk(); draw(); }
    if (current.pen) penUntil = performance.now() + 450;
    try { ui.live.releasePointerCapture(current.id); } catch {}
  }
  function down(e) {
    if (!getActiveCase()) return;
    if (e.pointerType === "touch") { if (!nativeTouch) touchDown(e); return; }
    if (e.button !== 0) return;
    if (!canEdit()) return;
    if (touchSession) {
      touchSession.eligible = false; touchSession.writeAllowed = false; touchSession.panAllowed = false;
    }
    if (gesture) return;
    if (e.pointerType === "pen") penUntil = performance.now() + 450;
    startStroke(e);
  }
  function startStroke(e) {
    const item = getActiveCase(); if (!item || !canEdit()) return;
    if (tool === "pen") {
      const total = (item.ink?.pages || []).reduce((n, p) => n + p.strokes.reduce((s, x) => s + x.points.length, 0), 0);
      if (total >= 290000 || (activePage()?.strokes.length || 0) >= 4990) { showToast("本例手写页较多，请新建病例继续记录", "warning"); return; }
    }
    const page = tool === "eraser" ? activePage() : ensurePage();
    if (!page) return;
    if (tool === "pen") remember(page);
    gesture = { id: e.pointerId, pen: e.pointerType === "pen", page, changed: false,
      stroke: tool === "pen" ? { id: makeUid(), color, width, points: [point(e)] } : null };
    e.preventDefault();
    try { ui.live.setPointerCapture(e.pointerId); } catch {}
    ui.empty.hidden = true;
    if (tool === "eraser") erase(point(e)); else drawLive();
    updateControls();
  }
  function touchDown(e) {
    const now = performance.now();
    if (!touches.size) touchSession = { started: now, first: e, pending: [], uid: getActiveCase()?.uid, page: activePage(),
      peak: 0, count: 0, multi: false, released: false, eligible: !gesture,
      writeAllowed: finger && !gesture && now >= penUntil && canEdit(), panAllowed: !gesture,
      moved: false, scrollTop: ui.stage.scrollTop, startY: e.clientY };
    const session = touchSession;
    if (!session || touches.has(e.pointerId)) return;
    // A palm-sized contact or a new finger joining after a lift is not a chord tap.
    if (e.width > 50 || e.height > 50) { session.eligible = false; session.writeAllowed = false; session.panAllowed = false; }
    if (session.released || now - session.started > TAP_JOIN_MS) session.eligible = false;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, currentY: e.clientY });
    session.count++; session.peak = Math.max(session.peak, touches.size);
    if (session.count > 3) session.eligible = false;
    e.preventDefault();
    try { ui.live.setPointerCapture(e.pointerId); } catch {}
    if (touches.size > 1) {
      session.multi = true;
      // First-finger drawing is deferred until it is a real stroke, so taps leave no dots
      // and cannot erase ink or clear the redo stack, even with finger writing enabled.
      if (gesture && !gesture.pen) { session.eligible = false; finishStroke(); }
      session.pending = [];
      // Rebase when the second finger joins, so its position cannot jump the paper.
      session.startY = touchCenterY(); session.scrollTop = ui.stage.scrollTop;
    }
  }
  function nativeTouches(event, phase) {
    if (!getActiveCase()) return;
    // Some WebKit/Pencil sequences end outside the canvas or omit pointerup.
    // The native stylus lift is an independent end signal; finish only once.
    const changed = Array.from(event.changedTouches || []);
    if ((phase === "end" || phase === "cancel") && gesture?.pen &&
        (changed.some((t) => t.touchType === "stylus") || event.touches?.length === 0)) finishStroke();
    const contacts = changed.filter((t) => t.touchType !== "stylus" &&
      ((phase === "start" || phase === "move") || touches.has(`finger-${t.identifier}`)));
    if (!contacts.length) return; // Pencil is handled by its pressure-capable pointer stream.
    event.preventDefault();
    for (const t of contacts) {
      const e = { pointerId: `finger-${t.identifier}`, pointerType: "touch", button: 0,
        clientX: t.clientX, clientY: t.clientY,
        width: (t.radiusX || 0) * 2, height: (t.radiusY || 0) * 2,
        preventDefault() { event.preventDefault(); } };
      if (phase === "start") touchDown(e);
      else if (phase === "move") touchMove(e);
      else touchUp(e, phase === "cancel");
    }
  }
  function touchCenterY() {
    return [...touches.values()].reduce((sum, contact) => sum + contact.currentY, 0) / touches.size;
  }
  function touchMoved(e) {
    const contact = touches.get(e.pointerId);
    if (!contact || !touchSession) return;
    const samples = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    if ([...samples, e].some((sample) => Math.hypot(sample.clientX - contact.x, sample.clientY - contact.y) > TAP_MOVE_PX)) {
      touchSession.eligible = false; touchSession.moved = true;
    }
    contact.currentY = e.clientY;
  }
  function startTouchStroke(session) {
    startStroke(session.first);
    // Keep even tiny single-finger marks; only discard the pending samples for a chord.
    for (const sample of session.pending) moveStroke(sample);
    session.pending = [];
  }
  function touchMove(e) {
    const contact = touches.get(e.pointerId), session = touchSession;
    if (!contact || !session) return;
    e.preventDefault(); touchMoved(e);
    // Panning is available immediately after Pencil lifts, and while saving is blocked.
    // A two-finger drag works in either input mode; three fingers remain tap-only.
    if (session.panAllowed && session.moved && (!finger || session.multi) &&
        (session.multi ? touches.size === 2 && session.count === 2 : touches.size === 1)) {
      ui.stage.scrollTop = session.scrollTop + session.startY - touchCenterY();
    }
    if (session.multi) return;
    if (session.writeAllowed && !gesture) {
      session.pending.push(e);
      if (performance.now() - session.started > TAP_DURATION_MS) session.eligible = false;
      if (!session.eligible) startTouchStroke(session);
    } else if (gesture?.id === e.pointerId) moveStroke(e);
  }
  function touchUp(e, cancelled) {
    const session = touchSession;
    if (!session || !touches.has(e.pointerId)) return;
    if (cancelled) { session.eligible = false; session.writeAllowed = false; session.panAllowed = false; }
    else { e.preventDefault(); touchMoved(e); }
    session.released = true; touches.delete(e.pointerId);
    if (!session.multi && !cancelled && session.writeAllowed && !gesture && canEdit()) { session.pending.push(e); startTouchStroke(session); }
    if (gesture?.id === e.pointerId) finishStroke();
    if (touches.size) return;
    touchSession = null;
    if (!cancelled && session.multi && session.eligible && performance.now() - session.started <= TAP_DURATION_MS &&
        session.uid === getActiveCase()?.uid && session.page === activePage() && canEdit()) {
      if (session.peak === 2 && historyMove(undo, redo)) showToast("已撤销");
      else if (session.peak === 3 && historyMove(redo, undo)) showToast("已重做");
    }
  }
  function erase(p) {
    if (!gesture) return;
    const remaining = gesture.page.strokes.filter((s) => !I.hit(s, p));
    if (remaining.length !== gesture.page.strokes.length) {
      if (!gesture.changed) remember(gesture.page);
      gesture.page.strokes = remaining; gesture.changed = true; draw(); updateControls();
    }
  }
  function move(e) {
    if (e.pointerType === "touch") { if (!nativeTouch) touchMove(e); return; }
    moveStroke(e);
  }
  function moveStroke(e) {
    if (!gesture || gesture.id !== e.pointerId) return;
    e.preventDefault();
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    for (const sample of events.length ? events : [e]) {
      const p = point(sample);
      if (!gesture.stroke) erase(p);
      else {
        const points = gesture.stroke.points;
        if (Math.hypot(p[0] - points.at(-1)[0], p[1] - points.at(-1)[1]) > 0.6) points.push(p);
        if (points.length >= 9900) { finish(); showToast("已保存这一笔，请抬笔继续"); break; }
      }
    }
    if (gesture?.stroke) drawLive();
  }
  function up(e, cancelled = false) {
    if (e.pointerType === "touch") { if (!nativeTouch) touchUp(e, cancelled); return; }
    if (gesture?.id === e.pointerId) finishStroke();
  }
  function setMode(value) {
    finish();
    const next = ["ink", "prescription"].includes(value) ? value : "keyboard";
    if (mode !== next) { pageIndex = 0; undo = []; redo = []; }
    mode = next; previewTemplate = defaultPaper();
    const host = document.getElementById(mode === "prescription" ? "prescriptionInkHost" : "legacyInkHost");
    if (host) host.append(ui.panel);
    document.body.dataset.inputMode = mode === "ink" ? "ink" : "keyboard";
    ui.panel.dataset.context = mode;
    ui.panel.classList.toggle("is-hidden", mode === "keyboard");
    dom.caseForm.classList.toggle("is-hidden", mode === "ink");
    dom.workflowNav.classList.toggle("is-hidden", mode === "ink" || !getActiveCase());
    dom.captureShortcutButton.classList.add("is-hidden");
    ui.switches.forEach((b) => { const selected = b.dataset.inputMode === mode; b.classList.toggle("is-active", selected); b.setAttribute("aria-pressed", String(selected)); });
    updateControls();
    if (mode !== "keyboard") requestAnimationFrame(draw);
    dom.dataFields.forEach(autoResize);
    syncHeaderSize();
  }
  function changePage(index) {
    if (index < 0 || index >= Math.max(1, visiblePages().length)) return;
    finish(); pageIndex = index; undo = []; redo = []; ui.stage.scrollTop = 0; updateControls(); draw();
  }
  function selectTemplate(id) {
    if (!I.template(id) || !getActiveCase()) return;
    finish();
    const pages = getActiveCase().ink.pages;
    if (currentTemplate() === id) return;
    if (!pages.length) { previewTemplate = id; changePage(0); return; }
    const index = pages.findIndex((page) => page.template === id);
    if (index !== -1) changePage(index);
    else addPage(id);
  }
  function addPage(templateId) {
    finish(); const item = getActiveCase(); if (!canEdit() || item.ink.pages.length >= 50) return;
    // Existing pages are never re-templated. A different paper is always a new page.
    if (!visiblePages().length) {
      previewTemplate = templateId; if (ensurePage()) { updateControls(); draw(); saveInk(); } return;
    }
    item.ink.pages.push(I.createPage(makeUid(), templateId));
    if (templateId) item.ink.version = 2;
    changePage(visiblePages().length - 1); saveInk();
  }
  function updateControls() {
    const count = visiblePages().length;
    const totalCount = getActiveCase()?.ink?.pages.length || 0;
    const id = currentTemplate(), paper = I.template(id);
    ui.title.textContent = paper?.title || "空白页";
    ui.pages.textContent = `第 ${pageIndex + 1} / ${Math.max(count, 1)} 页`;
    ui.prev.disabled = pageIndex <= 0; ui.next.disabled = pageIndex >= count - 1;
    ui.undo.disabled = !undo.length || !canEdit(); ui.redo.disabled = !redo.length || !canEdit();
    ui.add.disabled = ui.blank.disabled = totalCount >= 50 || !canEdit();
    ui.add.textContent = paper ? "＋ 续页" : "＋ 加页";
    ui.export.disabled = !getActiveCase() || (!paper && !activePage()?.strokes.length);
    ui.templates.forEach((button) => {
      const selected = button.dataset.inkTemplate === id;
      button.classList.toggle("is-active", selected); button.setAttribute("aria-pressed", String(selected));
      const exists = getActiveCase()?.ink?.pages.some((page) => page.template === button.dataset.inkTemplate);
      button.disabled = !selected && !exists && (totalCount >= 50 || !canEdit());
    });
    ui.summary.textContent = paper ? `${paper.title}：${paper.blocks.map((b) => `${b[4]}，${b[5]}`).join("；")}` : "原空白页保持不变；点击上方病史、四诊或辨证处置可添加模板页。";
    const movement = finger ? "单指书写 · 两指拖动纸面" : "单指或两指拖动纸面";
    document.getElementById("inkGestureHint").textContent = `${movement} · 两指轻点撤销 · 三指轻点重做`;
    ui.live.setAttribute("aria-label", `${paper?.title || "空白"}手写纸，用 Apple Pencil 记录；${movement}；两指轻点撤销，三指轻点重做`);
    ui.paper.dataset.template = id || "blank";
    const status = document.getElementById("inkOperationState");
    if (status) status.textContent = !canEdit() ? "暂停编辑，请查看顶部保存提示" :
      gesture ? "正在落笔…" : `已记录 ${activePage()?.strokes.length || 0} 笔 · 可撤销 ${undo.length} 步 · 可重做 ${redo.length} 步`;

  }
  function historyMove(from, to) {
    finish(); if (!canEdit() || !from.length || !activePage()) return false;
    to.push(I.copy(activePage().strokes)); activePage().strokes = from.pop(); saveInk(); draw();
    return true;
  }
  async function exportPng() {
    finish(); if (!getActiveCase()) return;
    const page = activePage() || I.createPage("preview", currentTemplate());
    const filename = `${safeFilename(getActiveCase().caseId)}-手写-${pageIndex + 1}.png`;
    const canvas = document.createElement("canvas"); canvas.width = I.WIDTH * 2; canvas.height = I.HEIGHT * 2;
    const ctx = canvas.getContext("2d"); ctx.scale(2, 2); ctx.fillStyle = "white"; ctx.fillRect(0, 0, I.WIDTH, I.HEIGHT);
    I.paintTemplate(ctx, page.template);
    page.strokes.forEach((s) => paint(ctx, s));
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) { showToast("图片生成失败，请导出 JSON 备份", "warning"); return; }
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    downloadBlob(file.name, file); showToast("已导出本页图片");
  }
  function render() {
    if (!ui) return;
    const item = getActiveCase();
    if (boundUid && boundUid !== item?.uid && mode === "ink") setMode("prescription");
    if (boundUid !== item?.uid || boundInk !== item?.ink) {
      if (gesture || touchSession) finish();
      const changedCase = boundUid !== item?.uid;
      const changedDrawing = JSON.stringify(boundInk) !== JSON.stringify(item?.ink);
      if (changedCase) { pageIndex = 0; previewTemplate = defaultPaper(); }
      boundUid = item?.uid; boundInk = item?.ink; pageIndex = Math.min(pageIndex, Math.max(0, (visiblePages().length || 1) - 1));
      if (changedCase || changedDrawing) { undo = []; redo = []; }
      requestAnimationFrame(draw);
    }
    document.body.dataset.inputMode = mode === "ink" ? "ink" : "keyboard";
    dom.workflowNav.classList.toggle("is-hidden", !item || mode === "ink");
    dom.captureShortcutButton.classList.toggle("is-hidden", !item || mode === "ink");
    updateControls();
  }
  function setup() {
    const byId = (id) => document.getElementById(id);
    ui = { panel: byId("inkPanel"), paper: byId("inkPaper"), stage: byId("inkStage"), base: byId("inkCanvas"), live: byId("inkLiveCanvas"), empty: byId("inkEmpty"), pages: byId("inkPageCount"), title: byId("inkPageTitle"), summary: byId("inkTemplateSummary"), prev: byId("inkPrev"), next: byId("inkNext"), add: byId("inkAdd"), blank: byId("inkBlank"), undo: byId("inkUndo"), redo: byId("inkRedo"), export: byId("inkExport"), switches: [...document.querySelectorAll("[data-input-mode]")], templates: [...document.querySelectorAll("[data-ink-template]")] };
    ui.templates.forEach((b) => b.addEventListener("click", () => selectTemplate(b.dataset.inkTemplate)));
    ui.switches.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.inputMode)));
    document.querySelectorAll("[data-ink-tool]").forEach((b) => b.addEventListener("click", () => {
      finish(); tool = b.dataset.inkTool;
      document.querySelectorAll("[data-ink-tool]").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
      ui.paper.dataset.tool = tool;
    }));
    document.querySelectorAll("[data-ink-color]").forEach((b) => b.addEventListener("click", () => {
      finish(); color = b.dataset.inkColor;
      document.querySelectorAll("[data-ink-color]").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    }));
    byId("inkWidth").addEventListener("change", (e) => { finish(); width = Number(e.target.value); });
    byId("inkFinger").addEventListener("change", (e) => { finish(); finger = e.target.checked; updateControls(); });
    ui.prev.addEventListener("click", () => changePage(pageIndex - 1)); ui.next.addEventListener("click", () => changePage(pageIndex + 1));
    ui.add.addEventListener("click", () => addPage(currentTemplate()));
    ui.blank.addEventListener("click", () => addPage(null));
    ui.undo.addEventListener("click", () => historyMove(undo, redo)); ui.redo.addEventListener("click", () => historyMove(redo, undo));
    ui.export.addEventListener("click", exportPng);
    for (const [name, fn] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", (e) => up(e, true)], ["lostpointercapture", (e) => up(e, true)]]) ui.live.addEventListener(name, fn);
    // Capture at document level too: a lift outside the paper must still commit.
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", (e) => up(e, true), true);
    if (nativeTouch) {
      for (const [name, phase] of [["touchstart", "start"], ["touchmove", "move"], ["touchend", "end"], ["touchcancel", "cancel"]]) {
        ui.live.addEventListener(name, (e) => nativeTouches(e, phase), { passive: false });
      }
    }
    if (nativeTouch) {
      for (const [name, phase] of [["touchend", "end"], ["touchcancel", "cancel"]]) {
        document.addEventListener(name, (e) => nativeTouches(e, phase), { passive: false });
      }
    }
    document.addEventListener("keydown", (e) => {
      if (mode === "keyboard" || document.querySelector("dialog[open]") || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? historyMove(redo, undo) : historyMove(undo, redo); }
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) finish(); });
    window.addEventListener("pagehide", finish);
    if (window.ResizeObserver) new ResizeObserver(draw).observe(ui.paper);
    setMode("prescription");
  }
  window.zhenjianInkUi = { setup, render, finish, setMode, isDrawing: () => Boolean(gesture || touchSession) };
})();
