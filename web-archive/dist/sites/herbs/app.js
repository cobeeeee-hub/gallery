(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const Focus = window.GraphFocus;
  const DEFAULT_GEOMETRY = { width: 1040, height: 1040, centerX: 520, centerY: 520, outerRadius: 430 };
  const PAIRING_GEOMETRY = { width: 1320, height: 1320, centerX: 660, centerY: 660, outerRadius: 560 };
  const state = {
    axisIndex: 0,
    selectedId: "root",
    query: "",
    showAllRelations: false,
    labelMode: "standard",
    pairingHoverId: null,
    view: { x: 0, y: 0, scale: 1 }
  };

  let pairingScene = null;
  let transientNodeId = null;
  let transientElements = new Map();
  let highlightedIds = new Set();
  let viewFrame = null;

  const interaction = {
    pointerId: null,
    pointers: new Map(),
    startClientX: 0,
    startClientY: 0,
    startViewX: 0,
    startViewY: 0,
    pinchStartDistance: 0,
    pinchStartView: null,
    pinchStartPoint: null,
    moved: false,
    suppressClick: false
  };

  const elements = {
    axisNav: document.querySelector("#axisNav"),
    graphKicker: document.querySelector("#graphKicker"),
    graphTitle: document.querySelector("#graphTitle"),
    graph: document.querySelector("#knowledgeGraph"),
    ringLegend: document.querySelector("#ringLegend"),
    resetButton: document.querySelector("#resetButton"),
    zoomInButton: document.querySelector("#zoomInButton"),
    zoomOutButton: document.querySelector("#zoomOutButton"),
    zoomLevel: document.querySelector("#zoomLevel"),
    focusBackButton: document.querySelector("#focusBackButton"),
    pointSearch: document.querySelector("#pointSearch"),
    clearSearch: document.querySelector("#clearSearch"),
    searchResult: document.querySelector("#searchResult"),
    detailCard: document.querySelector("#detailCard"),
    detailType: document.querySelector("#detailType"),
    detailCode: document.querySelector("#detailCode"),
    detailTitle: document.querySelector("#detailTitle"),
    detailSummary: document.querySelector("#detailSummary"),
    detailFacts: document.querySelector("#detailFacts"),
    detailPath: document.querySelector("#detailPath"),
    allRelationsButton: document.querySelector("#allRelationsButton")
  };

  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS(NS, tag);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  }

  function currentAxis() {
    return window.KNOWLEDGE_AXES[state.axisIndex];
  }

  function currentGeometry() {
    return currentAxis()?.id === "pairing" ? PAIRING_GEOMETRY : DEFAULT_GEOMETRY;
  }

  const CENTER = {
    get x() {
      return currentGeometry().centerX;
    },
    get y() {
      return currentGeometry().centerY;
    }
  };

  function outerRadius() {
    return currentGeometry().outerRadius;
  }

  function rawCurrentHierarchy() {
    return window.HIERARCHY_AXES.find((axis) => axis.id === currentAxis().id);
  }

  function currentHierarchy() {
    return rawCurrentHierarchy();
  }

  const SUBJECT_IS_MEDICINE_AXES = new Set(["category", "source", "processing"]);

  function medicineDisplayLabel(label, kind) {
    const value = String(label ?? "").trim();
    if (currentAxis().id === "source" && kind === "subject") {
      return value.split(/\s*\/\s*/)[0] || value;
    }
    return value;
  }

  function hiddenDetailFromSource(source) {
    return {
      label: String(source.label ?? "").trim(),
      relation: source.relation ?? "补充说明",
      effect: source.effect ?? "",
      indication: source.indication ?? "",
      note: source.note ?? "",
      sourcePage: source.sourcePage ?? "",
      recordId: source.recordId ?? ""
    };
  }

  function pairingDataStats() {
    const hierarchy = rawCurrentHierarchy();
    const medicines = (hierarchy?.topics ?? []).flatMap((topic) =>
      (topic.children ?? []).filter((child) => child.kind === "medicine")
    );
    return {
      primaryDrugs: hierarchy?.topics?.length ?? 0,
      confirmed: medicines.length,
      uniquePairs: window.PAIRING_DATA_META?.uniquePairCount ?? medicines.length
    };
  }

  function axisIndexFromHash() {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const axisId = params.get("axis");
    const index = window.KNOWLEDGE_AXES.findIndex((axis) => axis.id === axisId);
    return index >= 0 ? index : 0;
  }

  function updateHash() {
    const axis = currentAxis();
    const nextHash = `#axis=${axis.id}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  }

  function buildTree() {
    const hierarchy = currentHierarchy();
    let sequence = 0;
    const nodes = [];

    function visit(source, parent, depth, topicIndex) {
      const rawLabel = String(source.label ?? "").trim();
      const node = {
        id: depth === 0 ? "root" : `node-${sequence++}`,
        label: medicineDisplayLabel(rawLabel, source.kind),
        rawLabel,
        relation: source.relation ?? "轴心",
        kind: source.kind ?? (depth === 0 ? "root" : "leaf"),
        depth,
        topicIndex,
        parent,
        children: [],
        effect: source.effect ?? "",
        indication: source.indication ?? "",
        note: source.note ?? "",
        sourcePage: source.sourcePage ?? "",
        recordId: source.recordId ?? "",
        hiddenDetails: (source.children ?? [])
          .filter((child) => child.kind === "leaf")
          .map(hiddenDetailFromSource)
      };
      nodes.push(node);
      node.children = (source.children ?? [])
        .filter((child) => currentAxis().id === "pairing" || child.kind !== "leaf")
        .map((child) => visit(
          child,
          node,
          depth + 1,
          depth === 0 ? node.children.length : topicIndex
        ));
      return node;
    }

    const root = visit(
      { label: hierarchy.center, relation: "轴心", kind: "root", children: hierarchy.topics },
      null,
      0,
      -1
    );
    return { root, nodes };
  }

  function leafCount(node) {
    if (!node.children.length) {
      node.leafCount = 1;
      return 1;
    }
    node.leafCount = node.children.reduce((sum, child) => sum + leafCount(child), 0);
    return node.leafCount;
  }

  function layoutTree(root, nodes) {
    leafCount(root);
    const topicGap = Math.max(1.3, root.leafCount * 0.0025);
    const totalUnits = root.leafCount + root.children.length * topicGap;
    let cursor = 0;
    let leafOrder = 0;

    function assignLeaves(node) {
      if (!node.children.length) {
        const unit = cursor + 0.5;
        node.angle = -Math.PI / 2 + (unit / totalUnits) * Math.PI * 2;
        node.leafOrder = leafOrder;
        leafOrder += 1;
        cursor += 1;
        return;
      }
      node.children.forEach(assignLeaves);
      node.angle = node.children.reduce((sum, child) => sum + child.angle, 0) / node.children.length;
    }

    root.children.forEach((topic) => {
      assignLeaves(topic);
      cursor += topicGap;
    });
    root.angle = 0;

    const maxDepth = Math.max(...nodes.map((node) => node.depth));
    nodes.forEach((node) => {
      const terminal = !node.children.length;
      if (node.depth === 0) {
        node.radius = 0;
      } else if (terminal) {
        node.radius = outerRadius();
      } else {
        node.radius = (node.depth / maxDepth) * (outerRadius() - 74);
      }
      node.x = CENTER.x + Math.cos(node.angle) * node.radius;
      node.y = CENTER.y + Math.sin(node.angle) * node.radius;
      node.labelDensityRadius = currentAxis().id !== "pairing" && isDrugLikeNode(node) && node.children.length
        ? outerRadius() + 24
        : node.radius;
    });

    root.children.forEach((topic) => {
      const leaves = descendantLeaves(topic);
      topic.arcStart = Math.min(...leaves.map((leaf) => leaf.angle));
      topic.arcEnd = Math.max(...leaves.map((leaf) => leaf.angle));
    });

    const nodesByDepth = new Map();
    nodes.filter((node) => node.depth > 0).forEach((node) => {
      if (!nodesByDepth.has(node.depth)) nodesByDepth.set(node.depth, []);
      nodesByDepth.get(node.depth).push(node);
    });
    nodesByDepth.forEach((depthNodes, depth) => {
      const terminalDepth = depth === maxDepth;
      markRadialDensity(depthNodes, "labelAtOverview", terminalDepth ? 40 : depth === 1 ? 34 : 26);
      markRadialDensity(depthNodes, "labelAtMedium", terminalDepth ? 24 : depth === 1 ? 24 : 18);
    });
    return maxDepth;
  }

  function markRadialDensity(nodes, property, minimumArcGap) {
    if (!nodes.length) return;
    const sorted = [...nodes].sort((a, b) => a.angle - b.angle);
    let lastArc = Number.NEGATIVE_INFINITY;
    const accepted = [];
    sorted.forEach((node) => {
      const radius = Math.max(1, node.labelDensityRadius ?? node.radius);
      const arcPosition = (node.angle + Math.PI / 2) * radius;
      if (arcPosition - lastArc >= minimumArcGap) {
        node[property] = true;
        accepted.push({ node, arcPosition, radius });
        lastArc = arcPosition;
      } else {
        node[property] = false;
      }
    });
    if (accepted.length > 1) {
      const first = accepted[0];
      const last = accepted[accepted.length - 1];
      const circumference = Math.PI * 2 * ((first.radius + last.radius) / 2);
      if (circumference - last.arcPosition + first.arcPosition < minimumArcGap) {
        last.node[property] = false;
      }
    }
  }

  function renderAxisNav() {
    elements.axisNav.innerHTML = "";
    window.KNOWLEDGE_AXES.forEach((axis, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `axis-button${index === state.axisIndex ? " active" : ""}`;
      button.setAttribute("aria-pressed", String(index === state.axisIndex));
      button.innerHTML = `<span>0${index + 1} / ${axis.short}</span><strong>${axis.name}</strong>`;
      button.addEventListener("click", () => {
        state.axisIndex = index;
        state.selectedId = "root";
        state.query = "";
        state.showAllRelations = false;
        clearPairingHoverFocus(false);
        resetView(false);
        elements.pointSearch.value = "";
        updateHash();
        render();
      });
      elements.axisNav.appendChild(button);
    });
  }

  function renderHeading(nodes) {
    const axis = currentAxis();
    const pairingStats = axis.id === "pairing" ? pairingDataStats() : null;
    elements.graphKicker.textContent = axis.id === "pairing"
      ? "配伍轴 · 主药分组—配伍药—功用—主治"
      : `${axis.short} · 药物末端径向网络`;
    elements.graphTitle.textContent = axis.id === "pairing"
      ? `临床配伍 · ${pairingStats.primaryDrugs} 味主药 / ${pairingStats.confirmed} 条配伍`
      : `${axis.name} · ${nodes.length} 节点环状网络`;
  }

  function polarPoint(angle, radius) {
    return {
      x: CENTER.x + Math.cos(angle) * radius,
      y: CENTER.y + Math.sin(angle) * radius
    };
  }

  function bundledPath(parent, child) {
    const middleRadius = parent.radius + (child.radius - parent.radius) * 0.56;
    const controlA = polarPoint(parent.angle, middleRadius);
    const controlB = polarPoint(child.angle, middleRadius);
    return [
      `M ${parent.x.toFixed(2)} ${parent.y.toFixed(2)}`,
      `C ${controlA.x.toFixed(2)} ${controlA.y.toFixed(2)},`,
      `${controlB.x.toFixed(2)} ${controlB.y.toFixed(2)},`,
      `${child.x.toFixed(2)} ${child.y.toFixed(2)}`
    ].join(" ");
  }

  function ancestorIds(node) {
    const ids = new Set();
    let current = node;
    while (current) {
      ids.add(current.id);
      current = current.parent;
    }
    return ids;
  }

  function ancestorAtDepth(node, depth) {
    let current = node;
    while (current && current.depth > depth) current = current.parent;
    return current?.depth === depth ? current : null;
  }

  function normalizedEntityLabel(value) {
    return String(value ?? "").trim().replace(/\s+/g, "").toLowerCase();
  }

  function isDrugLikeNode(node) {
    if (!node) return false;
    if (currentAxis().id === "pairing") return node.kind === "topic" || node.kind === "medicine";
    return node.kind === "medicine" || (
      SUBJECT_IS_MEDICINE_AXES.has(currentAxis().id) && node.kind === "subject"
    );
  }

  function matchingOccurrences(node, nodes) {
    if (!node || node.id === "root" || !isDrugLikeNode(node)) return [];
    const key = normalizedEntityLabel(node.label);
    return nodes.filter((candidate) =>
      isDrugLikeNode(candidate) && normalizedEntityLabel(candidate.label) === key
    );
  }

  function mergeNodeIds(target, source) {
    source.forEach((id) => target.add(id));
    return target;
  }

  function searchableValues(node) {
    const ownValues = directSearchValues(node);
    const hiddenValues = (node.hiddenDetails ?? []).flatMap((detail) => [
      detail.label,
      detail.relation,
      detail.effect,
      detail.indication,
      detail.note
    ]);
    const contextualValues = node.kind === "medicine"
      ? (node.parent?.hiddenDetails ?? []).flatMap((detail) => [detail.label, detail.relation])
      : [];
    return [...ownValues, ...hiddenValues, ...contextualValues].filter(Boolean);
  }

  function directSearchValues(node) {
    return [node.label, node.rawLabel, node.effect, node.indication, node.note].filter(Boolean);
  }

  function nodeMatchesQuery(node, query) {
    return searchableValues(node).some((value) => String(value).toLowerCase().includes(query));
  }

  function findBestSearchMatch(nodes, query) {
    const exact = nodes.find((node) => [node.label, node.rawLabel]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase() === query));
    if (exact) return exact;
    const directDrug = nodes.find((node) =>
      isDrugLikeNode(node) && !node.children.length &&
      directSearchValues(node).some((value) => String(value).toLowerCase().includes(query))
    );
    if (directDrug) return directDrug;
    const direct = nodes.find((node) =>
      directSearchValues(node).some((value) => String(value).toLowerCase().includes(query))
    );
    if (direct) return direct;
    return nodes.find((node) => isDrugLikeNode(node) && !node.children.length && nodeMatchesQuery(node, query))
      ?? nodes.find((node) => nodeMatchesQuery(node, query));
  }

  function searchSets(nodes) {
    const query = state.query.trim().toLowerCase();
    const matches = query ? nodes.filter((node) => nodeMatchesQuery(node, query)) : [];
    const visible = new Set();
    matches.forEach((node) => ancestorIds(node).forEach((id) => visible.add(id)));
    return { query, matches, visible };
  }

  function renderGraph(tree) {
    const { root, nodes } = tree;
    const maxDepth = tree.maxDepth;
    const nodeById = tree.nodeById;
    const selected = nodeById.get(state.selectedId) ?? root;
    const selectedFocus = ancestorIds(selected);
    if (selected.id !== "root" && selected.children.length) {
      descendantNodes(selected).forEach((node) => selectedFocus.add(node.id));
    }
    const occurrences = matchingOccurrences(selected, nodes);
    if (state.showAllRelations && occurrences.length > 1) {
      occurrences.forEach((occurrence) => {
        mergeNodeIds(selectedFocus, ancestorIds(occurrence));
        descendantNodes(occurrence).forEach((node) => selectedFocus.add(node.id));
      });
    }
    const occurrenceIds = new Set(occurrences.map((node) => node.id));
    const pathFocusActive = selected.id !== "root";
    const { query, matches, visible } = searchSets(nodes);
    const geometry = currentGeometry();

    if (currentAxis().id === "pairing") {
      renderPairingOverview(tree, selected, occurrences, matches, query);
      return;
    }

    stopPairingAnimation();
    pairingScene = null;
    clearTransientFocus();
    elements.graph.innerHTML = "";
    elements.graph.setAttribute("viewBox", `0 0 ${geometry.width} ${geometry.height}`);
    elements.graph.dataset.axis = currentAxis().id;
    elements.graph.dataset.labelMode = state.labelMode;
    elements.graph.dataset.pairingView = "";
    elements.graph.classList.toggle("has-path-focus", selected.id !== "root");

    const viewportLayer = svgElement("g", { class: "graph-viewport" });
    const guideLayer = svgElement("g", { class: "tree-guides" });
    for (let depth = 1; depth < maxDepth; depth += 1) {
      const radius = (depth / maxDepth) * (outerRadius() - 74);
      guideLayer.appendChild(svgElement("circle", {
        cx: CENTER.x,
        cy: CENTER.y,
        r: radius,
        class: "ring-guide-circle"
      }));
    }
    guideLayer.appendChild(svgElement("circle", {
      cx: CENTER.x,
      cy: CENTER.y,
      r: outerRadius(),
      class: "ring-guide-circle outer"
    }));
    const graphContentLayer = svgElement("g", { class: "graph-content" });
    const partitionLayer = svgElement("g", { class: "partition-arcs" });
    const edgeLayer = svgElement("g", { class: "tree-edges" });
    const nodeLayer = svgElement("g", { class: "tree-nodes" });
    const labelLayer = svgElement("g", { class: "tree-labels" });

    root.children.forEach((topic, index) => {
      const arc = makePartitionArc(topic, index, selectedFocus.has(topic.id));
      partitionLayer.append(arc.path, arc.label);
    });

    nodes.filter((node) => node.parent).forEach((node) => {
      const highlighted = selectedFocus.has(node.id) && selectedFocus.has(node.parent.id);
      const searchDimmed = query && !(visible.has(node.id) && visible.has(node.parent.id));
      const pathDimmed = pathFocusActive && !highlighted;
      edgeLayer.appendChild(svgElement("path", {
        d: bundledPath(node.parent, node),
        class: [
          "tree-edge",
          `depth-${node.depth}`,
          `topic-color-${Math.max(0, node.topicIndex) % 4}`,
          `relation-${relationClass(node.relation)}`,
          highlighted ? "highlighted" : "",
          searchDimmed || pathDimmed ? "dimmed" : ""
        ].filter(Boolean).join(" "),
        "data-node-id": node.id
      }));
    });

    nodes.forEach((node) => {
      const isMatch = matches.some((match) => match.id === node.id);
      const isSelected = node.id === selected.id;
      const isPathFocus = selected.id !== "root" && selectedFocus.has(node.id);
      const isSameEntity = state.showAllRelations && occurrenceIds.has(node.id);
      const searchDimmed = query && !visible.has(node.id);
      const pathDimmed = pathFocusActive && !selectedFocus.has(node.id);
      const group = svgElement("g", {
        class: [
          "tree-node",
          `kind-${node.kind}`,
          `depth-${node.depth}`,
          `topic-color-${Math.max(0, node.topicIndex) % 4}`,
          isSelected ? "selected" : "",
          isSameEntity ? "same-entity" : "",
          isMatch ? "search-hit" : "",
          searchDimmed || pathDimmed ? "dimmed" : ""
        ].filter(Boolean).join(" "),
        transform: `translate(${node.x} ${node.y})`,
        tabindex: "0",
        role: "button",
        "aria-label": `${node.relation}：${node.label}`,
        "data-node-id": node.id
      });
      group.appendChild(svgElement("circle", { r: nodeSize(node) }));
      const title = svgElement("title");
      title.textContent = `${node.relation}：${node.label}`;
      group.appendChild(title);
      group.addEventListener("click", () => {
        if (interaction.suppressClick) {
          interaction.suppressClick = false;
          return;
        }
        selectNode(node.id);
      });
      group.addEventListener("keydown", activateWithKeyboard(() => selectNode(node.id)));
      nodeLayer.appendChild(group);

      if (shouldLabel(node, isMatch, isSelected, isPathFocus)) {
        labelLayer.appendChild(
          makeRadialLabel(node, maxDepth, {
            emphasized: isMatch || isSelected,
            isPathFocus,
            isSelected,
            isSameEntity,
            dimmed: searchDimmed || pathDimmed
          })
        );
      }
    });

    const rootLabel = svgElement("text", {
      x: CENTER.x,
      y: CENTER.y + 5,
      class: "tree-root-label"
    });
    rootLabel.textContent = root.label;
    labelLayer.appendChild(rootLabel);

    graphContentLayer.append(partitionLayer, edgeLayer, nodeLayer, labelLayer);
    viewportLayer.append(guideLayer, graphContentLayer);
    elements.graph.appendChild(viewportLayer);
    indexTransientElements();
    applyViewTransform();
    renderLegend(maxDepth);
    updateDetail(selected);
    updateAllRelationsButton(selected, occurrences);
    updateSearchResult(matches);
    if (elements.focusBackButton) elements.focusBackButton.hidden = true;
  }

  function relationClass(relation) {
    return relation.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "").slice(0, 8) || "default";
  }

  function nodeSize(node) {
    if (node.depth === 0) return 58;
    if (node.kind === "topic") return node.children.length ? 7 : 5;
    if (node.kind === "subject") return 5.2;
    if (node.kind === "medicine") return 5.1;
    return 3.4;
  }

  function shouldLabel(node, isMatch, isSelected, isPathFocus) {
    if (node.depth === 0) return false;
    if (isMatch || isSelected || isPathFocus) return true;
    if (state.labelMode === "compact") {
      return Boolean(node.children.length && node.labelAtOverview);
    }
    // Keep every label available in standard/all modes. CSS controls the
    // visible density at each zoom tier, while hover can reveal any node.
    return true;
  }

  function makeRadialLabel(node, maxDepth, options = {}) {
    const {
      emphasized = false,
      isPathFocus = false,
      isSelected = false,
      isSameEntity = false,
      dimmed = false
    } = options;
    const terminal = !node.children.length;
    const outerDrugLabel = currentAxis().id !== "pairing" && isDrugLikeNode(node) && node.children.length;
    const isPairingMedicine = currentAxis().id === "pairing" && node.kind === "medicine";
    const pairingPending = isPairingMedicine && (
      node.relation.includes("疑似") ||
      node.parent?.relation.includes("OCR") ||
      node.parent?.label.includes("待校")
    );
    let labelRadius = node.radius + 10;
    if (outerDrugLabel) {
      labelRadius = outerRadius() + 24;
    } else if (terminal) {
      labelRadius = node.radius + 14;
    } else if (node.depth === 2) {
      labelRadius = node.radius + 11;
    }
    const leaderStart = polarPoint(
      node.angle,
      outerDrugLabel ? outerRadius() + 5 : node.radius + nodeSize(node) + 2
    );
    const leaderEnd = polarPoint(node.angle, labelRadius - 3);
    const point = polarPoint(node.angle, labelRadius);
    const onLeft = Math.cos(node.angle) < 0;
    const degrees = (node.angle * 180) / Math.PI;
    const forced = emphasized || isPathFocus || isSelected || isSameEntity;
    const group = svgElement("g", {
      class: [
        "node-label-group",
        terminal ? "terminal-label-group" : "branch-label-group",
        outerDrugLabel ? "outer-drug-label-group" : "",
        node.labelAtOverview ? "density-overview" : "",
        node.labelAtMedium ? "density-medium" : "",
        forced ? "forced-label" : "",
        dimmed ? "dimmed" : ""
      ].filter(Boolean).join(" "),
      "data-node-id": node.id,
      tabindex: "0",
      role: "button",
      "aria-label": `${node.relation}：${node.label}`
    });
    group.appendChild(svgElement("line", {
      x1: leaderStart.x,
      y1: leaderStart.y,
      x2: leaderEnd.x,
      y2: leaderEnd.y,
      class: "label-leader"
    }));
    const text = svgElement("text", {
      x: point.x,
      y: point.y,
      transform: `rotate(${degrees + (onLeft ? 180 : 0)} ${point.x} ${point.y})`,
      "text-anchor": onLeft ? "end" : "start",
      class: [
        "tree-label",
        `label-depth-${node.depth}`,
        terminal ? "terminal-label" : "branch-label",
        outerDrugLabel ? "outer-drug-label" : "",
        node.depth === maxDepth - 1 ? "penultimate-label" : "",
        isPairingMedicine ? "pairing-medicine-label" : "",
        pairingPending ? "pairing-pending-label" : "",
        terminal && node.labelAtOverview ? "density-overview" : "",
        terminal && node.labelAtMedium ? "density-medium" : "",
        isPathFocus ? "path-focus" : "",
        isSelected ? "selected-label" : "",
        isSameEntity ? "same-entity-label" : "",
        emphasized ? "emphasized" : "",
        dimmed ? "dimmed" : ""
      ].join(" ")
    });
    const displayLabel = node.label;
    const labelLength = outerDrugLabel ? 12 : isPathFocus ? 22 : terminal ? 18 : node.depth === 1 ? 14 : 16;
    text.textContent = truncate(displayLabel, labelLength);
    group.appendChild(text);
    group.addEventListener("click", () => {
      if (interaction.suppressClick) return;
      selectNode(node.id);
    });
    group.addEventListener("keydown", activateWithKeyboard(() => selectNode(node.id)));
    return group;
  }

  function transientFocusIds(node) {
    const ids = ancestorIds(node);
    if (node.children.length) {
      descendantNodes(node).forEach((descendant) => ids.add(descendant.id));
    }
    return ids;
  }

  function applyTransientFocus(node) {
    if (!node || interaction.pointers.size || transientNodeId === node.id) return;
    const ids = transientFocusIds(node);
    highlightedIds.forEach((id) => {
      if (!ids.has(id)) transientElements.get(id)?.forEach((element) => element.classList.remove("transient-highlighted"));
    });
    ids.forEach((id) => {
      if (!highlightedIds.has(id)) transientElements.get(id)?.forEach((element) => element.classList.add("transient-highlighted"));
    });
    highlightedIds = ids;
    transientNodeId = node.id;
    elements.graph.classList.add("has-transient-focus");
  }

  function clearTransientFocus() {
    elements.graph.classList.remove("has-transient-focus");
    highlightedIds.forEach((id) => transientElements.get(id)?.forEach((element) => element.classList.remove("transient-highlighted")));
    highlightedIds = new Set();
    transientNodeId = null;
  }

  function indexTransientElements() {
    transientElements = new Map();
    elements.graph.querySelectorAll(".tree-node, .node-label-group, .tree-edge").forEach((element) => {
      const id = element.dataset.nodeId;
      if (!transientElements.has(id)) transientElements.set(id, []);
      transientElements.get(id).push(element);
    });
  }

  function pairingTopicMatches(topic, query) {
    if (!query) return false;
    return descendantNodes(topic).some((node) =>
      [node.label, node.effect, node.indication, node.note]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }

  function pairingEdgePath(target, bend = 0) {
    const controlRadius = target.radius * 0.48;
    const control = polarPoint(target.angle + bend, controlRadius);
    return [
      `M ${CENTER.x} ${CENTER.y}`,
      `Q ${control.x.toFixed(2)} ${control.y.toFixed(2)},`,
      `${target.x.toFixed(2)} ${target.y.toFixed(2)}`
    ].join(" ");
  }

  function makePairingOuterLabel(node, label, options = {}) {
    const { selected = false, overview = false } = options;
    const group = svgElement("g", {
      class: [
        "pairing-outer-label",
        overview ? "pairing-overview-label" : "pairing-focus-label",
        selected ? "selected" : ""
      ].filter(Boolean).join(" "),
      "data-node-id": node.id,
      tabindex: "0",
      role: "button",
      "aria-label": label
    });
    const line = svgElement("line", { y1: 0, y2: 0, class: "label-leader" });
    const text = svgElement("text", { x: 0, y: 0, class: "tree-label" });
    text.textContent = label;
    group.append(line, text);
    group.labelParts = { line, text, overview };
    positionPairingLabel(group, node);
    group.addEventListener("click", () => selectNode(node.id));
    group.addEventListener("keydown", activateWithKeyboard(() => selectNode(node.id)));
    return group;
  }

  function positionPairingLabel(group, node) {
    const { line, text, overview } = group.labelParts;
    const left = Math.cos(node.angle) < 0;
    const offset = overview ? 18 : 24;
    const point = polarPoint(node.angle, node.radius + offset);
    group.setAttribute("transform", `translate(${point.x} ${point.y}) rotate(${node.angle * 180 / Math.PI + (left ? 180 : 0)})`);
    text.setAttribute("text-anchor", left ? "end" : "start");
    line.setAttribute("x1", (left ? 1 : -1) * (offset - (overview ? 8 : 9)));
    line.setAttribute("x2", left ? 4 : -4);
  }

  function appendPairingCenter(layer, title, subtitle, onActivate, kickerText = "主药") {
    const group = svgElement("g", {
      class: "pairing-center-node",
      transform: `translate(${CENTER.x} ${CENTER.y})`,
      tabindex: "0",
      role: "button",
      "aria-label": `${title}，${subtitle}`
    });
    group.appendChild(svgElement("circle", { r: 78 }));
    const text = svgElement("text", { class: "pairing-center-label" });
    const kicker = svgElement("tspan", { x: 0, y: -20, class: "pairing-center-kicker" });
    kicker.textContent = kickerText;
    const main = svgElement("tspan", { x: 0, y: 8, class: "pairing-center-title" });
    main.textContent = title;
    const meta = svgElement("tspan", { x: 0, y: 34, class: "pairing-center-meta" });
    meta.textContent = subtitle;
    text.append(kicker, main, meta);
    group.appendChild(text);
    group.addEventListener("click", onActivate);
    group.addEventListener("keydown", activateWithKeyboard(onActivate));
    layer.appendChild(group);
    return { group, kicker, meta };
  }

  function clampNumber(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function pairingPartners(topic) {
    return topic.children.filter((node) => node.kind === "medicine");
  }

  function placePairingTopic(topic, slotStart, slotEnd, primaryRadius, partnerRadius, arcPadding) {
    const partners = pairingPartners(topic);
    const slotSpan = Math.max(0.001, slotEnd - slotStart);
    const padding = Math.min(arcPadding, slotSpan * 0.15);
    const arcStart = slotStart + padding;
    const arcEnd = slotEnd - padding;
    const arcSpan = Math.max(0.001, arcEnd - arcStart);

    topic.pairingSlotStart = slotStart;
    topic.pairingSlotEnd = slotEnd;
    topic.pairingArcStart = arcStart;
    topic.pairingArcEnd = arcEnd;
    topic.angle = (arcStart + arcEnd) / 2;
    topic.radius = primaryRadius;
    topic.x = CENTER.x + Math.cos(topic.angle) * primaryRadius;
    topic.y = CENTER.y + Math.sin(topic.angle) * primaryRadius;

    partners.forEach((partner, partnerIndex) => {
      partner.angle = arcStart + ((partnerIndex + 0.5) / partners.length) * arcSpan;
      partner.radius = partnerRadius;
      partner.x = CENTER.x + Math.cos(partner.angle) * partnerRadius;
      partner.y = CENTER.y + Math.sin(partner.angle) * partnerRadius;
    });
  }

  function layoutPairingSectors(topics, focusTopic = null) {
    const primaryRadius = outerRadius() - 218;
    const partnerRadius = outerRadius() - 12;
    const groupGap = 0.012;
    const partnerCounts = topics.map((topic) =>
      pairingPartners(topic).length
    );
    const totalPartners = partnerCounts.reduce((sum, count) => sum + count, 0);
    const availableAngle = Math.PI * 2 - groupGap * topics.length;
    const partnerUnit = totalPartners > 0 ? availableAngle / totalPartners : 0;
    let cursor = -Math.PI / 2;

    topics.forEach((topic, index) => {
      const slotSpan = groupGap + partnerCounts[index] * partnerUnit;
      topic.pairingBaseSlotStart = cursor;
      topic.pairingBaseSlotEnd = cursor + slotSpan;
      topic.pairingBaseArcStart = cursor + groupGap / 2;
      topic.pairingBaseArcEnd = cursor + slotSpan - groupGap / 2;
      topic.pairingBaseCenter = (topic.pairingBaseArcStart + topic.pairingBaseArcEnd) / 2;
      cursor += slotSpan;
    });

    if (!focusTopic || !topics.includes(focusTopic)) {
      topics.forEach((topic) => {
        placePairingTopic(
          topic,
          topic.pairingBaseSlotStart,
          topic.pairingBaseSlotEnd,
          primaryRadius,
          partnerRadius,
          groupGap / 2
        );
      });
      return { primaryRadius, partnerRadius, focusActive: false };
    }

    const focusIndex = topics.indexOf(focusTopic);
    const focusPartnerCount = partnerCounts[focusIndex];
    const focusArcSpan = clampNumber(0.38 + focusPartnerCount * 0.055, 0.62, 0.86);
    const focusGap = 0.035;
    const focusSlotSpan = focusArcSpan + focusGap;
    const baseFocusSlotSpan = focusTopic.pairingBaseSlotEnd - focusTopic.pairingBaseSlotStart;
    const compressedScale = (Math.PI * 2 - focusSlotSpan) / (Math.PI * 2 - baseFocusSlotSpan);
    // Anchor to the visible node, not its old overview angle: switching focus
    // must not move the chosen medicine out from under the pointer.
    const focusCenter = pairingScene?.focusId === focusTopic.id
      ? pairingScene.focusAngle
      : focusTopic.angle;
    const focusSlotStart = (focusCenter ?? focusTopic.pairingBaseCenter) - focusSlotSpan / 2;

    placePairingTopic(
      focusTopic,
      focusSlotStart,
      focusSlotStart + focusSlotSpan,
      primaryRadius,
      partnerRadius,
      focusGap / 2
    );

    let displayCursor = focusSlotStart + focusSlotSpan;
    for (let offset = 1; offset < topics.length; offset += 1) {
      const topic = topics[(focusIndex + offset) % topics.length];
      const baseSpan = topic.pairingBaseSlotEnd - topic.pairingBaseSlotStart;
      const displaySpan = baseSpan * compressedScale;
      placePairingTopic(
        topic,
        displayCursor,
        displayCursor + displaySpan,
        primaryRadius,
        partnerRadius,
        (groupGap * compressedScale) / 2
      );
      displayCursor += displaySpan;
    }

    return { primaryRadius, partnerRadius, focusActive: true };
  }

  function resolvePairingFocus(topics, selected) {
    const lockedPrimary = selected.id !== "root" && !state.showAllRelations
      ? ancestorAtDepth(selected, 1)
      : null;
    if (lockedPrimary) return { primary: lockedPrimary, locked: true };

    const hoveredPrimary = !state.query.trim() && !state.showAllRelations
      ? topics.find((topic) => topic.id === state.pairingHoverId) ?? null
      : null;
    return { primary: hoveredPrimary, locked: false };
  }

  function appendPairingFan(primary, selected, edgeLayer, nodeLayer, labelLayer) {
    const partners = primary.children.filter((node) => node.kind === "medicine");
    const selectedPartner = selected.kind === "medicine" ? selected : null;
    const fanPadding = 0.003;
    const range = svgElement("path", {
      d: arcPath(
        primary.pairingArcStart + fanPadding,
        primary.pairingArcEnd - fanPadding,
        outerRadius() - 9
      ),
      class: "pairing-fan-range"
    });
    edgeLayer.appendChild(range);
    const items = [];

    partners.forEach((partner) => {
      const isSelected = partner.id === selectedPartner?.id;

      const edge = svgElement("path", {
        d: bundledPath(primary, partner),
        class: [
          "tree-edge",
          "pairing-fan-edge",
          isSelected ? "selected-path" : "highlighted"
        ].filter(Boolean).join(" "),
        "data-node-id": partner.id
      });
      edgeLayer.appendChild(edge);

      const group = svgElement("g", {
        class: [
          "tree-node",
          "kind-medicine",
          "pairing-fan-node",
          isSelected ? "selected" : ""
        ].filter(Boolean).join(" "),
        transform: `translate(${partner.x} ${partner.y})`,
        tabindex: "0",
        role: "button",
        "aria-label": `${primary.label}配伍${partner.label}：${partner.effect || "查看详情"}`,
        "data-node-id": partner.id
      });
      group.appendChild(svgElement("circle", { r: 18, class: "node-hit-area" }));
      group.appendChild(svgElement("circle", { r: 7.5, class: "node-marker" }));
      const title = svgElement("title");
      title.textContent = `${primary.label}＋${partner.label}${partner.effect ? `：${partner.effect}` : ""}`;
      group.appendChild(title);
      group.addEventListener("click", () => selectNode(partner.id));
      group.addEventListener("keydown", activateWithKeyboard(() => selectNode(partner.id)));
      nodeLayer.appendChild(group);

      const label = makePairingOuterLabel(partner, partner.label, { selected: isSelected });
      label.classList.add("pairing-fan-label");
      labelLayer.appendChild(label);
      items.push({ node: partner, group, edge, label });
    });
    return { primary, range, items };
  }

  function stopPairingAnimation() {
    if (pairingScene?.frame !== null && pairingScene?.frame !== undefined) {
      window.cancelAnimationFrame(pairingScene.frame);
      pairingScene.frame = null;
    }
  }

  function pairingPose(node) {
    return {
      angle: node.angle,
      radius: node.radius,
      span: (node.pairingSlotEnd - node.pairingSlotStart) || 0,
      padding: (node.pairingArcStart - node.pairingSlotStart) || 0
    };
  }

  function applyPairingPose(node, pose) {
    node.angle = pose.angle;
    node.radius = pose.radius;
    node.x = CENTER.x + Math.cos(pose.angle) * pose.radius;
    node.y = CENTER.y + Math.sin(pose.angle) * pose.radius;
    node.pairingSlotStart = pose.angle - pose.span / 2;
    node.pairingSlotEnd = pose.angle + pose.span / 2;
    node.pairingArcStart = node.pairingSlotStart + pose.padding;
    node.pairingArcEnd = node.pairingSlotEnd - pose.padding;
  }

  function paintPairingScene(scene) {
    scene.topics.forEach(({ node, group, edge, label, bend }) => {
      group.setAttribute("transform", `translate(${node.x} ${node.y})`);
      edge.setAttribute("d", pairingEdgePath(node, bend));
      positionPairingLabel(label, node);
    });
    if (scene.fan) {
      const { primary, range, items } = scene.fan;
      range.setAttribute("d", arcPath(primary.pairingArcStart + 0.003, primary.pairingArcEnd - 0.003, outerRadius() - 9));
      items.forEach(({ node, group, edge, label }) => {
        group.setAttribute("transform", `translate(${node.x} ${node.y})`);
        edge.setAttribute("d", bundledPath(primary, node));
        positionPairingLabel(label, node);
      });
    }
  }

  function animatePairingScene(scene, previous) {
    stopPairingAnimation();
    const moving = [...scene.topics, ...(scene.fan?.items ?? [])].map(({ node }) => {
      const target = pairingPose(node);
      const start = previous.get(node.id) ?? {
        ...target, angle: previous.get(scene.focusId)?.angle ?? target.angle,
        radius: outerRadius() - 206
      };
      target.angle = Focus.nearestAngle(target.angle, start.angle);
      return { node, start, target };
    });
    if (!previous.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paintPairingScene(scene);
      return;
    }
    const started = window.performance.now();
    const draw = (now) => {
      if (pairingScene !== scene) return;
      const progress = Math.min(1, (now - started) / 170);
      const ease = 1 - (1 - progress) ** 3;
      moving.forEach(({ node, start, target }) => {
        const pose = {};
        for (const key of ["angle", "radius", "span", "padding"]) pose[key] = start[key] + (target[key] - start[key]) * ease;
        applyPairingPose(node, pose);
      });
      paintPairingScene(scene);
      scene.frame = progress < 1 ? window.requestAnimationFrame(draw) : null;
    };
    draw(started);
  }

  function renderPairingOverview(tree, selected, occurrences, matches, query) {
    const { root } = tree;
    const geometry = currentGeometry();
    const topics = root.children;
    const focus = resolvePairingFocus(topics, selected);
    const focusPrimary = focus.primary;
    const focusLocked = focus.locked;
    const reuse = pairingScene?.tree === tree;
    stopPairingAnimation();
    const previous = new Map();
    if (reuse) {
      [...pairingScene.topics, ...(pairingScene.fan?.items ?? [])].forEach(({ node }) => previous.set(node.id, pairingPose(node)));
    }
    const { primaryRadius: radius, partnerRadius } = layoutPairingSectors(topics, focusPrimary);
    const branchExpanded = Boolean(focusPrimary);
    const relatedTopicIds = new Set(
      occurrences.map((node) => ancestorAtDepth(node, 1)?.id).filter(Boolean)
    );
    const relationFocus = state.showAllRelations && relatedTopicIds.size > 0;

    elements.graph.setAttribute("viewBox", `0 0 ${geometry.width} ${geometry.height}`);
    elements.graph.dataset.axis = "pairing";
    elements.graph.dataset.labelMode = state.labelMode;
    elements.graph.dataset.pairingView = focusLocked ? "locked" : branchExpanded ? "hover" : "overview";
    elements.graph.classList.toggle("has-path-focus", relationFocus || branchExpanded);

    if (!reuse) {
      clearTransientFocus();
      elements.graph.innerHTML = "";
      const viewport = svgElement("g", { class: "graph-viewport" });
      const guide = svgElement("g", { class: "tree-guides" });
      guide.appendChild(svgElement("circle", { cx: CENTER.x, cy: CENTER.y, r: radius, class: "ring-guide-circle outer pairing-overview-ring" }));
      const fanGuide = svgElement("circle", { cx: CENTER.x, cy: CENTER.y, r: partnerRadius, class: "ring-guide-circle outer pairing-fan-ring" });
      guide.appendChild(fanGuide);
      const content = svgElement("g", { class: "graph-content" });
      const edges = svgElement("g", { class: "tree-edges" });
      const nodes = svgElement("g", { class: "tree-nodes" });
      const labels = svgElement("g", { class: "tree-labels" });
      content.append(edges, nodes, labels);
      viewport.append(guide, content);
      elements.graph.appendChild(viewport);
      pairingScene = { tree, topics: [], edges, nodes, labels, fanGuide, fan: null, frame: null, focusId: null, focusAngle: null };
      topics.forEach((topic, index) => {
        const edge = svgElement("path", { class: "tree-edge pairing-overview-edge", "data-node-id": topic.id });
        const group = svgElement("g", {
          class: `tree-node kind-topic topic-color-${index % 4}`,
          tabindex: "0", role: "button", "data-node-id": topic.id,
          "aria-label": `主药：${topic.label}，${topic.children.length} 味配伍药`
        });
        group.append(svgElement("circle", { r: 12, class: "node-hit-area" }), svgElement("circle", { r: 6.4, class: "node-marker" }));
        const title = svgElement("title");
        title.textContent = `${topic.label}配伍：${topic.children.map((child) => child.label).join("、")}`;
        group.appendChild(title);
        group.addEventListener("click", () => selectNode(topic.id));
        group.addEventListener("keydown", activateWithKeyboard(() => selectNode(topic.id)));
        const label = makePairingOuterLabel(topic, `${topic.label} · ${topic.children.length}味配伍 ›`, { overview: true });
        edges.appendChild(edge);
        nodes.appendChild(group);
        labels.appendChild(label);
        pairingScene.topics.push({ node: topic, edge, group, label, bend: ((index % 5) - 2) * 0.0025 });
      });
      pairingScene.center = appendPairingCenter(nodes, "临床配伍", "", () => selectNode("root"));
    }
    const scene = pairingScene;
    scene.topics.forEach(({ node: topic, edge, group, label }) => {
      const searchHit = pairingTopicMatches(topic, query);
      const relationHit = relationFocus && relatedTopicIds.has(topic.id);
      const branchHit = branchExpanded && topic.id === focusPrimary.id;
      const dimmed = (query && !searchHit) ||
        (relationFocus && !relationHit) ||
        (branchExpanded && !branchHit);
      edge.classList.toggle("highlighted", Boolean(relationHit || searchHit || branchHit));
      edge.classList.toggle("dimmed", Boolean(dimmed));
      group.classList.toggle("same-entity", Boolean(relationHit));
      group.classList.toggle("selected", Boolean(branchHit));
      group.classList.toggle("pairing-expanded-primary", Boolean(branchHit));
      group.classList.toggle("search-hit", Boolean(searchHit));
      group.classList.toggle("dimmed", Boolean(dimmed));
      label.classList.toggle("selected", Boolean(relationHit || searchHit || branchHit));
      label.classList.toggle("dimmed", Boolean(dimmed));
    });

    if (scene.fan?.primary.id !== focusPrimary?.id) {
      if (scene.fan) {
        scene.fan.range.remove();
        scene.fan.items.forEach(({ edge, group, label }) => { edge.remove(); group.remove(); label.remove(); });
      }
      scene.fan = focusPrimary ? appendPairingFan(focusPrimary, selected, scene.edges, scene.nodes, scene.labels) : null;
    }
    scene.fan?.items.forEach(({ node, edge, group, label }) => {
      const isSelected = node.id === selected.id;
      edge.classList.toggle("selected-path", isSelected);
      group.classList.toggle("selected", isSelected);
      label.classList.toggle("selected", isSelected);
    });
    scene.focusId = focusPrimary?.id ?? null;
    scene.focusAngle = focusPrimary?.angle ?? null;
    scene.fanGuide.style.display = branchExpanded ? "" : "none";
    scene.center.kicker.textContent = focusPrimary ? (focusLocked ? "锁定聚焦" : "指针聚焦") : "配伍总览";
    scene.center.meta.textContent = focusPrimary ? `${focusPrimary.label} · 扇形聚焦` : `${topics.length} 味主药`;
    scene.center.group.setAttribute("aria-label", `临床配伍，${scene.center.meta.textContent}`);
    animatePairingScene(scene, previous);
    applyViewTransform();
    elements.graphKicker.textContent = branchExpanded
      ? `配伍轴 · ${focusLocked ? "扇形锁定" : "橡皮式聚焦"}`
      : relationFocus
        ? `配伍轴 · “${selected.label}”的全部主药方向`
        : "配伍轴 · 主药总览";
    elements.graphTitle.textContent = branchExpanded
      ? `${focusPrimary.label} · ${focusPrimary.children.length} 味配伍药`
      : relationFocus
        ? `${selected.label} · ${relatedTopicIds.size} 条主药路径`
        : `临床配伍 · ${topics.length} 味主药 / ${pairingDataStats().confirmed} 条配伍`;
    elements.ringLegend.innerHTML = branchExpanded
      ? [
          `<span class="legend-item"><i></i>第二层主药 · ${focusPrimary.label}</span>`,
          '<span class="legend-item"><i></i>最外层扇形 · 直接配伍药</span>'
        ].join("")
      : [
          '<span class="legend-item"><i></i>中心 · 临床配伍</span>',
          '<span class="legend-item"><i></i>第二层圆环 · 82 味主药</span>'
        ].join("");
    const detailKey = `${selected.id}:${state.showAllRelations}`;
    if (scene.detailKey !== detailKey) {
      updateDetail(selected);
      updateAllRelationsButton(selected, occurrences);
      scene.detailKey = detailKey;
    }
    updateSearchResult(matches);
    if (elements.focusBackButton) {
      elements.focusBackButton.hidden = !focusLocked;
      elements.focusBackButton.textContent = "← 退出聚焦";
    }
  }

  function arcPath(startAngle, endAngle, radius) {
    const start = polarPoint(startAngle, radius);
    const end = polarPoint(endAngle, radius);
    const span = Math.max(0, endAngle - startAngle);
    const largeArc = span > Math.PI ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  function makePartitionArc(topic, index, isPathFocus = false) {
    const rawSpan = topic.arcEnd - topic.arcStart;
    const padding = Math.min(0.012, Math.max(0, rawSpan * 0.08));
    const start = rawSpan < 0.004 ? topic.arcStart - 0.014 : topic.arcStart + padding;
    const end = rawSpan < 0.004 ? topic.arcEnd + 0.014 : topic.arcEnd - padding;
    const radius = outerRadius() + 8;
    const path = svgElement("path", {
      d: arcPath(start, end, radius),
      class: `partition-arc partition-${index % 4}${isPathFocus ? " path-focus" : ""}`,
      "data-node-id": topic.id,
      tabindex: "0",
      role: "button",
      "aria-label": `范围：${topic.label}`
    });
    const middle = (start + end) / 2;
    const point = polarPoint(middle, radius + 34);
    const degrees = (middle * 180) / Math.PI;
    const onLeft = Math.cos(middle) < 0;
    const label = svgElement("text", {
      x: point.x,
      y: point.y,
      transform: `rotate(${degrees + (onLeft ? 180 : 0)} ${point.x} ${point.y})`,
      "text-anchor": onLeft ? "end" : "start",
      class: `partition-label${isPathFocus ? " path-focus" : ""}`,
      "data-node-id": topic.id,
      tabindex: "0",
      role: "button",
      "aria-label": `主药：${topic.label}`
    });
    label.textContent = truncate(topic.label, 12);
    const arcLength = Math.max(0, end - start) * radius;
    if (!topic.children.length || arcLength < 72) label.classList.add("compact");
    path.addEventListener("click", () => selectNode(topic.id));
    path.addEventListener("keydown", activateWithKeyboard(() => selectNode(topic.id)));
    label.addEventListener("click", () => selectNode(topic.id));
    label.addEventListener("keydown", activateWithKeyboard(() => selectNode(topic.id)));
    return { path, label };
  }

  function truncate(value, length) {
    return value.length > length ? `${value.slice(0, length)}…` : value;
  }

  function activateWithKeyboard(callback) {
    return (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        callback();
      }
    };
  }

  function selectNode(id) {
    if (interaction.suppressClick) return;
    hoverIntent.cancel();
    clearTransientFocus();
    if (currentAxis().id === "pairing") clearPairingHoverFocus(false);
    if (state.selectedId !== id || id === "root") {
      state.showAllRelations = false;
    }
    if (currentAxis().id === "pairing" && id === "root") {
      resetView(false);
    }
    state.selectedId = id;
    renderGraph(activeTree);
    pulseDetailCard();
  }

  function updateAllRelationsButton(node, occurrences) {
    if (!elements.allRelationsButton) return;
    const canExpand = node.id !== "root" && occurrences.length > 1;
    elements.allRelationsButton.hidden = !canExpand;
    elements.allRelationsButton.setAttribute("aria-pressed", String(state.showAllRelations));
    elements.allRelationsButton.textContent = state.showAllRelations
      ? "只看当前路径"
      : `查看该药全部关系 · ${occurrences.length}`;
    if (canExpand && state.showAllRelations) {
      const paths = occurrences.map((occurrence) => nodePath(occurrence).join(" → "));
      elements.detailPath.textContent = summarizeLabels(paths, 4);
    }
  }

  function pulseDetailCard() {
    if (!elements.detailCard) return;
    elements.detailCard.classList.remove("is-updated");
    window.requestAnimationFrame(() => {
      elements.detailCard.classList.add("is-updated");
      window.setTimeout(() => elements.detailCard.classList.remove("is-updated"), 520);
    });
  }

  function renderLegend(maxDepth) {
    const labels = currentAxis().id === "pairing"
      ? ["主药", "配伍药（点击查看功用与主治）"]
      : maxDepth === 2
        ? ["一级主题", "末端药物"]
        : ["一级主题", "二级关系", "末端药物"];
    elements.ringLegend.innerHTML = Array.from({ length: maxDepth }, (_, index) =>
      `<span class="legend-item"><i></i>第 ${index + 1} 层 · ${labels[index] ?? "末端"}</span>`
    ).join("");
  }

  function nodePath(node) {
    const path = [];
    let current = node;
    while (current) {
      path.unshift(current.label);
      current = current.parent;
    }
    return path;
  }

  function descendantLeaves(node) {
    if (!node.children.length) return [node];
    return node.children.flatMap(descendantLeaves);
  }

  function descendantNodes(node) {
    return [node, ...node.children.flatMap(descendantNodes)];
  }

  function uniqueLabels(nodes) {
    return [...new Set(nodes.filter(Boolean).map((item) => item.label))];
  }

  function summarizeLabels(labels, limit = 6) {
    if (!labels.length) return "";
    const visible = labels.slice(0, limit).join("、");
    return labels.length > limit ? `${visible}等 ${labels.length} 项` : visible;
  }

  function updatePairingDetail(node, path) {
    const related = descendantNodes(node);
    const primary = ancestorAtDepth(node, 1) ?? (node.depth === 1 ? node : null);
    const pathPartner = [node, node.parent].find((item) => item?.kind === "medicine");
    const partners = pathPartner
      ? [pathPartner]
      : related.filter((item) => item.kind === "medicine");
    const partnerLabels = uniqueLabels(partners);
    const effectLabels = [...new Set(partners.map((item) => item.effect).filter(Boolean))];
    const indicationLabels = [...new Set(partners.map((item) => item.indication).filter(Boolean))];
    const role = node.depth === 0
      ? "中心观察轴"
      : node.kind === "topic"
        ? "一级主药"
        : "二级配伍药";
    const partnerValue = node.depth === 0
      ? `共 ${partnerLabels.length} 个配伍药节点，选择一级主药查看分组`
      : summarizeLabels(partnerLabels) || "选择一级主药查看";
    const effectValue = node.depth === 0
      ? "选择一级主药或配伍药查看"
      : summarizeLabels(effectLabels, 4) || "原书未注明";
    const indicationValue = node.depth === 0
      ? "点击配伍药后显示具体临床应用"
      : summarizeLabels(indicationLabels, 4) || "原书未注明";

    elements.detailType.textContent = role;
    elements.detailCode.textContent = node.depth === 0 ? "ROOT" : `LEVEL 0${node.depth}`;
    elements.detailTitle.textContent = pathPartner && primary
      ? `${primary.label}＋${pathPartner.label}`
      : node.label;

    if (node.depth === 0) {
      elements.detailSummary.textContent =
        "配伍轴按一级主药分成 82 个扇区；同一扇区内的药物都与该主药形成配伍。";
    } else if (pathPartner && primary) {
      elements.detailSummary.textContent =
        `${primary.label} 与 ${pathPartner.label} 构成相关配伍，主要体现“${pathPartner.effect || "配伍增效"}”。`;
    } else if (node.kind === "topic") {
      elements.detailSummary.textContent =
        `${node.label} 作为一级主药，共连接 ${partnerLabels.length} 味配伍药；图中已将这些药物集中在同一扇区。`;
    } else {
      elements.detailSummary.textContent = `${node.label} 是当前主药分组中的配伍药。`;
    }

    const pairingPreview = node.depth === 0 ? "" : partners.slice(0, 8).map((partner) =>
      `<div class="detail-branch"><b>${partner.relation}</b>${primary?.label ?? "主药"}＋${partner.label}${partner.effect ? ` · ${partner.effect}` : ""}</div>`
    ).join("");
    elements.detailFacts.innerHTML = `
      <div><dt>图中角色</dt><dd>${role}</dd></div>
      <div><dt>主药</dt><dd>${primary?.label ?? "选择一级主药查看"}</dd></div>
      <div><dt>配伍药</dt><dd>${partnerValue}</dd></div>
      <div><dt>配伍功用</dt><dd>${effectValue}</dd></div>
      <div><dt>主治应用</dt><dd>${indicationValue}</dd></div>
      ${pathPartner?.sourcePage ? `<div><dt>原书页码</dt><dd>${pathPartner.sourcePage}</dd></div>` : ""}
      ${pathPartner?.note ? `<div><dt>校勘备注</dt><dd>${pathPartner.note}</dd></div>` : ""}
      ${pairingPreview ? `<div class="detail-branches">${pairingPreview}</div>` : ""}
    `;
    elements.detailPath.textContent = pathPartner
      ? [...path, pathPartner.effect, pathPartner.indication].filter(Boolean).join(" → ")
      : path.join(" → ");
  }

  function updateDetail(node) {
    const leaves = descendantLeaves(node);
    const path = nodePath(node);
    if (currentAxis().id === "pairing") {
      updatePairingDetail(node, path);
      return;
    }
    const isTerminalMedicine = node.depth > 0 && !node.children.length && isDrugLikeNode(node);
    const role = node.depth === 0
      ? "中心观察轴"
      : isTerminalMedicine
        ? "末端药物"
        : node.depth === 1
          ? "一级主题"
          : "二级关系";
    const primaryTopic = path[1] ?? node.label;
    const childPreview = node.children.slice(0, 8).map((child) =>
      `<div class="detail-branch"><b>${child.relation}</b>${child.label}</div>`
    ).join("");
    const contextualDetails = [
      ...(node.hiddenDetails ?? []),
      ...(node.kind === "medicine" ? (node.parent?.hiddenDetails ?? []) : [])
    ];
    const detailPreview = contextualDetails.map((detail) =>
      `<div class="detail-branch"><b>${detail.relation}</b>${detail.label}</div>`
    ).join("");
    const sourcePart = node.rawLabel && node.rawLabel !== node.label && node.rawLabel.includes("/")
      ? node.rawLabel.split(/\s*\/\s*/).slice(1).join(" / ")
      : "";
    elements.detailType.textContent = node.relation;
    elements.detailCode.textContent = node.depth === 0 ? "ROOT" : `LEVEL 0${node.depth}`;
    elements.detailTitle.textContent = node.label;
    elements.detailSummary.textContent = node.depth === 0
      ? `当前以“${node.label}”为中心组织知识。外圈只显示药物名称，点击后在右侧查看功用、主治与补充说明。`
      : isTerminalMedicine
        ? `${node.label} 是“${primaryTopic}”路径下的末端药物；图中只显示药名，相关解释集中在右侧。`
      : node.children.length
        ? `${node.label} 是图中的${role}，向外连接 ${node.children.length} 项内容，并覆盖 ${leaves.length} 味末端药物。`
        : `${node.label} 是“${primaryTopic}”路径下的末端药物。`;
    elements.detailFacts.innerHTML = `
      <div><dt>图中角色</dt><dd>${role}</dd></div>
      <div><dt>所属轴</dt><dd>${currentAxis().name} · ${currentAxis().short}</dd></div>
      ${node.depth > 0 ? `<div><dt>一级主题</dt><dd>${primaryTopic}</dd></div>` : ""}
      <div><dt>关系类型</dt><dd>${node.relation}</dd></div>
      ${sourcePart ? `<div><dt>药用部位</dt><dd>${sourcePart}</dd></div>` : ""}
      <div><dt>直接下级</dt><dd>${node.children.length} 个</dd></div>
      ${childPreview ? `<div class="detail-branches">${childPreview}</div>` : ""}
      ${detailPreview ? `<div class="detail-branches detail-explanations">${detailPreview}</div>` : ""}
    `;
    elements.detailPath.textContent = path.join(" → ");
  }

  function updateSearchResult(matches) {
    if (!state.query.trim()) {
      elements.searchResult.textContent = "";
      elements.searchResult.hidden = true;
      return;
    }
    const terminalMedicineMatches = matches.filter((node) => isDrugLikeNode(node) && !node.children.length);
    const resultCount = terminalMedicineMatches.length || matches.length;
    elements.searchResult.textContent = resultCount
      ? `找到 ${resultCount} 条对应路径`
      : "未找到对应药物或路径";
    elements.searchResult.hidden = false;
  }

  let activeTree = null;

  function clampScale(value) {
    return Math.min(6, Math.max(0.45, value));
  }

  function applyViewTransform() {
    if (viewFrame !== null) {
      window.cancelAnimationFrame(viewFrame);
      viewFrame = null;
    }
    const viewport = elements.graph.querySelector(".graph-viewport");
    if (!viewport) return;
    const { x, y, scale } = state.view;
    viewport.setAttribute("transform", `translate(${x} ${y}) scale(${scale})`);
    elements.graph.dataset.zoomTier = scale < 1.25
      ? "overview"
      : scale < 1.85
        ? "medium"
        : scale < 2.6
          ? "detail"
          : "full";
    elements.graph.dataset.labelMode = state.labelMode;
    elements.zoomLevel.textContent = `${Math.round(scale * 100)}%`;
  }

  function scheduleViewTransform() {
    if (viewFrame === null) viewFrame = window.requestAnimationFrame(applyViewTransform);
  }

  function svgPointFromClient(clientX, clientY) {
    const matrix = elements.graph.getScreenCTM?.();
    if (matrix && matrix.a * matrix.d - matrix.b * matrix.c !== 0) {
      const inverse = matrix.inverse();
      return { x: inverse.a * clientX + inverse.c * clientY + inverse.e,
        y: inverse.b * clientX + inverse.d * clientY + inverse.f };
    }
    return Focus.clientToSvg(clientX, clientY, elements.graph.getBoundingClientRect(), currentGeometry());
  }

  function graphContentPointFromClient(clientX, clientY) {
    const point = svgPointFromClient(clientX, clientY);
    return {
      x: (point.x - state.view.x) / state.view.scale,
      y: (point.y - state.view.y) / state.view.scale
    };
  }

  function pointerTolerance(pixels = 14) {
    const matrix = elements.graph.getScreenCTM?.();
    const rect = matrix ? null : elements.graph.getBoundingClientRect();
    const geometry = currentGeometry();
    const scale = matrix ? Math.hypot(matrix.a, matrix.b)
      : Math.min(rect.width / geometry.width, rect.height / geometry.height);
    return pixels / Math.max(0.001, scale * state.view.scale);
  }

  function pairingHoverIsAvailable() {
    return currentAxis()?.id === "pairing" &&
      state.selectedId === "root" &&
      !state.showAllRelations &&
      !state.query.trim() &&
      !interaction.pointers.size;
  }

  function nodeFromTarget(target) {
    const element = target?.isConnected === false ? null : target?.closest?.("[data-node-id]");
    return activeTree?.nodeById.get(element?.dataset.nodeId) ?? null;
  }

  function nearestPointerNode(point, nodes, tolerance) {
    let nearest = null;
    let bestDistance = tolerance;
    nodes.forEach((node) => {
      if (!node.depth) return;
      const distance = Math.hypot(point.x - node.x, point.y - node.y);
      if (distance < bestDistance) { bestDistance = distance; nearest = node; }
    });
    return nearest;
  }

  function resolveHoverCandidate(sample) {
    if (!sample || !activeTree || interaction.pointers.size) return null;
    const point = graphContentPointFromClient(sample.clientX, sample.clientY);
    const tolerance = pointerTolerance();
    const direct = nodeFromTarget(sample.target);
    const label = sample.target?.closest?.(".node-label-group, .pairing-outer-label");
    if (currentAxis().id === "pairing") {
      if (!pairingHoverIsAvailable()) return null;
      // Explicit medicine names win over an angular estimate. Small markers
      // use nearest-distance selection instead of overlapping invisible circles.
      if (label && direct) return ancestorAtDepth(direct, 1)?.id ?? null;
      const candidates = [...activeTree.root.children, ...(pairingScene?.fan?.items.map((item) => item.node) ?? [])];
      const near = nearestPointerNode(point, candidates, tolerance);
      if (near) return ancestorAtDepth(near, 1)?.id ?? null;
      return Focus.pickPairingTopic(point, CENTER, activeTree.root.children, state.pairingHoverId,
        outerRadius() - 218, outerRadius(), tolerance)?.id ?? null;
    }
    if (label && direct) return direct.id;
    const near = nearestPointerNode(point, activeTree.nodes, tolerance);
    return near?.id ?? (direct?.depth ? direct.id : null);
  }

  function setPairingHoverFocus(topicId) {
    if (!pairingHoverIsAvailable() || !topicId || state.pairingHoverId === topicId) return;
    state.pairingHoverId = topicId;
    renderGraph(activeTree);
  }

  function clearPairingHoverFocus(shouldRender = true) {
    hoverIntent.cancel();
    if (!state.pairingHoverId) return;
    state.pairingHoverId = null;
    if (shouldRender && activeTree && currentAxis()?.id === "pairing") {
      renderGraph(activeTree);
    }
  }

  function zoomAt(point, factor) {
    hoverIntent.cancel();
    clearTransientFocus();
    const oldScale = state.view.scale;
    const newScale = clampScale(oldScale * factor);
    if (newScale === oldScale) return;
    const contentX = (point.x - state.view.x) / oldScale;
    const contentY = (point.y - state.view.y) / oldScale;
    state.view.x = point.x - contentX * newScale;
    state.view.y = point.y - contentY * newScale;
    state.view.scale = newScale;
    applyViewTransform();
  }

  function resetView(update = true) {
    state.view.x = 0;
    state.view.y = 0;
    state.view.scale = 1;
    if (update) applyViewTransform();
  }

  function render() {
    hoverIntent.cancel();
    stopPairingAnimation();
    updateHash();
    activeTree = buildTree();
    activeTree.maxDepth = layoutTree(activeTree.root, activeTree.nodes);
    activeTree.nodeById = new Map(activeTree.nodes.map((node) => [node.id, node]));
    renderAxisNav();
    renderHeading(activeTree.nodes);
    renderGraph(activeTree);
  }

  const hoverIntent = Focus.createHoverIntent({
    resolve: resolveHoverCandidate,
    current: () => currentAxis().id === "pairing" ? state.pairingHoverId : transientNodeId,
    commit: (id) => {
      if (currentAxis().id === "pairing") {
        if (id) setPairingHoverFocus(id);
        else clearPairingHoverFocus();
      } else if (id) {
        applyTransientFocus(activeTree.nodeById.get(id));
      } else {
        clearTransientFocus();
      }
    },
    requestFrame: (callback) => window.requestAnimationFrame(callback),
    cancelFrame: (id) => window.cancelAnimationFrame(id)
  });

  elements.resetButton.addEventListener("click", () => {
    state.selectedId = "root";
    state.showAllRelations = false;
    clearPairingHoverFocus(false);
    resetView();
    renderGraph(activeTree);
  });

  if (elements.allRelationsButton) {
    elements.allRelationsButton.addEventListener("click", () => {
      state.showAllRelations = !state.showAllRelations;
      clearPairingHoverFocus(false);
      resetView(false);
      renderGraph(activeTree);
      pulseDetailCard();
    });
  }

  if (elements.focusBackButton) {
    elements.focusBackButton.addEventListener("click", () => {
      state.selectedId = "root";
      state.showAllRelations = false;
      clearPairingHoverFocus(false);
      resetView(false);
      renderGraph(activeTree);
    });
  }

  elements.zoomInButton.addEventListener("click", () => {
    zoomAt(CENTER, 1.25);
  });

  elements.zoomOutButton.addEventListener("click", () => {
    zoomAt(CENTER, 0.8);
  });

  elements.graph.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoomAt(svgPointFromClient(event.clientX, event.clientY), event.deltaY < 0 ? 1.14 : 0.877);
  }, { passive: false });

  function pointerDistance(a, b) {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function pointerMidpoint(a, b) {
    return {
      clientX: (a.clientX + b.clientX) / 2,
      clientY: (a.clientY + b.clientY) / 2
    };
  }

  function startDragFromPointer(pointer) {
    interaction.pointerId = pointer.pointerId;
    interaction.startClientX = pointer.clientX;
    interaction.startClientY = pointer.clientY;
    interaction.startViewX = state.view.x;
    interaction.startViewY = state.view.y;
    interaction.startSvgPoint = svgPointFromClient(pointer.clientX, pointer.clientY);
    interaction.moved = false;
    interaction.pinchStartDistance = 0;
    interaction.pinchStartView = null;
    interaction.pinchStartPoint = null;
  }

  function startPinch() {
    const [first, second] = Array.from(interaction.pointers.values());
    const midpoint = pointerMidpoint(first, second);
    interaction.pointerId = null;
    interaction.pinchStartDistance = pointerDistance(first, second);
    interaction.pinchStartView = { ...state.view };
    interaction.pinchStartPoint = svgPointFromClient(midpoint.clientX, midpoint.clientY);
    interaction.moved = true;
  }

  elements.graph.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" || event.pointerType === "pen") hoverIntent.leave();
  });

  elements.graph.addEventListener("focusin", (event) => {
    hoverIntent.cancel();
    const node = nodeFromTarget(event.target);
    if (!node) return;
    if (currentAxis().id === "pairing") setPairingHoverFocus(ancestorAtDepth(node, 1)?.id);
    else applyTransientFocus(node);
  });

  elements.graph.addEventListener("focusout", (event) => {
    if (!elements.graph.contains(event.relatedTarget)) hoverIntent.leave();
  });

  elements.graph.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    hoverIntent.cancel();
    clearTransientFocus();
    const interactiveTarget = event.target.closest?.(
      "[data-node-id], .partition-label, .partition-arc, .pairing-center-node"
    );
    if (interactiveTarget) {
      interaction.moved = false;
      interaction.suppressClick = false;
      return;
    }
    event.preventDefault();
    interaction.pointers.set(event.pointerId, {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY
    });
    interaction.pointerId = event.pointerId;
    elements.graph.setPointerCapture(event.pointerId);
    elements.graph.classList.add("is-dragging");
    if (interaction.pointers.size === 1) {
      startDragFromPointer(interaction.pointers.get(event.pointerId));
    } else if (interaction.pointers.size === 2) {
      startPinch();
    }
  });

  elements.graph.addEventListener("pointermove", (event) => {
    if ((event.pointerType === "mouse" || event.pointerType === "pen") && !event.buttons && !interaction.pointers.size) {
      hoverIntent.move({ clientX: event.clientX, clientY: event.clientY, target: event.target });
    }
    if (!interaction.pointers.has(event.pointerId)) return;
    interaction.pointers.set(event.pointerId, {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY
    });

    if (interaction.pointers.size >= 2 && interaction.pinchStartDistance) {
      event.preventDefault();
      const [first, second] = Array.from(interaction.pointers.values());
      const distance = pointerDistance(first, second);
      const midpoint = pointerMidpoint(first, second);
      const startView = interaction.pinchStartView;
      const anchor = interaction.pinchStartPoint;
      const newScale = clampScale(startView.scale * (distance / interaction.pinchStartDistance));
      const contentX = (anchor.x - startView.x) / startView.scale;
      const contentY = (anchor.y - startView.y) / startView.scale;
      const currentMidpoint = svgPointFromClient(midpoint.clientX, midpoint.clientY);
      state.view.x = currentMidpoint.x - contentX * newScale;
      state.view.y = currentMidpoint.y - contentY * newScale;
      state.view.scale = newScale;
      interaction.moved = true;
      scheduleViewTransform();
      return;
    }

    if (interaction.pointerId !== event.pointerId) return;
    const point = svgPointFromClient(event.clientX, event.clientY);
    const dx = point.x - interaction.startSvgPoint.x;
    const dy = point.y - interaction.startSvgPoint.y;
    if (Math.hypot(dx, dy) > 3) interaction.moved = true;
    state.view.x = interaction.startViewX + dx;
    state.view.y = interaction.startViewY + dy;
    scheduleViewTransform();
  });

  function finishPointer(event) {
    if (!interaction.pointers.has(event.pointerId)) return;
    interaction.pointers.delete(event.pointerId);
    if (elements.graph.hasPointerCapture(event.pointerId)) {
      elements.graph.releasePointerCapture(event.pointerId);
    }

    if (interaction.pointers.size === 1) {
      startDragFromPointer(Array.from(interaction.pointers.values())[0]);
      interaction.suppressClick = true;
      window.setTimeout(() => {
        interaction.suppressClick = false;
      }, 0);
      return;
    }

    interaction.suppressClick = interaction.moved;
    if (interaction.moved) {
      window.setTimeout(() => {
        interaction.suppressClick = false;
      }, 0);
    }
    interaction.pointerId = null;
    interaction.pinchStartDistance = 0;
    interaction.pinchStartView = null;
    interaction.pinchStartPoint = null;
    elements.graph.classList.remove("is-dragging");
  }

  elements.graph.addEventListener("pointerup", finishPointer);
  elements.graph.addEventListener("pointercancel", finishPointer);
  elements.graph.addEventListener("lostpointercapture", finishPointer);

  window.addEventListener("blur", () => {
    hoverIntent.cancel();
    clearTransientFocus();
    interaction.pointers.clear();
    interaction.pointerId = null;
    interaction.pinchStartDistance = 0;
    interaction.suppressClick = false;
    elements.graph.classList.remove("is-dragging");
    clearPairingHoverFocus();
  });

  elements.pointSearch.addEventListener("input", (event) => {
    state.query = event.target.value;
    clearPairingHoverFocus(false);
    if (state.query.trim()) {
      state.selectedId = "root";
      state.showAllRelations = false;
    }
    renderGraph(activeTree);
  });

  elements.pointSearch.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const query = state.query.trim().toLowerCase();
    const match = findBestSearchMatch(activeTree.nodes, query);
    if (match) selectNode(match.id);
  });

  elements.clearSearch.addEventListener("click", () => {
    state.query = "";
    state.showAllRelations = false;
    clearPairingHoverFocus(false);
    elements.pointSearch.value = "";
    elements.pointSearch.focus();
    renderGraph(activeTree);
  });

  state.axisIndex = axisIndexFromHash();
  render();
})();
