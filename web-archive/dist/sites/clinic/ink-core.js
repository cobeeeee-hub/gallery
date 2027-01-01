"use strict";
(function (root) {
  const WIDTH = 1000, HEIGHT = 1400;
  const COLORS = ["#1c2420", "#1f6652", "#a54337", "#3f6477"];
  // Published paper layouts are immutable: new layouts need a new id so old ink never moves.
  // Keep the bridge definitions in sync; a regression test compares both renderers.
  const TEMPLATES = [
    { id: "history-v1", title: "病史", blocks: [
      [32, 100, 936, 130, "就诊信息", "年龄 · 性别 · 初诊 / 复诊"],
      [32, 246, 936, 200, "主诉", "主要不适 · 持续多久"],
      [32, 462, 936, 440, "现病史", "起病经过 · 变化 · 相关症状 · 已做处理"],
      [32, 918, 936, 210, "既往史 · 用药与过敏", "疾病 / 手术 · 目前用药 · 过敏反应"],
      [32, 1144, 936, 224, "补充与待核实", "患者急切信息 · 尚未问清的问题"]
    ] },
    { id: "exam-v1", title: "四诊", blocks: [
      [32, 100, 936, 220, "望诊 · 闻诊", "面色 / 神态 / 体态 · 声音 / 气息"],
      [32, 336, 936, 380, "问诊要点", "寒热 · 汗 · 饮食口渴 · 二便 · 睡眠 · 疼痛"],
      [32, 732, 460, 288, "舌象", "舌质 · 舌苔 · 津液"],
      [508, 732, 460, 288, "脉象", "部位 · 脉率 · 脉形 / 力度"],
      [32, 1036, 936, 332, "体检 · 检查结果", "部位 / 体征 · 生命体征 · 已有检验检查"]
    ] },
    { id: "plan-v1", title: "辨证处置", blocks: [
      [32, 100, 936, 310, "核心病机 · 辨证", "老师判断 · 关键依据"],
      [32, 426, 936, 186, "治法", "治疗思路 · 需要处理的问题"],
      [32, 628, 936, 360, "方药 · 处置", "方名 / 加减 · 药物与剂量 · 用法"],
      [32, 1004, 936, 170, "复诊 · 疗效追踪", "复诊时间 · 观察指标"],
      [32, 1190, 936, 178, "学习与待确认", "老师原话 · 我的疑问"]
    ] }
  ];
  TEMPLATES.push(...[{"id": "clinic-history-v1", "title": "病史与四诊", "layout": "sheet", "blocks": [[32, 100, 936, 150, "主诉", "主要不适 · 持续时间"], [32, 250, 936, 260, "现病史", "病程与诊疗经过 · 复诊记本次变化"], [32, 510, 936, 480, "四诊资料", "望闻 · 寒热汗 · 饮食二便 · 睡眠 · 舌脉 · 检查"], [32, 990, 936, 200, "既往史", "相关疾病 · 用药 · 过敏"], [32, 1190, 936, 178, "家族史", "相关家族疾病 · 未询问可留空"]]}, {"id": "clinic-plan-v1", "title": "辨证与方药", "layout": "sheet", "blocks": [[32, 100, 936, 300, "中医辨证", "老师的判断 · 关键依据 · 病机"], [32, 400, 936, 180, "治法", "治则治法 · 与服法分开记录"], [32, 580, 936, 528, "方药／治疗", "方名 · 药物与剂量 · 加减理由 · 未辨清处标待核"], [32, 1108, 936, 130, "剂数与用法", "剂数 · 煎法 · 服法 · 疗程"], [32, 1238, 936, 130, "老师解释", "关键原话 · 尚待核查的问题"]]}]);
  TEMPLATES.push({"id": "prescription-v1", "title": "方药／治疗", "blocks": [[32, 100, 936, 1268, "方药原始记录", "方名 · 药物与剂量 · 加减 · 剂数与服法"]]});
  const DEFAULT_TEMPLATE = "clinic-history-v1";
  const template = (id) => TEMPLATES.find((item) => item.id === id) || null;
  const createPage = (id, templateId = DEFAULT_TEMPLATE) => ({ id, ...(templateId ? { template: templateId } : {}), strokes: [] });
  const empty = () => ({ version: 1, pages: [] });
  const copy = (x) => JSON.parse(JSON.stringify(x));
  function normalize(value) {
    if (value == null) return empty();
    if (![1, 2].includes(value.version) || !Array.isArray(value.pages) || value.pages.length > 50) throw new Error("手写页格式不支持，请使用新版诊间");
    const ids = new Set(); let total = 0;
    const pages = value.pages.map((page) => {
      if (!page || typeof page.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(page.id) || ids.has(page.id) || !Array.isArray(page.strokes) || page.strokes.length > 5000) throw new Error("手写页编号或笔画无效");
      if (page.template !== undefined && (value.version !== 2 || !template(page.template))) throw new Error("手写模板格式不支持，请使用新版诊间");
      ids.add(page.id); const strokeIds = new Set();
      const strokes = page.strokes.map((stroke) => {
        if (!stroke || typeof stroke.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(stroke.id) || strokeIds.has(stroke.id) || !COLORS.includes(stroke.color) || !Number.isFinite(stroke.width) || stroke.width < 1 || stroke.width > 12 || !Array.isArray(stroke.points) || stroke.points.length < 1 || stroke.points.length > 10000) throw new Error("手写笔画无效");
        strokeIds.add(stroke.id); total += stroke.points.length;
        if (total > 300000) throw new Error("单个病例手写内容过多，请另建病例继续");
        const points = stroke.points.map((p) => {
          if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || p[0] < 0 || p[0] > WIDTH || p[1] < 0 || p[1] > HEIGHT) throw new Error("手写坐标无效");
          return [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
        });
        return { id: stroke.id, color: stroke.color, width: stroke.width, points };
      });
      return { id: page.id, ...(page.template ? { template: page.template } : {}), strokes };
    });
    return { version: value.version, pages };
  }
  function templateShapes(id) {
    const paper = template(id); if (!paper) return [];
    const shapes = [
      { type: "rect", x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: "#ffffff", stroke: "none" },
      { type: "text", x: 32, y: 61, size: 30, weight: 600, color: "#36594c", text: paper.title },
      { type: "text", x: paper.layout === "sheet" ? 350 : 222, y: 61, size: 19, weight: 400, color: "#7a847e", text: "随时记录 · 不限顺序" }
    ];
    for (const [x, y, w, h, title, hint] of paper.blocks) {
      if (paper.layout === "sheet") {
        shapes.push({ type: "rect", x, y, w: 166, h, fill: "#f6f8f5", stroke: "none" },
          { type: "rect", x, y, w, h, fill: "none", stroke: "#d9e0da" },
          { type: "line", x: x + 166, y, x2: x + 166, y2: y + h, color: "#d9e0da" });
        const words = [...title];
        for (let n = 0; n < words.length; n += 5) shapes.push({ type: "text", x: x + 18, y: y + 40 + n / 5 * 34, size: 25, weight: 600, color: "#36594c", text: words.slice(n, n + 5).join("") });
        shapes.push({ type: "text", x: x + 184, y: y + 30, size: 18, weight: 400, color: "#7a847e", text: hint });
        for (let lineY = y + 72; lineY <= y + h - 16; lineY += 36) shapes.push({ type: "line", x: x + 184, y: lineY, x2: x + w - 18, y2: lineY, color: "#edf0ec" });
        continue;
      }

      shapes.push({ type: "rect", x, y, w, h: 78, fill: "#f6f8f5", stroke: "none" },
        { type: "rect", x, y, w, h, fill: "none", stroke: "#d9e0da" },
        { type: "text", x: x + 18, y: y + 32, size: 25, weight: 600, color: "#36594c", text: title },
        { type: "text", x: x + 18, y: y + 61, size: 19, weight: 400, color: "#7a847e", text: hint });
      for (let lineY = y + 114; lineY <= y + h - 16; lineY += 36) {
        shapes.push({ type: "line", x: x + 18, y: lineY, x2: x + w - 18, y2: lineY, color: "#edf0ec" });
      }
    }
    return shapes;
  }
  function paintTemplate(ctx, id) {
    ctx.save(); ctx.lineWidth = 1; ctx.lineCap = "butt"; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    for (const shape of templateShapes(id)) {
      if (shape.type === "rect") {
        if (shape.fill !== "none") { ctx.fillStyle = shape.fill; ctx.fillRect(shape.x, shape.y, shape.w, shape.h); }
        if (shape.stroke !== "none") { ctx.strokeStyle = shape.stroke; ctx.strokeRect(shape.x, shape.y, shape.w, shape.h); }
      } else if (shape.type === "text") {
        ctx.fillStyle = shape.color; ctx.font = `${shape.weight} ${shape.size}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(shape.text, shape.x, shape.y);
      } else {
        ctx.strokeStyle = shape.color; ctx.beginPath(); ctx.moveTo(shape.x, shape.y); ctx.lineTo(shape.x2, shape.y2); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function templateSvg(id) {
    const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
    return templateShapes(id).map((s) => s.type === "rect"
      ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${s.fill}" stroke="${s.stroke}"/>`
      : s.type === "text" ? `<text x="${s.x}" y="${s.y}" font-family="system-ui, -apple-system, sans-serif" font-size="${s.size}" font-weight="${s.weight}" fill="${s.color}">${escape(s.text)}</text>`
      : `<line x1="${s.x}" y1="${s.y}" x2="${s.x2}" y2="${s.y2}" stroke="${s.color}"/>`).join("\n");
  }
  function path(points) {
    let d = `M ${points[0][0]} ${points[0][1]}`;
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i], next = points[i + 1];
      d += ` Q ${p[0]} ${p[1]} ${(p[0] + next[0]) / 2} ${(p[1] + next[1]) / 2}`;
    }
    if (points.length > 1) d += ` L ${points.at(-1)[0]} ${points.at(-1)[1]}`;
    return d;
  }
  function svg(page) {
    const checked = normalize({ version: page.template === undefined ? 1 : 2, pages: [page] }).pages[0];
    const content = checked.strokes.map((s) => s.points.length === 1
      ? `<circle cx="${s.points[0][0]}" cy="${s.points[0][1]}" r="${s.width / 2}" fill="${s.color}"/>`
      : `<path d="${path(s.points)}" stroke="${s.color}" stroke-width="${s.width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join("\n");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%" fill="white"/>${templateSvg(checked.template)}${content}</svg>`;
  }
  function distance(point, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = dx || dy ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
  }
  function hit(stroke, point, radius = 12) {
    return stroke.points.some((p, i) => distance(point, p, stroke.points[Math.max(0, i - 1)]) <= radius + stroke.width / 2);
  }
  function normalizeImages(value) {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > 6) throw new Error("每例最多保存 6 张方药图片");
    const ids = new Set();
    return value.map((image) => {
      if (!image || typeof image.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(image.id) || ids.has(image.id)) throw new Error("方药图片编号无效");
      ids.add(image.id);
      if (typeof image.dataUrl !== "string" || image.dataUrl.length > 2800000 || !/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.dataUrl) || image.dataUrl.split(",")[1].length % 4 !== 0 ||
          !(image.dataUrl.startsWith("data:image/jpeg;base64,/9j/") || image.dataUrl.startsWith("data:image/png;base64,iVBORw0KGgo"))) throw new Error("方药图片格式无效或过大，请选用 JPEG／PNG");
      if (![image.width, image.height].every((n) => Number.isInteger(n) && n > 0 && n <= 4096)) throw new Error("方药图片尺寸无效");
      return { id: image.id, dataUrl: image.dataUrl, width: image.width, height: image.height };
    });
  }
  function imageBytes(image) {
    const data = normalizeImages([image])[0].dataUrl.split(",")[1];
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const bytes = new Uint8Array(data.length / 4 * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0));
    let value = 0, bits = 0, i = 0;
    for (const ch of data) { if (ch === "=") break; value = (value << 6) | alphabet.indexOf(ch); bits += 6; if (bits >= 8) { bits -= 8; bytes[i++] = value >> bits & 255; } }
    return bytes;
  }
  root.ZhenjianInk = { WIDTH, HEIGHT, COLORS, TEMPLATES, DEFAULT_TEMPLATE, normalizeImages, imageBytes, template, createPage, templateShapes, paintTemplate, templateSvg, empty, copy, normalize, path, svg, hit };
  if (typeof module !== "undefined") module.exports = root.ZhenjianInk;
})(globalThis);
