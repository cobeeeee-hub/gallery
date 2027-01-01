"use strict";
(function () {
  let input, gallery, status, busy = false, lastUid, lastPhotos;
  const canEdit = () => !state.storageError && window.zhenjianSync?.canSave() !== false;
  function canAttach(uid) {
    const item = state.cases.find((c) => c.uid === uid);
    if (!item || !canEdit()) throw new Error("该病例已关闭保存或被移除，未插入图片");
    return item;
  }
  async function convert(file) {
    if (file.size > 25 * 1024 * 1024) throw new Error("单张图片超过 25 MB，请先缩小后再插入");
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.decoding = "async";
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error("无法打开这张图片，请在相册中转存为 JPEG 或 PNG 后重试")); img.src = url; });
      let scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
      if (!img.naturalWidth || !img.naturalHeight) throw new Error("图片尺寸无效");
      const canvas = document.createElement("canvas");
      for (let attempt = 0; attempt < 3; attempt++) {
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d"); ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.9 - attempt * 0.08);
        if (dataUrl.length <= 2800000) return ZhenjianInk.normalizeImages([{ id: makeUid(), dataUrl, width: canvas.width, height: canvas.height }])[0];
        scale *= 0.8;
      }
      throw new Error("图片仍过大，请裁去无关边缘后重试");
    } finally { URL.revokeObjectURL(url); }
  }
  async function insert(event) {
    const files = [...(event.target.files || [])]; event.target.value = "";
    const active = getActiveCase(); if (!active || !files.length || busy) return;
    const uid = active.uid;
    if (!canEdit()) { showToast("当前窗口暂停保存，请刷新后再插图", "warning"); return; }
    if ((active.prescriptionImages?.length || 0) + files.length > 6) { showToast("每例最多 6 张方药图片，请分开病例保存", "warning"); return; }
    window.zhenjianInkUi?.finish(); busy = true; input.disabled = true; status.textContent = "正在处理图片…";
    try {
      const photos = [];
      for (const file of files) photos.push(await convert(file));
      const target = canAttach(uid);
      const next = ZhenjianInk.normalizeImages([...(target.prescriptionImages || []), ...photos]);
      target.prescriptionImages = next; markChanged(target);
      const saved = await saveNow();
      render();
      showToast(saved ? `已将 ${photos.length} 张方药图片保存到 ${target.caseId}` : "图片已插入，但本机保存失败，请立即导出 JSON 备份", saved ? undefined : "warning");
    } catch (error) { showToast(error.message || "插入失败，请换一张图片重试", "warning"); }
    finally { busy = false; input.disabled = !canEdit(); status.textContent = ""; }
  }
  async function remove(uid, id) {
    let target;
    try { target = canAttach(uid); } catch { return; }
    if (!window.confirm("移除这张方药图片？其他文字和笔迹会保留。")) return;
    target.prescriptionImages = target.prescriptionImages.filter((p) => p.id !== id);
    markChanged(target); const saved = await saveNow(); render();
    showToast(saved ? "已移除图片" : "移除尚未保存成功，请导出备份", saved ? undefined : "warning");
  }
  function renderLegacy() {
    const active = getActiveCase(); if (!active) return;
    const legacySwitch = document.getElementById("legacyInkSwitch");
    if (legacySwitch) legacySwitch.hidden = !active.ink.pages.some((p) => p.template !== "prescription-v1");
    for (const [id, keys] of [
      ["legacyExamNotes", ["firstImpression", "dailyState", "tongue", "pulse", "physicalExam", "investigations"]],
      ["legacyPrescriptionNotes", ["formula", "modifications", "medicationDirections"]]
    ]) {
      const notes = document.getElementById(id); if (!notes) continue;
      notes.replaceChildren();
      for (const key of keys) {
        if (!active.fields[key]?.trim()) continue;
        const p = document.createElement("p"); p.textContent = `${FIELD_LABELS[key]}：${active.fields[key]}`; notes.append(p);
      }
      notes.hidden = !notes.children.length;
    }
  }

  function render() {
    if (!input) return;
    const active = getActiveCase(); renderLegacy(); input.disabled = busy || !canEdit() || !active;
    if (lastUid === active?.uid && lastPhotos === active?.prescriptionImages) return;
    lastUid = active?.uid; lastPhotos = active?.prescriptionImages;
    gallery.replaceChildren();
    for (const [index, photo] of (active?.prescriptionImages || []).entries()) {
      const figure = document.createElement("figure"), img = document.createElement("img");
      img.src = photo.dataUrl; img.alt = `方药图片 ${index + 1}`; img.loading = "lazy";
      const caption = document.createElement("figcaption"); caption.textContent = `方药图片 ${index + 1}`;
      const open = document.createElement("button"); open.type = "button"; open.className = "button secondary compact"; open.textContent = "放大查看";
      open.addEventListener("click", () => {
        const dialog = document.getElementById("rxImageModal");
        document.getElementById("rxImageLarge").src = photo.dataUrl; dialog.showModal();
      });
      const button = document.createElement("button"); button.type = "button"; button.className = "button secondary compact"; button.textContent = "移除";
      button.addEventListener("click", () => remove(active.uid, photo.id));
      caption.append(open, button); figure.append(img, caption); gallery.append(figure);
    }
  }
  function setup() {
    input = document.getElementById("prescriptionImageInput"); gallery = document.getElementById("prescriptionImages"); status = document.getElementById("rxImageStatus");
    input.addEventListener("change", insert); render();
  }
  window.zhenjianPrescription = { setup, render, renderLegacy, isBusy: () => busy };
})();
