"use strict";

const STORAGE_KEY = window.ZHENJIAN_BRIDGE ? "zhenjian_bridge_cases_v1" : "zhenjian_cases_v1";
const ACTIVE_CASE_KEY = window.ZHENJIAN_BRIDGE ? "zhenjian_bridge_active_v1" : "zhenjian_active_case_v1";
const DATA_VERSION = 3;
let appReadyResolve;
window.zhenjianReady = new Promise((resolve) => { appReadyResolve = resolve; });

const FIELD_LABELS = {
  fourExamination: "四诊资料",
  patientId: "患者编号",
  patientName: "姓名 / 代称",
  patientSex: "性别",
  patientAge: "年龄",
  occupation: "职业",
  visitType: "初诊 / 复诊",
  familyHistory: "家族史",
  allergies: "过敏史",
  physicalExam: "体格检查",
  investigations: "辅助检查",
  westernDiagnosis: "西医诊断",
  medicationDirections: "剂数与用法",
  followUpPlan: "医嘱与随访",

  firstImpression: "望闻所见",
  complexion: "面色与皮肤",
  spirit: "神态与精神",
  posture: "形体、姿势与步态",
  voiceBreath: "声音、呼吸与气味",
  initialInference: "我的初步推测",
  initialQuestions: "接下来最想确认什么",
  chiefComplaint: "主诉",
  presentIllness: "现病史与症状演变",
  associatedSymptoms: "伴随症状与关键阴性",
  history: "既往史、用药与体质线索",
  dailyState: "饮食、睡眠、情志与二便",
  teacherQuestions: "老师重点追问及患者回答",
  tongue: "舌象",
  pulse: "脉象",
  evidenceSummary: "四诊证据小结",
  studentDiagnosis: "我的病名 / 主证 / 兼证",
  studentReasoning: "我的依据与鉴别",
  teacherDiagnosis: "中医诊断（老师）",
  teacherEvidence: "老师点出的关键证据",
  pathogenesis: "核心病机",
  treatmentPrinciple: "治法",
  formula: "主方 / 合方",
  prescription: "处方原始记录",
  formulaStructure: "方中骨架 / 小方单元",
  modifications: "加减与对应症状",
  teacherExplanation: "老师解释",
  pendingConfirmation: "仍需向老师确认",
  diagnosisGap: "我与老师判断的差异",
  takeaway: "本病例最值得记住的一点",
  studyTasks: "课后检索与学习任务",
  obsidianNotes: "自由笔记"
};

const FIELD_KEYS = Object.keys(FIELD_LABELS);
const CHECKLIST_ITEMS = [
  { label: "主诉与病程明确", fields: ["chiefComplaint", "presentIllness"] },
  { label: "舌脉已记录", fields: ["tongue", "pulse"] },
  { label: "老师结论已确认", fields: ["teacherDiagnosis"] },
  { label: "核心病机已提炼", fields: ["pathogenesis"] },
  { label: "方中骨架已识别", fields: ["formula", "formulaStructure"] },
  { label: "诊断差异已复盘", fields: ["diagnosisGap", "takeaway"] }
];

const STATUS_LABELS = {
  draft: "跟诊中",
  review: "待复盘",
  done: "已完成"
};

const CAPTURE_LABELS = {
  record: "记录",
  inference: "推测",
  pending: "待确认"
};

const state = {
  cases: [],
  activeUid: null,
  step: 1,
  filter: "all",
  captureType: "record",
  search: "",
  saveTimer: null
};

const dom = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheDom();
  await loadCases();
  bindEvents();
  window.zhenjianInkUi?.setup();
  window.zhenjianPrescription?.setup();
  renderAll();
  syncHeaderSize();
  if ("ResizeObserver" in window) {
    const headerObserver = new ResizeObserver(syncHeaderSize);
    headerObserver.observe(dom.topbar);
  }
  window.addEventListener("resize", syncHeaderSize, { passive: true });
  window.addEventListener("zhenjian-storage-external", () => {
    state.storageError = true;
    dom.autosaveState.textContent = "另一窗口有更新，请导出本页后刷新";
    showToast("另一窗口已保存新修改，本页暂停写入。可先导出本页 JSON 保留内容。", "warning");
    window.zhenjianSync?.storageFailed();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { window.zhenjianInkUi?.finish(); saveNow(); } });
  document.getElementById("installButton").addEventListener("click", () => document.getElementById("installModal").showModal());
  document.getElementById("applyUpdate").addEventListener("click", applySavedUpdate);
  const fitKeyboard = () => {
    const viewport = window.visualViewport;
    const covered = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    document.documentElement.style.setProperty("--keyboard-inset", `${covered}px`);
    if (covered > 100 && document.activeElement?.matches("input, textarea")) {
      requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: "nearest" }));
    }
  };
  window.visualViewport?.addEventListener("resize", fitKeyboard);
  fitKeyboard();
  appReadyResolve(!state.storageError);

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    const offline = document.getElementById("offlineState");
    const worker = window.ZHENJIAN_BRIDGE ? "./bridge-sw.js" : "./sw.js";
    const checkCache = async () => {
      try {
        const cacheName = window.ZHENJIAN_BRIDGE ? "zhenjian-obsidian-bridge-v10" : "zhenjian-v18";
        const cache = await caches.open(cacheName);
        const ready = await Promise.all(["./__offline_ready", "./index.html", "./app.js", "./ink-core.js", "./ink-ui.js", "./record-store.js", "./note-zip.js", "./prescription-ui.js", "./styles.css"].map((url) => cache.match(url)));
        offline.textContent = ready.every(Boolean) ? "离线可用" : "离线资源准备中，请保持联网";
      } catch { offline.textContent = "离线资源未准备好，请保持联网"; }
    };
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) document.getElementById("updateBanner").classList.remove("is-hidden"); checkCache();
    });
    navigator.serviceWorker.register(worker).then(async (registration) => {
      await navigator.serviceWorker.ready; checkCache();
      registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", checkCache));
    }).catch(() => { offline.textContent = "离线资源准备失败，请联网重开"; });
    navigator.storage?.persist?.().catch(() => {});
  }
}

function cacheDom() {
  const ids = [
    "topbar",
    "workflowNav",
    "sidebarToggle",
    "sidebarClose",
    "sidebar",
    "sidebarScrim",
    "brandHome",
    "privacyStatus",
    "privacyStatusText",
    "openExportButton",
    "newCaseButton",
    "welcomeNewCase",
    "caseSearch",
    "caseList",
    "caseCount",
    "welcomeView",
    "caseView",
    "caseId",
    "autosaveState",
    "caseStatus",
    "visitDate",
    "caseMenuButton",
    "caseMenu",
    "duplicateCaseButton",
    "copyMarkdownButton",
    "deleteCaseButton",
    "quickCaptureInput",
    "addCaptureButton",
    "captureFeed",
    "caseForm",
    "generateReviewButton",
    "completionChecklist",
    "captureShortcutButton",
    "completeCaseButton",
    "exportModal",
    "exportJsonButton",
    "exportMarkdownButton",
    "importJsonInput",
    "toastRegion", "patientVisitSummary", "compareCasesButton", "newFollowupButton",
    "compareModal", "compareSearch", "compareSelect", "compareIdentity", "compareOnlyChanges",
    "comparisonContent", "linkPatientButton", "closeCompareButton"
  ];

  ids.forEach((id) => {
    dom[id] = document.getElementById(id);
  });
  dom.dataFields = [...document.querySelectorAll("[data-field]")];
  dom.workflowSteps = [...document.querySelectorAll(".workflow-step")];
  dom.formSteps = [...document.querySelectorAll(".form-step")];
  dom.filterChips = [...document.querySelectorAll(".filter-chip")];
  dom.captureTypes = [...document.querySelectorAll(".type-chip")];
}

async function loadCases() {
  try {
    window.zhenjianStore = await new ZhenjianRecordStore(STORAGE_KEY).open();
    let saved = await window.zhenjianStore.read();
    if (saved.cases === undefined) {
      const raw = localStorage.getItem(STORAGE_KEY);
      const cases = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(cases)) throw new Error("原病例格式无效");
      const rawMeta = window.ZHENJIAN_BRIDGE ? localStorage.getItem("zhenjian_bridge_sync_v1") : null;
      saved = { cases, ...(rawMeta ? { syncMeta: JSON.parse(rawMeta) } : {}) };
      // Validate before migration. The original localStorage backup is kept intact.
      cases.forEach((item) => { if (!normalizeCase(item)) throw new Error("原病例格式无效"); });
      await window.zhenjianStore.write(saved);
    }
    if (!Array.isArray(saved.cases)) throw new Error("病例数据无效");
    const restoredCases = saved.cases.map(normalizeCase);
    if (restoredCases.some((item) => !item)) throw new Error("病例格式无效");
    state.cases = restoredCases;
    window.zhenjianInitialSyncMeta = saved.syncMeta;
    const remembered = localStorage.getItem(ACTIVE_CASE_KEY);
    state.activeUid = state.cases.some((item) => item.uid === remembered) ? remembered :
      [...state.cases].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0]?.uid || null;
  } catch (error) {
    state.storageError = true;
    showToast("本机记录无法安全打开：" + error.message + "。已暂停保存。", "warning");
    dom.newCaseButton.disabled = dom.welcomeNewCase.disabled = true;
    document.querySelector(".welcome-copy").textContent = "本机记录暂时无法读取。请保留此浏览器的数据，关闭其他诊间窗口后重试。";
  }
}

function normalizeCase(input) {
  if (!input || typeof input !== "object") return null;
  const now = new Date().toISOString();
  const fields = {};
  FIELD_KEYS.forEach((key) => {
    fields[key] = typeof input.fields?.[key] === "string" ? input.fields[key] : "";
  });

  return {
    uid: typeof input.uid === "string" && input.uid ? input.uid : makeUid(),
    caseId: typeof input.caseId === "string" && input.caseId ? input.caseId.slice(0, 80) : generateCaseId(),
    visitDate: isIsoDate(input.visitDate) ? input.visitDate : todayIso(),
    status: Object.hasOwn(STATUS_LABELS, input.status) ? input.status : "draft",
    step: [1, 2, 3].includes(Number(input.step)) ? Number(input.step) : 1,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    fields,
    ink: ZhenjianInk.normalize(input.ink),
    prescriptionImages: ZhenjianInk.normalizeImages(input.prescriptionImages),
    captures: Array.isArray(input.captures)
      ? input.captures
          .filter((entry) => entry && typeof entry.text === "string")
          .map((entry) => ({
            id: entry.id || makeUid(),
            type: Object.hasOwn(CAPTURE_LABELS, entry.type) ? entry.type : "record",
            text: entry.text.slice(0, 10000),
            createdAt: entry.createdAt || now
          }))
      : []
  };
}

function bindEvents() {
  document.querySelector("#caseForm").addEventListener("submit", (event) => event.preventDefault());
  dom.compareCasesButton.addEventListener("click", openComparison);
  dom.newFollowupButton.addEventListener("click", createFollowup);
  dom.closeCompareButton.addEventListener("click", () => dom.compareModal.close());
  dom.compareSearch.addEventListener("input", renderComparisonChoices);
  dom.compareSelect.addEventListener("change", renderComparison);
  dom.compareOnlyChanges.addEventListener("change", renderComparison);
  dom.linkPatientButton.addEventListener("click", linkComparedPatient);
  dom.newCaseButton.addEventListener("click", () => createNewCase());
  dom.welcomeNewCase.addEventListener("click", () => createNewCase());
  dom.brandHome.addEventListener("click", (event) => {
    event.preventDefault();
    if (state.activeUid) scrollTo({ top: 0, behavior: "smooth" });
  });

  dom.sidebarToggle.addEventListener("click", openSidebar);
  dom.sidebarClose.addEventListener("click", closeSidebar);
  dom.sidebarScrim.addEventListener("click", closeSidebar);
  const desktopViewport = window.matchMedia("(min-width: 861px)");
  desktopViewport.addEventListener?.("change", (event) => {
    if (event.matches) closeSidebar();
  });

  dom.caseSearch.addEventListener("input", (event) => {
    state.search = event.target.value.trim().toLowerCase();
    renderCaseList();
  });

  dom.filterChips.forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      dom.filterChips.forEach((item) => item.classList.toggle("is-active", item === button));
      renderCaseList();
    });
  });

  dom.workflowSteps.forEach((button) => {
    button.addEventListener("click", () => setStep(Number(button.dataset.step)));
  });

  dom.captureShortcutButton.addEventListener("click", () => {
    dom.quickCaptureInput.focus({ preventScroll: true });
    document.querySelector(".quick-capture")?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  });
  dom.completeCaseButton.addEventListener("click", () => {
    const active = getActiveCase();
    if (!active) return;
    active.status = "done";
    active.updatedAt = new Date().toISOString();
    saveNow();
    renderAll();
    showToast("已标记为完成，三个记录区仍可随时补充");
  });

  let workflowScrollFrame = null;
  window.addEventListener(
    "scroll",
    () => {
      if (workflowScrollFrame) return;
      workflowScrollFrame = window.requestAnimationFrame(() => {
        workflowScrollFrame = null;
        syncWorkflowToScroll();
      });
    },
    { passive: true }
  );

  dom.dataFields.forEach((field) => {
    field.addEventListener(field.tagName === "SELECT" ? "change" : "input", () => {
      const active = getActiveCase();
      if (!active) return;
      active.fields[field.dataset.field] = field.value;
      markChanged(active);
      updateDerivedUi();
      autoResize(field);
      renderCaseList();
    });
  });

  document.querySelectorAll("[data-reveal-on-content]").forEach((detail) => {
    detail.addEventListener("toggle", () => {
      if (detail.open) detail.querySelectorAll("textarea").forEach(autoResize);
    });
  });

  dom.caseId.addEventListener("input", () => {
    const active = getActiveCase();
    if (!active) return;
    active.caseId = dom.caseId.value.slice(0, 80);
    markChanged(active);
    renderCaseList();
  });

  dom.visitDate.addEventListener("change", () => {
    const active = getActiveCase();
    if (!active || !isIsoDate(dom.visitDate.value)) return;
    active.visitDate = dom.visitDate.value;
    markChanged(active);
    renderCaseList();
  });

  dom.caseStatus.addEventListener("change", () => {
    const active = getActiveCase();
    if (!active) return;
    active.status = dom.caseStatus.value;
    markChanged(active);
    renderCaseList();
    renderWorkflow();
  });

  dom.captureTypes.forEach((button) => {
    button.addEventListener("click", () => {
      state.captureType = button.dataset.type;
      dom.captureTypes.forEach((item) => item.classList.toggle("is-active", item === button));
      dom.quickCaptureInput.focus();
    });
  });

  dom.addCaptureButton.addEventListener("click", addCapture);
  dom.quickCaptureInput.addEventListener("input", () => autoResize(dom.quickCaptureInput));
  dom.quickCaptureInput.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      addCapture();
    }
  });

  dom.caseMenuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    dom.caseMenu.classList.toggle("is-hidden");
  });
  document.addEventListener("click", (event) => {
    if (!dom.caseMenu.contains(event.target) && event.target !== dom.caseMenuButton) {
      dom.caseMenu.classList.add("is-hidden");
    }
  });

  dom.duplicateCaseButton.addEventListener("click", duplicateActiveCase);
  dom.copyMarkdownButton.addEventListener("click", copyCurrentMarkdown);
  dom.deleteCaseButton.addEventListener("click", deleteActiveCase);
  dom.generateReviewButton.addEventListener("click", generateReviewPrompts);

  dom.openExportButton.addEventListener("click", openExportModal);
  dom.exportJsonButton.addEventListener("click", exportAllJson);
  dom.exportMarkdownButton.addEventListener("click", exportCurrentMarkdown);
  dom.importJsonInput.addEventListener("change", importJsonBackup);

  document.addEventListener("keydown", async (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      window.zhenjianInkUi?.finish();
      if (await saveNow()) showToast("文字与手写页已保存到本机");
    }
    if (event.key === "Escape") closeSidebar();
  });

  window.addEventListener("beforeunload", saveNow);
}

function renderAll() {
  const active = getActiveCase();
  dom.welcomeView.classList.toggle("is-hidden", Boolean(active));
  dom.caseView.classList.toggle("is-hidden", !active);
  dom.workflowNav.classList.toggle("is-hidden", !active);
  dom.captureShortcutButton.classList.toggle("is-hidden", !active);
  renderCaseList();
  updateStorageUi();
  window.zhenjianInkUi?.render();
  window.zhenjianPrescription?.render();

  if (!active) {
    updatePrivacyStatus();
    return;
  }

  state.step = active.step;
  dom.caseId.value = active.caseId;
  dom.visitDate.value = active.visitDate;
  dom.caseStatus.value = active.status;
  dom.dataFields.forEach((field) => {
    field.value = active.fields[field.dataset.field] || "";
    autoResize(field);
  });
  const oldPrescription = document.getElementById("legacyPrescriptionText");
  if (oldPrescription) { oldPrescription.hidden = !active.fields.prescription?.trim(); oldPrescription.open = false; }
  updateDetailSections(active, true);
  renderWorkflow();
  renderCaptureFeed();
  updateDerivedUi();
}

function updateDetailSections(active, reveal = false) {
  if (!active) return;
  document.querySelectorAll("[data-reveal-on-content]").forEach((detail) => {
    const fields = [...detail.querySelectorAll("[data-field]")];
    const filled = fields.filter((field) => active.fields[field.dataset.field]?.trim()).length;
    const badge = detail.querySelector(".detail-count");
    if (badge) badge.textContent = filled ? `${filled} 项有记录` : "";
    if (detail.dataset.legacy) detail.hidden = !filled && !active.captures.length;
    if (reveal && detail.dataset.caseUid !== active.uid) {
      detail.open = detail.dataset.legacy ? false : filled > 0;
      detail.dataset.caseUid = active.uid;
    }
    if (reveal && detail.open) fields.forEach(autoResize);
  });
}

function renderCaseList() {
  const fragment = document.createDocumentFragment();
  const filtered = [...state.cases]
    .filter((item) => state.filter === "all" || item.status === state.filter)
    .filter(matchesSearch)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

  dom.caseList.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-list";
    empty.textContent = state.cases.length ? "没有符合当前筛选的病例" : "尚无病例记录\n点击右上角“新建病例”开始";
    empty.style.whiteSpace = "pre-line";
    dom.caseList.append(empty);
    return;
  }

  filtered.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `case-item${item.uid === state.activeUid ? " is-active" : ""}`;
    button.addEventListener("click", () => selectCase(item.uid));

    const top = document.createElement("div");
    top.className = "case-item-top";
    const title = document.createElement("strong");
    title.textContent = item.caseId || "未命名病例";
    const dot = document.createElement("span");
    dot.className = `case-status-dot ${item.status}`;
    dot.title = STATUS_LABELS[item.status];
    top.append(title, dot);

    const complaint = document.createElement("p");
    complaint.textContent = compactText(item.fields.chiefComplaint) || "尚未填写主诉";

    const foot = document.createElement("div");
    foot.className = "case-item-foot";
    const date = document.createElement("time");
    date.dateTime = item.visitDate;
    date.textContent = formatDate(item.visitDate, false);
    const progress = document.createElement("span");
    progress.textContent = STATUS_LABELS[item.status];
    foot.append(date, progress);

    const identity = document.createElement("div");
    identity.className = "case-patient";
    identity.textContent = patientCaption(item);
    button.append(top, identity, complaint, foot);
    fragment.append(button);
  });
  dom.caseList.append(fragment);
}

function matchesSearch(item) { return searchRecord(item, state.search); }
function searchRecord(item, query) {
  const text = [item.caseId, item.fields.patientId, item.fields.patientName, item.visitDate,
    item.fields.chiefComplaint, item.fields.teacherDiagnosis, item.fields.formula, item.fields.pathogenesis]
    .join(" ").normalize("NFKC").toLowerCase();
  return String(query || "").normalize("NFKC").trim().toLowerCase().split(/\s+/).every((part) => text.includes(part));
}
function samePatient(a, b) {
  const id = a?.fields.patientId?.trim();
  return Boolean(id && id === b?.fields.patientId?.trim());
}
function patientCaption(item) {
  return [item.fields.patientName, item.fields.patientId].filter((s) => s?.trim()).join(" · ") || "尚未关联患者";
}
function chronological(cases) {
  return [...cases].sort((a, b) => a.visitDate.localeCompare(b.visitDate) || a.createdAt.localeCompare(b.createdAt) || a.uid.localeCompare(b.uid));
}
function previousVisit(active, cases) {
  const visits = chronological(cases.filter((item) => item.uid === active.uid || samePatient(active, item)));
  const index = visits.findIndex((item) => item.uid === active.uid);
  return visits[index - 1] || null;
}
function followupFields(active) {
  const fields = Object.fromEntries(FIELD_KEYS.map((key) => [key, ""]));
  for (const key of ["patientId", "patientName", "patientSex", "patientAge", "occupation", "history", "familyHistory", "allergies"]) fields[key] = active.fields[key] || "";
  fields.visitType = "复诊";
  return fields;
}

function renderWorkflow() {
  const active = getActiveCase();
  dom.workflowSteps.forEach((button) => {
    const step = Number(button.dataset.step);
    const isCurrent = step === state.step;
    button.classList.toggle("is-active", isCurrent);
    button.setAttribute("aria-current", isCurrent ? "true" : "false");
  });
  dom.formSteps.forEach((panel) => {
    panel.classList.toggle("is-current", Number(panel.dataset.stepPanel) === state.step);
  });
  dom.completeCaseButton.disabled = active?.status === "done";
  dom.completeCaseButton.textContent = active?.status === "done" ? "已完成" : "完成记录";
}

function renderCaptureFeed() {
  const active = getActiveCase();
  dom.captureFeed.replaceChildren();
  if (!active || !active.captures.length) return;

  [...active.captures]
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .forEach((entry) => {
      const row = document.createElement("div");
      row.className = `capture-entry ${entry.type}`;
      const type = document.createElement("span");
      type.className = "entry-type";
      type.textContent = CAPTURE_LABELS[entry.type];
      const text = document.createElement("p");
      text.textContent = entry.text;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", "删除这条随手记");
      remove.textContent = "×";
      remove.addEventListener("click", () => removeCapture(entry.id));
      row.append(type, text, remove);
      dom.captureFeed.append(row);
    });
}

function updateDerivedUi() {
  const active = getActiveCase();
  if (!active) return;
  updateDetailSections(active);
  window.zhenjianPrescription?.renderLegacy();
  renderChecklist(active);
  updatePrivacyStatus(active);
  updateStorageUi();
  const count = state.cases.filter((item) => samePatient(active, item)).length;
  dom.patientVisitSummary.textContent = active.fields.patientId?.trim() ? `本患者 ${count} 次就诊 · 可与历次记录对照` : "旧病例可在对照中确认关联";
  if (dom.compareModal.open) renderComparison();
}

function renderChecklist(active) {
  dom.completionChecklist.replaceChildren();
  CHECKLIST_ITEMS.forEach((item) => {
    const complete = item.fields.every((key) => Boolean(active.fields[key].trim()));
    const element = document.createElement("span");
    element.className = `check-item${complete ? " is-complete" : ""}`;
    element.textContent = item.label;
    dom.completionChecklist.append(element);
  });
}

function updateStorageUi() {
  dom.caseCount.textContent = `${state.cases.length} 例`;
}

function updatePrivacyStatus(active = getActiveCase()) {
  const warnings = active ? findPrivacyWarnings(active) : [];
  dom.privacyStatus.classList.toggle("is-hidden", warnings.length === 0);
  dom.privacyStatusText.textContent = warnings.length
    ? `请去除可识别信息：${warnings.join("、")}`
    : "";
}

function createNewCase(initialFields = null) {
  if (state.storageError || window.zhenjianSync?.canSave() === false) return;
  window.zhenjianInkUi?.finish();
  const now = new Date().toISOString();
  const fields = Object.fromEntries(FIELD_KEYS.map((key) => [key, ""]));
  fields.patientId = makePatientId();
  if (initialFields) Object.assign(fields, initialFields);
  const newCase = {
    uid: makeUid(),
    caseId: generateCaseId(),
    visitDate: todayIso(),
    status: "draft",
    step: 1,
    createdAt: now,
    updatedAt: now,
    fields,
    captures: [],
    prescriptionImages: [],
    ink: ZhenjianInk.empty()
  };
  state.cases.push(newCase);
  state.activeUid = newCase.uid;
  state.step = 1;
  localStorage.setItem(ACTIVE_CASE_KEY, newCase.uid);
  saveNow();
  renderAll();
  closeSidebar();
  if (document.body.dataset.inputMode !== "ink") requestAnimationFrame(() => dom.dataFields.find((field) => field.dataset.field === "chiefComplaint")?.focus());
  showToast(initialFields ? "已新增复诊；请核对基本信息，本次症状和处方待填写" : "已创建本次就诊记录");
}

function selectCase(uid) {
  window.zhenjianInkUi?.finish();
  if (!state.cases.some((item) => item.uid === uid)) return;
  saveNow();
  state.activeUid = uid;
  const active = getActiveCase();
  state.step = active.step;
  localStorage.setItem(ACTIVE_CASE_KEY, uid);
  renderAll();
  closeSidebar();
  scrollTo({ top: 0, behavior: "smooth" });
}

function setStep(step) {
  window.zhenjianInkUi?.setMode("prescription");
  const next = Math.max(1, Math.min(3, step));
  const active = getActiveCase();
  if (!active) return;
  state.step = next;
  active.step = next;
  renderWorkflow();
  requestAnimationFrame(() => {
    const panel = document.querySelector(`[data-step-panel="${next}"]`);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  });
}

function scrollBehavior() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function syncHeaderSize() {
  const height = Math.ceil(dom.topbar.getBoundingClientRect().height);
  document.documentElement.style.setProperty("--topbar-height", `${height}px`);
  syncWorkflowToScroll();
}

function syncWorkflowToScroll() {
  if (document.body.dataset.inputMode === "ink") return;
  if (!getActiveCase() || dom.caseView.classList.contains("is-hidden")) return;
  const marker = dom.topbar.getBoundingClientRect().bottom + 17;
  let visibleStep = 1;
  dom.formSteps.forEach((panel) => {
    if (panel.getBoundingClientRect().top <= marker) {
      visibleStep = Number(panel.dataset.stepPanel);
    }
  });
  if (visibleStep === state.step) return;
  state.step = visibleStep;
  const active = getActiveCase();
  if (active) active.step = visibleStep;
  renderWorkflow();
}

function addCapture() {
  const active = getActiveCase();
  const text = dom.quickCaptureInput.value.trim();
  if (!active || !text) {
    if (!text) showToast("先写下要记录的内容", "warning");
    return;
  }
  active.captures.push({
    id: makeUid(),
    type: state.captureType,
    text,
    createdAt: new Date().toISOString()
  });
  dom.quickCaptureInput.value = "";
  dom.quickCaptureInput.style.height = "auto";
  markChanged(active);
  renderCaptureFeed();
  updatePrivacyStatus(active);
  showToast(`已添加为“${CAPTURE_LABELS[state.captureType]}”`);
}

function removeCapture(id) {
  const active = getActiveCase();
  if (!active) return;
  active.captures = active.captures.filter((entry) => entry.id !== id);
  markChanged(active);
  renderCaptureFeed();
  updatePrivacyStatus(active);
}

function duplicateActiveCase() {
  window.zhenjianInkUi?.finish();
  const active = getActiveCase();
  if (!active) return;
  const copy = normalizeCase(JSON.parse(JSON.stringify(active)));
  const now = new Date().toISOString();
  copy.uid = makeUid();
  copy.caseId = generateCaseId();
  copy.visitDate = todayIso();
  copy.status = "draft";
  copy.step = 1;
  copy.createdAt = now;
  copy.updatedAt = now;
  copy.captures = copy.captures.map((entry) => ({ ...entry, id: makeUid() }));
  state.cases.push(copy);
  state.activeUid = copy.uid;
  state.step = 1;
  dom.caseMenu.classList.add("is-hidden");
  saveNow();
  renderAll();
  showToast("已复制全部内容；若用于复诊，请核对本次症状和处方");
}

async function deleteActiveCase() {
  window.zhenjianInkUi?.finish();
  const active = getActiveCase();
  if (!active) return;
  const confirmed = window.confirm(window.ZHENJIAN_BRIDGE
    ? `将 ${active.caseId} 移出病例列表？同步后，笔记将移入连接程序的归档目录。`
    : `确定删除 ${active.caseId}？此操作无法在应用内撤销，请先导出备份。`);
  if (!confirmed) return;
  if (await window.zhenjianSync?.deleted(active.uid) === false) return;
  const index = state.cases.findIndex((item) => item.uid === active.uid);
  state.cases.splice(index, 1);
  const next = state.cases[Math.min(index, state.cases.length - 1)] || null;
  state.activeUid = next?.uid || null;
  if (next) localStorage.setItem(ACTIVE_CASE_KEY, next.uid);
  else localStorage.removeItem(ACTIVE_CASE_KEY);
  dom.caseMenu.classList.add("is-hidden");
  saveNow();
  renderAll();
  showToast(window.ZHENJIAN_BRIDGE ? "已移出病例列表，等待归档同步" : "病例已从当前浏览器删除", "warning");
}

function generateReviewPrompts() {
  const active = getActiveCase();
  if (!active) return;
  const missing = CHECKLIST_ITEMS.filter(
    (item) => !item.fields.every((key) => Boolean(active.fields[key].trim()))
  ).map((item) => item.label);

  const prompts = [
    "1. 老师最早抓住了哪个信息？我当时是否把它当作关键证据？",
    "2. 哪一次追问改变了辨证方向？它排除了什么可能？",
    "3. 主方中的核心小方或药对，分别对应哪一层病机？",
    "4. 如果患者下次复诊，最需要比较哪三个变化？"
  ];
  if (missing.length) prompts.unshift(`待补全：${missing.join("、")}。`);

  const existing = active.fields.studyTasks.trim();
  const generated = prompts.join("\n");
  active.fields.studyTasks = existing ? `${existing}\n\n【系统复盘提示】\n${generated}` : generated;
  const field = dom.dataFields.find((item) => item.dataset.field === "studyTasks");
  if (field) {
    field.value = active.fields.studyTasks;
    autoResize(field);
    field.focus();
  }
  markChanged(active);
  updateDerivedUi();
  showToast("已根据缺项生成复盘提示");
}

function markChanged(active) {
  active.updatedAt = new Date().toISOString();
  dom.autosaveState.textContent = "正在保存…";
  dom.autosaveState.classList.add("is-saving");
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveNow, 380);
}

async function saveNow() {
  clearTimeout(state.saveTimer); state.saveTimer = null;
  if (state.storageError || !window.zhenjianStore || window.zhenjianSync?.canSave() === false) return false;
  const sequence = state.saveSequence = (state.saveSequence || 0) + 1;
  try {
    await window.zhenjianStore.write({ cases: state.cases });
    try { if (state.activeUid) localStorage.setItem(ACTIVE_CASE_KEY, state.activeUid); } catch {}
    if (sequence === state.saveSequence && !state.saveTimer && dom.autosaveState) {
      dom.autosaveState.textContent = "已保存"; dom.autosaveState.classList.remove("is-saving");
    }
    window.zhenjianSync?.changed(); return true;
  } catch (error) {
    if (error.name === "RevisionConflict") state.storageError = true;
    dom.autosaveState.textContent = "保存失败，请导出备份";
    dom.autosaveState.classList.add("is-saving");
    showToast(error.name === "RevisionConflict" ? error.message : "本机保存失败，请立即导出 JSON 备份", "warning");
    window.zhenjianSync?.storageFailed(); return false;
  }
}

function openExportModal() {
  if (typeof dom.exportModal.showModal === "function") dom.exportModal.showModal();
  else dom.exportModal.setAttribute("open", "");
}

function hasPendingImport() {
  if (window.zhenjianPrescription?.isBusy()) {
    showToast("方药图片正在处理或保存，请完成后再导出或更新", "warning");
    return true;
  }
  if (state.importing) {
    showToast("备份正在导入或保存，请完成后再导出或更新", "warning");
    return true;
  }
  return false;
}

async function applySavedUpdate() {
  if (hasPendingImport()) return;
  window.zhenjianInkUi?.finish();
  const saving = saveNow(), sequence = state.saveSequence;
  if (!await saving || hasPendingImport()) return;
  // A new edit or attachment can start while the storage transaction is running.
  if (state.saveTimer || sequence !== state.saveSequence) {
    showToast("有新的修改正在保存，请保存完成后再更新", "warning");
    return;
  }
  location.reload();
}

function exportAllJson() {
  if (hasPendingImport()) return;
  window.zhenjianInkUi?.finish();
  saveNow();
  const payload = {
    app: "诊间 · 中医跟诊学习台",
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    cases: state.cases
  };
  downloadText(
    `诊间-全部病例-${todayIso()}.json`,
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8"
  );
  showToast(`已导出 ${state.cases.length} 例完整备份`);
}

function inkAssetName(item, index) {
  let hash = 0xcbf29ce484222325n;
  for (const char of item.uid) hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0))) * 0x100000001b3n);
  return `assets/ink-${hash.toString(16)}-${String(index + 1).padStart(2, "0")}.svg`;
}

function exportCurrentMarkdown() {
  if (hasPendingImport()) return;
  window.zhenjianInkUi?.finish();
  const active = getActiveCase();
  if (!active) { showToast("当前没有可导出的病例", "warning"); return; }
  const pages = active.ink?.pages || [];
  if (pages.length || active.prescriptionImages?.length) {
    const files = [[`${safeFilename(active.caseId)}.md`, caseToMarkdown(active)]];
    pages.forEach((page, index) => files.push([inkAssetName(active, index), ZhenjianInk.svg(page)]));
    (active.prescriptionImages || []).forEach((photo, index) => files.push([prescriptionAssetName(active, index), ZhenjianInk.imageBytes(photo)]));
    files.push(["README.txt", "将 Markdown 和 assets 文件夹一起解压到 Obsidian。可编辑笔迹请另外保留完整 JSON 备份。"]);
    downloadBlob(`${safeFilename(active.caseId)}-笔记包.zip`, ZhenjianNoteZip(files));
    showToast("已导出文字和手写图页；解压后一起放入 Obsidian");
  } else {
    downloadText(`${safeFilename(active.caseId)}.md`, caseToMarkdown(active), "text/markdown;charset=utf-8");
    showToast("当前病例已导出为 Markdown");
  }
}

async function copyCurrentMarkdown() {
  window.zhenjianInkUi?.finish();
  const active = getActiveCase();
  if (!active) return;
  dom.caseMenu.classList.add("is-hidden");
  const text = caseToMarkdown(active);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.append(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
  showToast((active.ink?.pages.length || active.prescriptionImages?.length) ? "文字已复制；手写和图片请使用“导出当前笔记”一起保存" : "已复制当前病例的 Markdown");
}

async function importJsonBackup(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = "";
  if (!file || state.importing) return;
  const canImport = () => !state.storageError && window.zhenjianSync?.canSave() !== false;
  if (!canImport()) {
    showToast("当前窗口暂停写入，请先导出本页备份，刷新后再导入", "warning");
    return;
  }
  state.importing = true;
  input.disabled = true;
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed) ? parsed : parsed.cases;
    if (!Array.isArray(incoming)) throw new Error("missing cases");
    // The file picker may stay open while another window or the bridge changes state.
    if (!canImport()) {
      showToast("当前窗口暂停写入，请先导出本页备份，刷新后再导入", "warning");
      return;
    }

    window.zhenjianInkUi?.finish();
    const knownUids = new Set(state.cases.map((item) => item.uid));
    const knownIds = new Set(state.cases.map((item) => item.caseId));
    let added = 0;
    let skipped = 0;
    let firstAdded = null;
    const normalizedIncoming = incoming.map(normalizeCase);
    normalizedIncoming.forEach((normalized) => {
      if (!normalized || knownUids.has(normalized.uid) || knownIds.has(normalized.caseId)) {
        skipped += 1;
        return;
      }
      state.cases.push(normalized);
      knownUids.add(normalized.uid);
      knownIds.add(normalized.caseId);
      firstAdded ||= normalized;
      added += 1;
    });
    if (!added) {
      showToast(`没有新增病例，跳过 ${skipped} 例重复或无效记录`);
      return;
    }
    if (!getActiveCase()) {
      state.activeUid = firstAdded.uid;
      state.step = firstAdded.step;
    }
    renderAll();
    const saved = await saveNow();
    if (!saved) {
      showToast(`已读取 ${added} 例，但尚未保存。请先导出本页 JSON 备份，再处理保存失败`, "warning");
      return;
    }
    dom.exportModal.close();
    closeSidebar();
    showToast(`导入完成：新增 ${added} 例已保存到本机，跳过 ${skipped} 例重复记录`);
  } catch {
    showToast("无法导入：请选择由本工具导出的有效 JSON 文件", "warning");
  } finally {
    state.importing = false;
    input.disabled = false;
  }
}

function caseToMarkdown(item) {
  const lines = [
    "---",
    `case_id: \"${yamlEscape(item.caseId)}\"`,
    `visit_date: ${item.visitDate}`,
    `status: ${item.status}`,
    `updated_at: ${item.updatedAt}`,
    item.fields.patientName?.trim() ? "privacy: personal-learning-record" : "privacy: anonymous-learning-record",
    "---",
    "",
    `# ${item.caseId}`,
    "",
    "> 跟诊学习记录；包含自行填写的患者信息。",
    "",
    "## 随手记",
    ""
  ];

  if (item.captures.length) {
    item.captures.forEach((entry) => {
      lines.push(`- **【${CAPTURE_LABELS[entry.type]}】** ${entry.text.replace(/\n/g, "  \n  ")}`);
    });
  } else {
    lines.push("_无_", "");
  }

  const groups = [
    { title: "基本信息", keys: ["patientId", "patientName", "patientSex", "patientAge", "occupation", "visitType"] },
    { title: "病史", keys: ["chiefComplaint", "presentIllness", "teacherQuestions", "associatedSymptoms"] },
    { title: "四诊检查", keys: ["fourExamination", "firstImpression", "dailyState", "tongue", "pulse", "physicalExam", "investigations", "complexion", "spirit", "posture", "voiceBreath"] },
    { title: "既往史与家族史", keys: ["history", "familyHistory", "allergies"] },
    { title: "辨证处置", keys: ["teacherDiagnosis", "pathogenesis", "treatmentPrinciple", "formula", "prescription", "medicationDirections", "teacherExplanation", "westernDiagnosis", "followUpPlan", "evidenceSummary", "teacherEvidence", "formulaStructure", "modifications"] },
    { title: "我的判断与复盘", keys: ["initialInference", "initialQuestions", "studentDiagnosis", "studentReasoning", "pendingConfirmation", "diagnosisGap", "takeaway", "studyTasks", "obsidianNotes"] }
  ];

  groups.forEach((group) => {
    const filled = group.keys.filter((key) => item.fields[key]?.trim());
    if (!filled.length) return;
    lines.push("", `## ${group.title}`, "");
    filled.forEach((key) => {
      lines.push(`### ${FIELD_LABELS[key] || "自由笔记"}`, "", item.fields[key].trim(), "");
    });
  });

  if (item.prescriptionImages?.length) {
    lines.push("", "## 方药图片", "");
    item.prescriptionImages.forEach((photo, index) => lines.push(`![方药图片 ${index + 1}](${prescriptionAssetName(item, index)})`, ""));
  }
  if (item.ink?.pages.length) {
    lines.push("", "## 手写记录", "");
    item.ink.pages.forEach((page, index) => lines.push(`![${ZhenjianInk.template(page.template)?.title || "手写"} · 第 ${index + 1} 页](${inkAssetName(item, index)})`, ""));
  }
  return `${lines.join("\n").trim()}\n`;
}

function findPrivacyWarnings(item) {
  const text = [item.caseId, ...Object.values(item.fields), ...item.captures.map((entry) => entry.text)].join("\n");
  const warnings = [];
  if (/(^|\D)1[3-9]\d{9}(?!\d)/.test(text)) warnings.push("疑似手机号");
  if (/(^|\D)\d{17}[\dXx](?!\d)/.test(text)) warnings.push("疑似身份证号");
  if (/(患者)?(手机号码?|联系电话|身份证号码?|家庭住址|详细住址)\s*[:：]/.test(text)) {
    warnings.push("显式身份字段");
  }
  if (/https?:\/\/.*(?:patient|photo|image)/i.test(text)) warnings.push("疑似患者资料链接");
  return [...new Set(warnings)];
}

function generateCaseId() {
  const datePart = todayIso().replaceAll("-", "");
  const sameDayNumbers = state.cases
    .map((item) => item.caseId?.match(new RegExp(`^TCM-${datePart}-(\\d{2,})$`)))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  const nextNumber = sameDayNumbers.length ? Math.max(...sameDayNumbers) + 1 : 1;
  return `TCM-${datePart}-${String(nextNumber).padStart(2, "0")}`;
}

function getActiveCase() {
  return state.cases.find((item) => item.uid === state.activeUid) || null;
}

function makeUid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `case-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function todayIso() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatDate(value, long = false) {
  if (!isIsoDate(value)) return value || "未定日期";
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat("zh-CN", long
    ? { year: "numeric", month: "long", day: "numeric", weekday: "short" }
    : { month: "short", day: "numeric" }
  ).format(date);
}

function compactText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function autoResize(textarea) {
  if (!textarea || textarea.tagName !== "TEXTAREA") return;
  textarea.style.height = "auto";
  const minHeight = Number.parseFloat(getComputedStyle(textarea).minHeight) || 0;
  textarea.style.height = `${Math.max(minHeight, Math.min(textarea.scrollHeight, 420))}px`;
}

function safeFilename(value) {
  return (value || "匿名病例").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);
}

function yamlEscape(value) {
  return String(value || "").replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function downloadText(filename, content, type) {
  downloadBlob(filename, new Blob([content], { type }));
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openSidebar() {
  dom.sidebar.hidden = false;
  dom.sidebar.classList.add("is-open");
  dom.sidebarScrim.classList.add("is-visible");
  dom.sidebarToggle.setAttribute("aria-expanded", "true");
  document.body.classList.add("sidebar-open");
}

function closeSidebar() {
  dom.sidebar.hidden = true;
  dom.sidebar.classList.remove("is-open");
  dom.sidebarScrim.classList.remove("is-visible");
  dom.sidebarToggle.setAttribute("aria-expanded", "false");
  document.body.classList.remove("sidebar-open");
}

function showToast(message, type = "normal") {
  if (!dom.toastRegion) return;
  const toast = document.createElement("div");
  toast.className = `toast${type === "warning" ? " warning" : ""}`;
  toast.textContent = message;
  dom.toastRegion.append(toast);
  setTimeout(() => toast.remove(), 3300);
}

function createFollowup() {
  const active = getActiveCase();
  if (!active || state.storageError || window.zhenjianSync?.canSave() === false) return;
  window.zhenjianInkUi?.finish();
  if (!active.fields.patientId?.trim()) {
    active.fields.patientId = makePatientId();
    markChanged(active);
  }
  createNewCase(followupFields(active));
}

function openComparison() {
  const active = getActiveCase(); if (!active) return;
  window.zhenjianInkUi?.finish();
  dom.compareSearch.value = "";
  dom.compareOnlyChanges.checked = false;
  state.compareUid = previousVisit(active, state.cases)?.uid || "";
  renderComparisonChoices();
  dom.compareModal.showModal();
}
function renderComparisonChoices() {
  const active = getActiveCase(); if (!active) return;
  const selected = dom.compareModal.open ? dom.compareSelect.value : state.compareUid;
  dom.compareSelect.replaceChildren(new Option("选择一条记录进行核查", ""));
  const candidates = chronological(state.cases.filter((item) => item.uid !== active.uid && searchRecord(item, dom.compareSearch.value))).reverse();
  candidates.sort((a, b) => Number(samePatient(active, b)) - Number(samePatient(active, a)));
  for (const item of candidates) {
    dom.compareSelect.add(new Option(`${samePatient(active, item) ? "同一编号 · " : ""}${item.visitDate} · ${patientCaption(item)} · ${item.caseId}`, item.uid));
  }
  dom.compareSelect.value = candidates.some((item) => item.uid === selected) ? selected : "";
  renderComparison();
}
function comparisonRows(a, b) {
  const ordered = ["patientId", "patientName", "patientSex", "patientAge", "occupation", "visitType",
    "chiefComplaint", "presentIllness", "fourExamination", "firstImpression", "dailyState", "tongue", "pulse", "physicalExam", "investigations",
    "history", "familyHistory", "allergies", "teacherDiagnosis", "pathogenesis", "treatmentPrinciple", "formula", "prescription", "medicationDirections", "teacherExplanation"];
  return [...new Set([...ordered, ...FIELD_KEYS])].map((key) => ({ key, label: FIELD_LABELS[key],
    before: a.fields[key] || "", after: b.fields[key] || "", changed: (a.fields[key] || "") !== (b.fields[key] || "") }))
    .filter((row) => row.before.trim() || row.after.trim());
}
function compareElement(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function renderComparison() {
  const active = getActiveCase();
  const reference = state.cases.find((item) => item.uid === dom.compareSelect.value && item.uid !== active?.uid);
  dom.comparisonContent.replaceChildren();
  dom.linkPatientButton.hidden = !reference || samePatient(active, reference);
  dom.linkPatientButton.disabled = Boolean(state.storageError || window.zhenjianSync?.canSave() === false);
  if (!active || !reference) {
    dom.compareIdentity.textContent = "输入编号或姓名，选择一条既往记录。姓名相同仍需人工核查。";
    dom.comparisonContent.append(compareElement("p", "暂无选中的对照病例。", "comparison-empty"));
    return;
  }
  const linked = samePatient(active, reference);
  const namesDiffer = active.fields.patientName?.trim() && reference.fields.patientName?.trim() && active.fields.patientName.trim() !== reference.fields.patientName.trim();
  dom.compareIdentity.textContent = linked ? (namesDiffer ? "患者编号相同，但姓名不同，请核查基本信息。" : "患者编号相同 · 按就诊日期从前到后展示") : "这两条记录尚未关联为同一患者，请先核查身份与就诊信息。";
  const [before, after] = chronological([active, reference]);
  const table = compareElement("table", undefined, "comparison-table");
  const header = document.createElement("thead"), headings = document.createElement("tr");
  headings.append(compareElement("th", "栏目"));
  for (const item of [before, after]) {
    const cell = compareElement("th", `${item.visitDate}${item.uid === active.uid ? " · 当前打开" : ""}\n${item.caseId}\n${patientCaption(item)}`);
    cell.scope = "col"; headings.append(cell);
  }
  header.append(headings); table.append(header);
  const body = document.createElement("tbody");
  const rows = comparisonRows(before, after).filter((row) => !dom.compareOnlyChanges.checked || row.changed);
  for (const row of rows) {
    const tr = compareElement("tr", undefined, row.changed ? "is-different" : "");
    const label = compareElement("th", row.label); label.scope = "row";
    if (row.changed) label.append(compareElement("small", "内容不同"));
    tr.append(label, compareElement("td", row.before || "未记录"), compareElement("td", row.after || "未记录"));
    body.append(tr);
  }
  const captureText = (item) => item.captures.map((x) => `【${CAPTURE_LABELS[x.type]}】${x.text}`).join("\n");
  const captures = [before, after].map(captureText);
  if (captures.some(Boolean) && (!dom.compareOnlyChanges.checked || captures[0] !== captures[1])) {
    const tr = compareElement("tr", undefined, captures[0] !== captures[1] ? "is-different" : "");
    tr.append(compareElement("th", "随手记"), ...captures.map((text) => compareElement("td", text || "未记录"))); body.append(tr);
  }
  if (!body.children.length) {
    const tr = document.createElement("tr"), cell = compareElement("td", dom.compareOnlyChanges.checked ? "没有文字不同的已填栏目；手写页请在下方核查。" : "两次记录都尚未填写文字栏目。");
    cell.colSpan = 3; tr.append(cell); body.append(tr);
  }
  table.append(body);
  const scroll = compareElement("div", undefined, "comparison-scroll"); scroll.append(table); dom.comparisonContent.append(scroll);
  if ([before, after].some((item) => item.prescriptionImages?.length)) {
    const detail = document.createElement("details"); detail.className = "comparison-ink";
    detail.append(compareElement("summary", "核查方药图片"));
    const columns = compareElement("div", undefined, "comparison-ink-columns");
    for (const item of [before, after]) {
      const column = document.createElement("div"); column.append(compareElement("h3", `${item.visitDate} · ${item.caseId}`));
      if (!item.prescriptionImages?.length) column.append(compareElement("p", "无方药图片"));
      for (const [index, photo] of (item.prescriptionImages || []).entries()) {
        const img = document.createElement("img"); img.alt = `方药图片 ${index + 1}`; img.loading = "lazy"; img.src = photo.dataUrl; column.append(img);
      }
      columns.append(column);
    }
    detail.append(columns); dom.comparisonContent.append(detail);
  }
  if ([before, after].some((item) => item.ink?.pages.length)) {
    const detail = document.createElement("details");
    detail.className = "comparison-ink";
    detail.append(compareElement("summary", `核查手写原页 · ${before.ink.pages.length} 页 / ${after.ink.pages.length} 页（不识别笔迹）`));
    const columns = compareElement("div", undefined, "comparison-ink-columns");
    for (const item of [before, after]) {
      const column = document.createElement("div"); column.append(compareElement("h3", `${item.visitDate} · ${item.caseId}`));
      if (!item.ink.pages.length) column.append(compareElement("p", "未记录手写页"));
      for (const [index, page] of item.ink.pages.entries()) {
        const figure = document.createElement("figure"), title = `${ZhenjianInk.template(page.template)?.title || "空白页"} · 第 ${index + 1} 页`;
        const img = document.createElement("img"); img.alt = `${item.caseId} ${title}`; img.loading = "lazy";
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ZhenjianInk.svg(page));
        figure.append(compareElement("figcaption", title), img); column.append(figure);
      }
      columns.append(column);
    }
    detail.append(columns); dom.comparisonContent.append(detail);
  }
}
async function linkComparedPatient() {
  const active = getActiveCase(), reference = state.cases.find((item) => item.uid === dom.compareSelect.value);
  if (!active || !reference || reference.uid === active.uid || state.storageError || window.zhenjianSync?.canSave() === false) return;
  const groupSize = state.cases.filter((item) => samePatient(reference, item)).length;
  if (!window.confirm(`确认 ${active.caseId} 与 ${reference.caseId} 是同一患者？\n将当前病例归入对照记录的患者编号（该编号现有 ${groupSize || 1} 次记录）。仅关联当前病例，原记录内容保留。`)) return;
  if (!reference.fields.patientId?.trim()) reference.fields.patientId = makePatientId();
  active.fields.patientId = reference.fields.patientId.trim();
  reference.fields.patientId = active.fields.patientId;
  markChanged(reference); markChanged(active);
  const saved = await saveNow();
  renderAll();
  renderComparisonChoices();
  showToast(saved ? "已关联为同一患者，记录分别保留" : "关联尚未保存成功，请导出备份", saved ? undefined : "warning");
}

function makePatientId() { return "P-" + makeUid().replaceAll("-", "").slice(-12).toUpperCase(); }

function prescriptionAssetName(item, index) {
  const photo = item.prescriptionImages[index];
  return inkAssetName(item, index).replace("ink-", "rx-").replace(/\.svg$/, photo.dataUrl.startsWith("data:image/png") ? ".png" : ".jpg");
}
