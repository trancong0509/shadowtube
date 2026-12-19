/**
 * KanjiVG SVG Stroke-by-Stroke Grader & Guided Writing Widget.
 * Parses official KanjiVG SVG paths (109x109 viewBox) and validates each user-drawn
 * stroke in real time (start/end region, stroke direction, and average path proximity)
 * with forgiving thresholds tuned for both Apple Pencil/finger on iPad and desktop mouse.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const svgTextCache = new Map();

export async function fetchKanjiVgSvg(char) {
  const code = char.codePointAt(0).toString(16).padStart(5, "0");
  if (svgTextCache.has(code)) return svgTextCache.get(code);
  const url = `https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji/${code}.svg`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("SVG not found");
    const raw = await resp.text();
    const start = raw.indexOf("<svg");
    const svgText = start >= 0 ? raw.slice(start) : raw;
    svgTextCache.set(code, svgText);
    return svgText;
  } catch {
    svgTextCache.set(code, null);
    return null;
  }
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function sampleSvgPath(pathEl, count = 20) {
  const total = typeof pathEl.getTotalLength === "function" ? pathEl.getTotalLength() : 0;
  if (!total) return [];
  const pts = [];
  for (let i = 0; i < count; i++) {
    const p = pathEl.getPointAtLength((total * i) / (count - 1));
    pts.push({ x: p.x, y: p.y });
  }
  return pts;
}

function resamplePolyline(points, count = 20) {
  if (!points.length) return [];
  if (points.length === 1) return Array.from({ length: count }, () => ({ ...points[0] }));

  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  }
  const totalLen = cum[cum.length - 1];
  if (totalLen < 0.001) return Array.from({ length: count }, () => ({ ...points[0] }));

  const out = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const target = (totalLen * i) / (count - 1);
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const t = Math.max(0, Math.min(1, (target - cum[seg]) / segLen));
    out.push({
      x: points[seg].x + (points[seg + 1].x - points[seg].x) * t,
      y: points[seg].y + (points[seg + 1].y - points[seg].y) * t,
    });
  }
  return out;
}

function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}

/**
 * Evaluate a user-drawn stroke (normalized to 0..109 SVG coordinate space)
 * against a sampled KanjiVG reference stroke.
 */
function evaluateStrokeMatch(userPts, refPts) {
  if (!userPts.length || !refPts.length) return { ok: false, reason: "Nét quá ngắn" };

  const uLen = pathLength(userPts);
  const rLen = pathLength(refPts);

  // Tiny dot strokes (like in 火, 心, 魚)
  const isDot = rLen < 16;
  if (!isDot && uLen < Math.max(8, rLen * 0.35)) {
    return { ok: false, reason: "Nét hơi ngắn — hãy kéo hết nét nhé!" };
  }
  if (!isDot && uLen > Math.max(42, rLen * 2.15)) {
    return { ok: false, reason: "Nét kéo quá dài so với mẫu." };
  }

  const uSample = resamplePolyline(userPts, 20);
  const rSample = refPts;

  const startDist = dist(uSample[0], rSample[0]);
  const endDist = dist(uSample[uSample.length - 1], rSample[rSample.length - 1]);
  const revStartDist = dist(uSample[0], rSample[rSample.length - 1]);
  const revEndDist = dist(uSample[uSample.length - 1], rSample[0]);

  // Check reversed direction on non-dot strokes
  if (!isDot && rLen >= 22 && revStartDist + revEndDist + 14 < startDist + endDist) {
    return { ok: false, reason: "Viết ngược chiều nét rồi — thử vẽ đúng chiều nhé!" };
  }

  // Average pointwise distance along the stroke
  let avgPointDist = 0;
  for (let i = 0; i < uSample.length; i++) {
    avgPointDist += dist(uSample[i], rSample[i]);
  }
  avgPointDist /= uSample.length;

  // Also check average nearest-point distance (handles slight curve speed differences)
  let avgNearest = 0;
  for (const up of uSample) {
    let best = Infinity;
    for (const rp of rSample) {
      const d = dist(up, rp);
      if (d < best) best = d;
    }
    avgNearest += best;
  }
  avgNearest /= uSample.length;

  const maxStart = isDot ? 28 : 29;
  const maxEnd = isDot ? 30 : 31;
  const maxAvg = isDot ? 26 : 24;
  const maxNearest = isDot ? 22 : 19;

  if (startDist <= maxStart && endDist <= maxEnd && (avgPointDist <= maxAvg || avgNearest <= maxNearest)) {
    return { ok: true };
  }
  return { ok: false, reason: "Chưa đúng vị trí / thứ tự nét — xem gợi ý nhé!" };
}

/**
 * Mounts an interactive KanjiVG Stroke-Order Grading Canvas inside `containerEl`.
 */
export async function mountGuidedStrokeWriter(containerEl, kanjiChar, callbacks = {}) {
  const { showGuide = true, onProgress, onMistake, onComplete } = callbacks;
  containerEl.innerHTML = `<div class="grader-loading">Đang tải dữ liệu nét viết...</div>`;

  const svgText = await fetchKanjiVgSvg(kanjiChar);
  if (!svgText) {
    containerEl.innerHTML = `
      <div class="grader-offline">
        <span class="kanji-fallback-glyph">${kanjiChar}</span>
        <p class="grader-offline-note">Không tải được dữ liệu nét (offline). Bạn có thể tập viết tự do hoặc bỏ qua.</p>
      </div>
    `;
    return {
      ready: false,
      hintNextStroke: () => {},
      reset: () => {},
    };
  }

  // Parse SVG offscreen inside container to measure path geometry accurately
  const tempWrap = document.createElement("div");
  tempWrap.innerHTML = svgText;
  const parsedSvg = tempWrap.querySelector("svg");
  const rawPaths = parsedSvg ? Array.from(parsedSvg.querySelectorAll("path")) : [];

  containerEl.innerHTML = "";
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 109 109");
  svg.classList.add("grader-svg");

  const guideGroup = document.createElementNS(SVG_NS, "g");
  guideGroup.classList.add("grader-guide-group");
  if (!showGuide) guideGroup.classList.add("hidden");

  const doneGroup = document.createElementNS(SVG_NS, "g");
  doneGroup.classList.add("grader-done-group");

  const hintGroup = document.createElementNS(SVG_NS, "g");
  hintGroup.classList.add("grader-hint-group");

  const livePath = document.createElementNS(SVG_NS, "path");
  livePath.classList.add("grader-live-stroke");

  svg.appendChild(guideGroup);
  svg.appendChild(doneGroup);
  svg.appendChild(hintGroup);
  svg.appendChild(livePath);
  containerEl.appendChild(svg);

  const strokes = rawPaths.map((orig) => {
    const d = orig.getAttribute("d") || "";
    const pGuide = document.createElementNS(SVG_NS, "path");
    pGuide.setAttribute("d", d);
    guideGroup.appendChild(pGuide);
    const pts = sampleSvgPath(pGuide, 20);
    return { d, pts };
  });

  let currentStrokeIdx = 0;
  let mistakes = 0;
  let drawing = false;
  let userPts = [];
  let finished = false;

  onProgress?.(0, strokes.length);

  function showHintForCurrent() {
    if (finished || currentStrokeIdx >= strokes.length) return;
    const st = strokes[currentStrokeIdx];
    hintGroup.innerHTML = "";
    const hp = document.createElementNS(SVG_NS, "path");
    hp.setAttribute("d", st.d);
    hp.classList.add("grader-hint-path");
    hintGroup.appendChild(hp);

    // Animated draw + start dot
    const len = typeof hp.getTotalLength === "function" ? hp.getTotalLength() : 100;
    hp.style.strokeDasharray = `${len}`;
    hp.style.strokeDashoffset = `${len}`;
    hp.getBoundingClientRect();
    hp.style.transition = "stroke-dashoffset 0.65s ease";
    hp.style.strokeDashoffset = "0";

    if (st.pts.length) {
      const dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", st.pts[0].x.toFixed(1));
      dot.setAttribute("cy", st.pts[0].y.toFixed(1));
      dot.setAttribute("r", "3.4");
      dot.classList.add("grader-hint-dot");
      hintGroup.appendChild(dot);
    }
  }

  function toSvgPoint(e) {
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 109,
      y: ((e.clientY - rect.top) / rect.height) * 109,
    };
  }

  function buildPathD(pts) {
    if (!pts.length) return "";
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
    }
    return d;
  }

  svg.addEventListener("pointerdown", (e) => {
    if (finished) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    drawing = true;
    userPts = [toSvgPoint(e)];
    livePath.classList.remove("wrong");
    livePath.setAttribute("d", buildPathD(userPts));
  });

  svg.addEventListener("pointermove", (e) => {
    if (!drawing || finished) return;
    e.preventDefault();
    const p = toSvgPoint(e);
    const last = userPts[userPts.length - 1];
    if (!last || dist(last, p) >= 1.2) {
      userPts.push(p);
      livePath.setAttribute("d", buildPathD(userPts));
    }
  });

  const finishStroke = () => {
    if (!drawing || finished) return;
    drawing = false;

    const target = strokes[currentStrokeIdx];
    const verdict = evaluateStrokeMatch(userPts, target.pts);

    if (verdict.ok) {
      livePath.setAttribute("d", "");
      hintGroup.innerHTML = "";
      const donePath = document.createElementNS(SVG_NS, "path");
      donePath.setAttribute("d", target.d);
      donePath.classList.add("grader-done-path");
      doneGroup.appendChild(donePath);

      currentStrokeIdx++;
      onProgress?.(currentStrokeIdx, strokes.length);

      if (currentStrokeIdx >= strokes.length) {
        finished = true;
        onComplete?.({ mistakes, totalStrokes: strokes.length });
      }
    } else {
      mistakes++;
      livePath.classList.add("wrong");
      onMistake?.(verdict.reason, currentStrokeIdx + 1, mistakes);
      showHintForCurrent();
      setTimeout(() => {
        if (!drawing) {
          livePath.setAttribute("d", "");
          livePath.classList.remove("wrong");
        }
      }, 360);
    }
    userPts = [];
  };

  svg.addEventListener("pointerup", finishStroke);
  svg.addEventListener("pointercancel", finishStroke);

  return {
    ready: true,
    totalStrokes: strokes.length,
    hintNextStroke: showHintForCurrent,
    setGuideVisible: (visible) => guideGroup.classList.toggle("hidden", !visible),
    reset: () => {
      currentStrokeIdx = 0;
      mistakes = 0;
      finished = false;
      doneGroup.innerHTML = "";
      hintGroup.innerHTML = "";
      livePath.setAttribute("d", "");
      onProgress?.(0, strokes.length);
    },
  };
}
