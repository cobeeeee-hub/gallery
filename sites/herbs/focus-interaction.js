(function (global) {
  "use strict";

  const TURN = Math.PI * 2;
  const normalizeAngle = (angle) => ((angle % TURN) + TURN) % TURN;

  function angleInSlot(angle, start, end, padding = 0) {
    const span = end - start + padding * 2;
    if (!Number.isFinite(span) || span < 0) return false;
    return span >= TURN || normalizeAngle(angle - start + padding) <= span + 1e-9;
  }

  function nearestAngle(angle, reference) {
    return reference + normalizeAngle(angle - reference + Math.PI) - Math.PI;
  }

  // SVG's default xMidYMid meet adds letterboxing in a non-square element.
  function clientToSvg(clientX, clientY, rect, geometry) {
    const scale = Math.min(rect.width / geometry.width, rect.height / geometry.height) || 1;
    return {
      x: (clientX - rect.left - (rect.width - geometry.width * scale) / 2) / scale,
      y: (clientY - rect.top - (rect.height - geometry.height * scale) / 2) / scale
    };
  }

  function pickPairingTopic(point, center, topics, currentId, primaryRadius, outerRadius, tolerance) {
    const distance = Math.hypot(point.x - center.x, point.y - center.y);
    if (distance < Math.max(100, primaryRadius * 0.48) || distance > outerRadius + Math.max(80, tolerance * 2)) {
      return null;
    }
    const angle = Math.atan2(point.y - center.y, point.x - center.x);
    const current = topics.find((topic) => topic.id === currentId);
    // A small screen-space deadband stops hand jitter at shared boundaries.
    if (current) {
      const padding = Math.min(tolerance * 0.25 / distance,
        (current.pairingSlotEnd - current.pairingSlotStart) * 0.08);
      if (angleInSlot(angle, current.pairingSlotStart, current.pairingSlotEnd, padding)) return current;
    }
    return topics.find((topic) => angleInSlot(angle, topic.pairingSlotStart, topic.pairingSlotEnd)) ?? null;
  }

  function createHoverIntent({ resolve, commit, current, requestFrame, cancelFrame,
    enterDelay = 55, switchDelay = 85, leaveDelay = 160 }) {
    let frame = null;
    let sample = null;
    let dirty = false;
    let candidate = null;
    let since = null;

    function schedule() {
      if (frame === null) frame = requestFrame(tick);
    }

    function tick(time) {
      frame = null;
      if (dirty) {
        dirty = false;
        const next = resolve(sample);
        if (next !== candidate || since === null) {
          candidate = next;
          since = time;
        }
      }
      const active = current();
      if (candidate === active) { since = null; return; }
      const delay = candidate === null ? leaveDelay : active === null ? enterDelay : switchDelay;
      if (time - since >= delay) {
        const next = candidate;
        since = null;
        commit(next);
      } else {
        schedule();
      }
    }

    return {
      move(next) { sample = next; dirty = true; schedule(); },
      leave() { sample = null; dirty = true; schedule(); },
      cancel() {
        if (frame !== null) cancelFrame(frame);
        frame = null;
        sample = null;
        dirty = false;
        candidate = null;
        since = null;
      }
    };
  }

  global.GraphFocus = { angleInSlot, nearestAngle, clientToSvg, pickPairingTopic, createHoverIntent };
})(globalThis);
