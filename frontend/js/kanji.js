import { KANJI_DATA, KANJI_LESSONS } from "./kanjiData.js?v=11";

const LS_MASTERED = "shadowtube_kanji_mastered_v1";
const LS_STARRED = "shadowtube_kanji_starred_v1";

const svgCache = new Map();

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function speakJa(text) {
  if (!window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const clean = text.replace(/[～・/\s]+/g, " ").trim();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "ja-JP";
    utter.rate = 0.88;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis restrictions
  }
}

function loadSet(key) {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore quota errors
  }
}

async function fetchKanjiVgSvg(char) {
  const code = char.codePointAt(0).toString(16).padStart(5, "0");
  if (svgCache.has(code)) return svgCache.get(code);
  const url = `https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji/${code}.svg`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("SVG not found");
    const raw = await resp.text();
    // Extract clean <svg> element only (strips XML/DOCTYPE header)
    const start = raw.indexOf("<svg");
    const svgText = start >= 0 ? raw.slice(start) : raw;
    svgCache.set(code, svgText);
    return svgText;
  } catch {
    svgCache.set(code, null);
    return null;
  }
}

function attachDrawingCanvas(canvas, strokesRef, onChange) {
  const ctx = canvas.getContext("2d");
  let drawing = false;
  let currentPath = [];

  const getColor = () =>
    document.documentElement.getAttribute("data-theme") === "dark" ? "#f1f5f9" : "#0f172a";

  const redraw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(4, Math.round(canvas.width * 0.032));
    ctx.strokeStyle = getColor();

    for (const path of strokesRef.list) {
      if (path.length < 2) {
        if (path.length === 1) {
          ctx.beginPath();
          ctx.arc(path[0].x, path[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
          ctx.fillStyle = getColor();
          ctx.fill();
        }
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) {
        ctx.lineTo(path[i].x, path[i].y);
      }
      ctx.stroke();
    }
  };

  const getPoint = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    drawing = true;
    currentPath = [getPoint(e)];
    strokesRef.list.push(currentPath);
    redraw();
    onChange?.();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    e.preventDefault();
    currentPath.push(getPoint(e));
    redraw();
  });

  const endStroke = () => {
    drawing = false;
    currentPath = [];
  };
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);

  return { redraw };
}

export class KanjiStudio {
  constructor(rootEl, showToast) {
    this.root = rootEl;
    this.showToast = showToast;
    this.mastered = loadSet(LS_MASTERED);
    this.starred = loadSet(LS_STARRED);

    this.lessonFilter = 1; // 1..14 | 'all' | 'starred' | 'unmastered' | 'mastered'
    this.searchQuery = "";
    this.subMode = "study"; // 'study' | 'flashcard' | 'quiz'
    this.selectedKanji = KANJI_DATA[0].kanji;
    this.canvasMode = "stroke"; // 'stroke' | 'draw'
    this.showGhostTrace = true;
    this.animTimer = null;

    // Drawing state
    this.mainStrokes = { list: [] };
    this.mainCanvasCtrl = null;
    this.stripControllers = [];

    // Flashcard state
    this.fcDeck = [];
    this.fcIdx = 0;
    this.fcFlipped = false;
    this.fcShowHint = false;

    // Quiz state
    this.quizType = "hanviet"; // 'hanviet' | 'reading' | 'kanji'
    this.quizItems = [];
    this.quizIdx = 0;
    this.quizScore = 0;
    this.quizStreak = 0;
    this.quizMissed = [];
    this.quizAnswered = false;
    this.quizFinished = false;

    this.initialized = false;
  }

  init() {
    if (this.initialized) {
      this.render();
      return;
    }
    this.initialized = true;
    this.render();
  }

  getFilteredList() {
    let list = KANJI_DATA;
    if (typeof this.lessonFilter === "number") {
      list = list.filter((k) => k.lesson === this.lessonFilter);
    } else if (this.lessonFilter === "starred") {
      list = list.filter((k) => this.starred.has(k.kanji));
    } else if (this.lessonFilter === "mastered") {
      list = list.filter((k) => this.mastered.has(k.kanji));
    } else if (this.lessonFilter === "unmastered") {
      list = list.filter((k) => !this.mastered.has(k.kanji));
    }

    const q = this.searchQuery.trim();
    if (q) {
      const qNorm = stripAccents(q);
      list = KANJI_DATA.filter((item) => {
        if (item.kanji.includes(q)) return true;
        if (stripAccents(item.hanViet).includes(qNorm)) return true;
        if (item.kun.includes(q) || item.on.includes(q)) return true;
        return item.examples.some(
          (ex) =>
            ex.word.includes(q) ||
            ex.reading.includes(q) ||
            stripAccents(ex.meaning).includes(qNorm)
        );
      });
    }
    return list;
  }

  getSelectedItem(filtered) {
    const found = filtered.find((k) => k.kanji === this.selectedKanji);
    if (found) return found;
    if (filtered.length) {
      this.selectedKanji = filtered[0].kanji;
      return filtered[0];
    }
    return null;
  }

  toggleMastered(kanji) {
    if (this.mastered.has(kanji)) {
      this.mastered.delete(kanji);
      this.showToast(`Đã bỏ đánh dấu thuộc: ${kanji}`, 1200);
    } else {
      this.mastered.add(kanji);
      this.showToast(`✓ Đã thuộc chữ ${kanji}!`, 1300);
    }
    saveSet(LS_MASTERED, this.mastered);
    this.render();
  }

  toggleStarred(kanji) {
    if (this.starred.has(kanji)) {
      this.starred.delete(kanji);
    } else {
      this.starred.add(kanji);
      this.showToast(`⭐ Đã lưu ${kanji} vào mục cần ôn`, 1300);
    }
    saveSet(LS_STARRED, this.starred);
    this.render();
  }

  buildFlashcardDeck(shuffle = false) {
    const filtered = this.getFilteredList();
    this.fcDeck = [...filtered];
    if (shuffle) {
      for (let i = this.fcDeck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.fcDeck[i], this.fcDeck[j]] = [this.fcDeck[j], this.fcDeck[i]];
      }
    }
    this.fcIdx = 0;
    this.fcFlipped = false;
  }

  startQuiz() {
    const pool = this.getFilteredList();
    const source = pool.length >= 4 ? pool : KANJI_DATA;
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(12, pool.length));

    this.quizItems = shuffled.map((item) => {
      const distractors = [...source]
        .filter((x) => x.kanji !== item.kanji)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);

      if (this.quizType === "reading") {
        const ex = item.examples[Math.floor(Math.random() * item.examples.length)];
        const dReadings = distractors.map((d) => {
          const de = d.examples[0];
          return { label: de.reading, sub: de.meaning, correct: false };
        });
        const options = [{ label: ex.reading, sub: ex.meaning, correct: true }, ...dReadings].sort(
          () => Math.random() - 0.5
        );
        return {
          kanji: item.kanji,
          promptBig: ex.word,
          promptSub: `Nghĩa: ${ex.meaning} (${item.hanViet})`,
          options,
          answerLabel: ex.reading,
        };
      }

      if (this.quizType === "kanji") {
        const mainMeaning = item.examples[0]?.meaning || "";
        const options = [
          { label: item.kanji, sub: "", correct: true, isKanji: true },
          ...distractors.map((d) => ({ label: d.kanji, sub: "", correct: false, isKanji: true })),
        ].sort(() => Math.random() - 0.5);
        return {
          kanji: item.kanji,
          promptBig: item.hanViet,
          promptSub: `${mainMeaning} · 訓: ${item.kun} / 音: ${item.on}`,
          options,
          answerLabel: item.kanji,
        };
      }

      // Default: hanviet & meaning
      const mainMeaning = item.examples
        .slice(0, 2)
        .map((e) => e.meaning)
        .join(", ");
      const options = [
        { label: item.hanViet, sub: mainMeaning, correct: true },
        ...distractors.map((d) => ({
          label: d.hanViet,
          sub: d.examples
            .slice(0, 2)
            .map((e) => e.meaning)
            .join(", "),
          correct: false,
        })),
      ].sort(() => Math.random() - 0.5);
      return {
        kanji: item.kanji,
        promptBig: item.kanji,
        promptSub: `訓: ${item.kun}  ·  音: ${item.on}`,
        options,
        answerLabel: `${item.hanViet} (${mainMeaning})`,
      };
    });

    this.quizIdx = 0;
    this.quizScore = 0;
    this.quizStreak = 0;
    this.quizMissed = [];
    this.quizAnswered = false;
    this.quizFinished = false;
  }

  render() {
    clearInterval(this.animTimer);
    const total = KANJI_DATA.length;
    const masteredCount = this.mastered.size;
    const pct = Math.round((masteredCount / total) * 100);
    const filtered = this.getFilteredList();

    const lessonPillsHtml = [
      { key: "all", label: `Tất cả (${total})` },
      { key: "starred", label: `⭐ Cần ôn (${this.starred.size})` },
      { key: "unmastered", label: `○ Chưa thuộc (${total - masteredCount})` },
      { key: "mastered", label: `✓ Đã thuộc (${masteredCount})` },
      ...KANJI_LESSONS.map((l) => {
        const items = KANJI_DATA.filter((k) => k.lesson === l.id);
        const done = items.filter((k) => this.mastered.has(k.kanji)).length;
        return { key: l.id, label: `${l.title} (${done}/${items.length})`, title: l.subtitle };
      }),
    ]
      .map((p) => {
        const active = !this.searchQuery.trim() && String(this.lessonFilter) === String(p.key);
        return `<button class="kanji-lesson-pill ${active ? "active" : ""}" data-k-lesson="${p.key}" title="${escapeHtml(
          p.title || p.label
        )}">${escapeHtml(p.label)}</button>`;
      })
      .join("");

    let bodyHtml = "";
    if (this.subMode === "study") {
      bodyHtml = this.renderStudyMode(filtered);
    } else if (this.subMode === "flashcard") {
      bodyHtml = this.renderFlashcardMode(filtered);
    } else {
      bodyHtml = this.renderQuizMode(filtered);
    }

    const activeLessonObj =
      typeof this.lessonFilter === "number"
        ? KANJI_LESSONS.find((l) => l.id === this.lessonFilter)
        : null;

    this.root.innerHTML = `
      <div class="kanji-header-card">
        <div class="kanji-header-top">
          <div>
            <h1 class="kanji-main-title">Học Chữ Hán N5 (Bài 1 – 14)</h1>
            <p class="kanji-main-sub">
              ${
                activeLessonObj && !this.searchQuery.trim()
                  ? `${activeLessonObj.title}: ${activeLessonObj.subtitle} · `
                  : ""
              }Đã thuộc <strong>${masteredCount} / ${total}</strong> chữ (${pct}%)
            </p>
          </div>

          <div class="kanji-mode-tabs" role="tablist">
            <button class="mode-tab ${this.subMode === "study" ? "active" : ""}" data-k-mode="study">📖 Học &amp; Viết</button>
            <button class="mode-tab ${this.subMode === "flashcard" ? "active" : ""}" data-k-mode="flashcard">🃏 Flashcard</button>
            <button class="mode-tab ${this.subMode === "quiz" ? "active" : ""}" data-k-mode="quiz">🎯 Trắc nghiệm</button>
          </div>
        </div>

        <div class="kanji-progress-bar">
          <div class="kanji-progress-fill" style="width:${pct}%"></div>
        </div>

        <div class="kanji-filter-row">
          <input
            id="kanji-search-input"
            type="search"
            class="kanji-search-input"
            placeholder="Tìm Kanji, Hán Việt (vd: hỏa, điện), cách đọc hoặc nghĩa..."
            value="${escapeHtml(this.searchQuery)}"
          />
          <div class="kanji-lesson-strip">${lessonPillsHtml}</div>
        </div>
      </div>

      ${bodyHtml}
    `;

    this.bindRootEvents(filtered);

    if (this.subMode === "study") {
      const item = this.getSelectedItem(filtered);
      if (item) this.hydrateStudyInteractive(item);
    }
  }

  renderStudyMode(filtered) {
    if (!filtered.length) {
      return `<div class="transcript-empty">Không có chữ Kanji nào khớp bộ lọc hiện tại.</div>`;
    }
    const item = this.getSelectedItem(filtered);
    const curIdx = filtered.findIndex((k) => k.kanji === item.kanji);
    const isMastered = this.mastered.has(item.kanji);
    const isStarred = this.starred.has(item.kanji);

    const gridHtml = filtered
      .map((k) => {
        const active = k.kanji === item.kanji;
        const m = this.mastered.has(k.kanji);
        const s = this.starred.has(k.kanji);
        return `
          <button class="kanji-tile ${active ? "active" : ""} ${m ? "mastered" : ""}" data-select-kanji="${escapeHtml(
          k.kanji
        )}">
            <span class="kanji-tile-group">${escapeHtml(k.group)}</span>
            ${s ? `<span class="kanji-tile-star">★</span>` : ""}
            <span class="kanji-tile-char">${escapeHtml(k.kanji)}</span>
            <span class="kanji-tile-hv">${escapeHtml(k.hanViet.split(" ")[0])}</span>
            ${m ? `<span class="kanji-tile-check">✓</span>` : ""}
          </button>
        `;
      })
      .join("");

    const examplesHtml = item.examples
      .map(
        (ex, i) => `
        <div class="kanji-ex-row ${i % 2 === 1 ? "alt" : ""}">
          <div class="kanji-ex-word-col">
            <span class="kanji-ex-reading">${escapeHtml(ex.reading)}</span>
            <strong class="kanji-ex-word">${escapeHtml(ex.word)}</strong>
          </div>
          <div class="kanji-ex-meaning">${escapeHtml(ex.meaning)}</div>
          <button class="icon-mini-btn kanji-speak-btn" data-speak="${escapeHtml(ex.word)}" title="Nghe phát âm">🔊</button>
        </div>
      `
      )
      .join("");

    const practiceCells = Array.from({ length: 6 })
      .map(
        (_, idx) => `
        <div class="kanji-practice-cell">
          ${idx === 0 ? `<span class="practice-ghost">${escapeHtml(item.kanji)}</span>` : ""}
          <canvas class="practice-strip-canvas" width="140" height="140" data-strip-idx="${idx}"></canvas>
        </div>
      `
      )
      .join("");

    return `
      <div class="kanji-study-layout">
        <aside class="kanji-grid-panel">
          <div class="kanji-grid-head">
            <span>Danh sách (${filtered.length} chữ)</span>
            <span class="kanji-grid-pos">${curIdx + 1} / ${filtered.length}</span>
          </div>
          <div class="kanji-tile-grid">${gridHtml}</div>
        </aside>

        <section class="kanji-detail-panel">
          <div class="kanji-detail-card">
            <div class="kanji-detail-top">
              <div class="kanji-hv-lockup">
                <span class="kanji-hv-ribbon">${escapeHtml(item.hanViet)}</span>
                <span class="kanji-lesson-badge">Bài ${item.lesson} · ${escapeHtml(item.group)}</span>
              </div>
              <div class="kanji-detail-actions">
                <button id="btn-k-star" class="control-pill ${isStarred ? "active" : ""}" title="Đánh dấu chữ cần ôn">
                  ${isStarred ? "★ Đã lưu sao" : "☆ Đánh dấu"}
                </button>
                <button id="btn-k-master" class="control-pill ${isMastered ? "active-green" : ""}" title="Đánh dấu đã thuộc">
                  ${isMastered ? "✓ Đã thuộc" : "○ Chưa thuộc"}
                </button>
              </div>
            </div>

            <div class="kanji-detail-body">
              <!-- Left: Stroke Order & Writing Practice -->
              <div class="kanji-left-box">
                <div class="kanji-canvas-tabs">
                  <button class="k-subtab ${this.canvasMode === "stroke" ? "active" : ""}" data-canvas-mode="stroke">▶ Thứ tự nét</button>
                  <button class="k-subtab ${this.canvasMode === "draw" ? "active" : ""}" data-canvas-mode="draw">✍️ Tập viết</button>
                </div>

                <div class="kanji-square-box">
                  <div class="kanji-crosshair"></div>
                  <!-- Stroke Order View -->
                  <div id="kanji-svg-holder" class="kanji-svg-holder ${this.canvasMode === "stroke" ? "" : "hidden"}">
                    <span class="kanji-fallback-glyph">${escapeHtml(item.kanji)}</span>
                  </div>
                  <!-- Interactive Draw Canvas -->
                  <div class="kanji-draw-holder ${this.canvasMode === "draw" ? "" : "hidden"}">
                    <span id="kanji-draw-ghost" class="kanji-draw-ghost ${this.showGhostTrace ? "" : "hidden"}">${escapeHtml(
                      item.kanji
                    )}</span>
                    <canvas id="kanji-main-canvas" class="kanji-main-canvas" width="320" height="320"></canvas>
                  </div>
                </div>

                <div class="kanji-canvas-tools">
                  ${
                    this.canvasMode === "stroke"
                      ? `<button id="btn-k-animate" class="mini-pill-btn">▶ Chạy lại nét</button>
                         <button class="mini-pill-btn kanji-speak-btn" data-speak="${escapeHtml(
                           item.examples[0]?.word || item.kanji
                         )}">🔊 Đọc mẫu</button>`
                      : `<button id="btn-k-ghost" class="mini-pill-btn">${
                          this.showGhostTrace ? "👁️ Ẩn chữ mờ" : "👁️ Hiện chữ mờ"
                        }</button>
                         <button id="btn-k-undo" class="mini-pill-btn">↩ Hoàn tác</button>
                         <button id="btn-k-clear" class="mini-pill-btn">🗑 Xóa</button>`
                  }
                </div>

                <div class="kanji-readings-box">
                  <div class="kanji-reading-row">
                    <span class="reading-tag tag-kun">訓</span>
                    <span class="reading-val">${escapeHtml(item.kun)}</span>
                  </div>
                  <div class="kanji-reading-row">
                    <span class="reading-tag tag-on">音</span>
                    <span class="reading-val">${escapeHtml(item.on)}</span>
                  </div>
                </div>
              </div>

              <!-- Right: Vocabulary Examples -->
              <div class="kanji-right-box">
                <div class="kanji-ex-header">Từ vựng ghép &amp; Cách đọc</div>
                <div class="kanji-ex-list">${examplesHtml}</div>
              </div>
            </div>

            <!-- Multi-box Practice Strip (like DungMori workbook row) -->
            <div class="kanji-practice-strip-wrap">
              <div class="kanji-strip-head">
                <span>✍️ Ô luyện viết nối tiếp (dùng Apple Pencil / ngón tay / chuột)</span>
                <button id="btn-k-clear-strip" class="mini-pill-btn">Xóa dòng</button>
              </div>
              <div class="kanji-practice-strip">${practiceCells}</div>
            </div>

            <div class="kanji-nav-footer">
              <button id="btn-k-prev" class="btn-secondary" ${curIdx <= 0 ? "disabled" : ""}>← Chữ trước</button>
              <button id="btn-k-next" class="btn-primary" ${curIdx >= filtered.length - 1 ? "disabled" : ""}>Chữ tiếp theo →</button>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  hydrateStudyInteractive(item) {
    // 1) Load & animate KanjiVG SVG stroke order
    if (this.canvasMode === "stroke") {
      const holder = this.root.querySelector("#kanji-svg-holder");
      fetchKanjiVgSvg(item.kanji).then((svgText) => {
        if (!svgText || !holder || this.selectedKanji !== item.kanji) return;
        holder.innerHTML = svgText;
        const svg = holder.querySelector("svg");
        if (svg) {
          svg.removeAttribute("width");
          svg.removeAttribute("height");
          svg.classList.add("kanjivg-svg");
          this.animateKanjiSvg(svg);
        }
      });
    }

    // 2) Main draw canvas
    const mainCanvas = this.root.querySelector("#kanji-main-canvas");
    if (mainCanvas) {
      this.mainStrokes = { list: [] };
      this.mainCanvasCtrl = attachDrawingCanvas(mainCanvas, this.mainStrokes);
    }

    // 3) 6-box practice strip canvases
    this.stripControllers = [];
    this.root.querySelectorAll(".practice-strip-canvas").forEach((cv) => {
      const ref = { list: [] };
      const ctrl = attachDrawingCanvas(cv, ref);
      this.stripControllers.push({ ref, ctrl });
    });
  }

  animateKanjiSvg(svg) {
    clearInterval(this.animTimer);
    if (!svg) return;
    const paths = Array.from(svg.querySelectorAll("path"));
    const nums = Array.from(svg.querySelectorAll("text"));
    if (!paths.length) return;

    paths.forEach((p) => {
      const len = typeof p.getTotalLength === "function" ? p.getTotalLength() : 120;
      p.style.strokeDasharray = `${len}`;
      p.style.strokeDashoffset = `${len}`;
      p.style.transition = "none";
    });
    nums.forEach((t) => {
      t.style.opacity = "0";
      t.style.transition = "opacity 0.25s ease";
    });

    let idx = 0;
    const drawStep = () => {
      if (idx >= paths.length) {
        clearInterval(this.animTimer);
        return;
      }
      const p = paths[idx];
      p.getBoundingClientRect();
      p.style.transition = "stroke-dashoffset 0.42s ease";
      p.style.strokeDashoffset = "0";
      if (nums[idx]) nums[idx].style.opacity = "1";
      idx++;
    };

    drawStep();
    this.animTimer = setInterval(drawStep, 460);
  }

  renderFlashcardMode(filtered) {
    if (!filtered.length) {
      return `<div class="transcript-empty">Chưa có chữ Kanji nào trong mục này để ôn Flashcard.</div>`;
    }
    if (!this.fcDeck.length || !filtered.some((k) => k.kanji === this.fcDeck[0]?.kanji)) {
      this.buildFlashcardDeck(false);
    }
    const card = this.fcDeck[this.fcIdx] || this.fcDeck[0];
    const isStarred = this.starred.has(card.kanji);
    const isMastered = this.mastered.has(card.kanji);

    const exHtml = card.examples
      .slice(0, 5)
      .map(
        (ex) => `
        <div class="fc-ex-line">
          <span><strong>${escapeHtml(ex.word)}</strong> <small>(${escapeHtml(ex.reading)})</small></span>
          <span>${escapeHtml(ex.meaning)}</span>
        </div>
      `
      )
      .join("");

    return `
      <div class="fc-container">
        <div class="fc-topbar">
          <span class="dictation-stats">Thẻ ${this.fcIdx + 1} / ${this.fcDeck.length} · Bài ${card.lesson} (${escapeHtml(
      card.group
    )})</span>
          <div class="topbar-actions">
            <button id="btn-fc-hint" class="mini-pill-btn">${this.fcShowHint ? "Ẩn gợi ý Hán Việt" : "Hiện gợi ý Hán Việt"}</button>
            <button id="btn-fc-shuffle" class="mini-pill-btn">🔀 Trộn thẻ</button>
          </div>
        </div>

        <div id="fc-card" class="fc-card ${this.fcFlipped ? "flipped" : ""}" role="button" tabindex="0">
          <div class="fc-face fc-front">
            <span class="fc-tap-hint">Chạm vào thẻ để lật xem nghĩa &amp; cách đọc</span>
            <div class="fc-big-kanji">${escapeHtml(card.kanji)}</div>
            ${this.fcShowHint ? `<div class="fc-front-hv">${escapeHtml(card.hanViet)}</div>` : ""}
            <button class="mini-pill-btn kanji-speak-btn" data-speak="${escapeHtml(
              card.examples[0]?.word || card.kanji
            )}">🔊 Nghe ví dụ</button>
          </div>

          <div class="fc-face fc-back">
            <div class="fc-back-head">
              <span class="fc-back-kanji">${escapeHtml(card.kanji)}</span>
              <div>
                <div class="kanji-hv-ribbon">${escapeHtml(card.hanViet)}</div>
                <div class="fc-back-readings">訓: ${escapeHtml(card.kun)} · 音: ${escapeHtml(card.on)}</div>
              </div>
            </div>
            <div class="fc-ex-box">${exHtml}</div>
          </div>
        </div>

        <div class="fc-actions">
          <button id="btn-fc-again" class="btn-secondary">😓 Chưa nhớ (ôn lại)</button>
          <button id="btn-fc-star" class="control-pill ${isStarred ? "active" : ""}">${
      isStarred ? "★ Đã lưu sao" : "☆ Đánh dấu"
    }</button>
          <button id="btn-fc-good" class="btn-primary">${isMastered ? "✓ Đã thuộc · Tiếp →" : "✅ Đã thuộc!"}</button>
        </div>
      </div>
    `;
  }

  renderQuizMode(filtered) {
    if (filtered.length < 2) {
      return `<div class="transcript-empty">Cần ít nhất 2 chữ Kanji trong bộ lọc để làm bài trắc nghiệm. Hãy chọn 1 bài học hoặc 'Tất cả'.</div>`;
    }
    if (!this.quizItems.length) {
      this.startQuiz();
    }

    if (this.quizFinished) {
      const pct = Math.round((this.quizScore / this.quizItems.length) * 100);
      const missedHtml = this.quizMissed.length
        ? `<div class="quiz-missed-list">
             <p>Các chữ cần ôn lại:</p>
             <div class="quiz-missed-chips">
               ${this.quizMissed
                 .map((m) => `<button class="phrase-chip quiz-jump-btn" data-jump-kanji="${escapeHtml(m)}">${escapeHtml(m)}</button>`)
                 .join("")}
             </div>
           </div>`
        : `<p class="quiz-perfect-msg">🎉 Xuất sắc! Bạn trả lời đúng 100%!</p>`;

      return `
        <div class="quiz-container">
          <div class="quiz-card quiz-summary">
            <div class="quiz-score-big">${this.quizScore} / ${this.quizItems.length} (${pct}%)</div>
            ${missedHtml}
            <div class="fc-actions">
              ${
                this.quizMissed.length
                  ? `<button id="btn-quiz-star-missed" class="btn-secondary">⭐ Đánh dấu tất cả chữ sai</button>`
                  : ""
              }
              <button id="btn-quiz-restart" class="btn-primary">Làm đề mới</button>
            </div>
          </div>
        </div>
      `;
    }

    const q = this.quizItems[this.quizIdx];
    return `
      <div class="quiz-container">
        <div class="quiz-topbar">
          <div class="kanji-canvas-tabs">
            <button class="k-subtab ${this.quizType === "hanviet" ? "active" : ""}" data-qtype="hanviet">Kanji → Nghĩa</button>
            <button class="k-subtab ${this.quizType === "reading" ? "active" : ""}" data-qtype="reading">Từ vựng → Cách đọc</button>
            <button class="k-subtab ${this.quizType === "kanji" ? "active" : ""}" data-qtype="kanji">Nghĩa → Chọn Kanji</button>
          </div>
          <span class="dictation-stats">Câu ${this.quizIdx + 1}/${this.quizItems.length} · Điểm: ${this.quizScore}${
      this.quizStreak >= 2 ? ` · 🔥 ${this.quizStreak}` : ""
    }</span>
        </div>

        <div class="quiz-card">
          <div class="quiz-prompt-big ${this.quizType === "kanji" ? "is-text" : ""}">${escapeHtml(q.promptBig)}</div>
          <div class="quiz-prompt-sub">${escapeHtml(q.promptSub)}</div>

          <div class="quiz-options">
            ${q.options
              .map(
                (opt, i) => `
              <button class="quiz-opt-btn ${opt.isKanji ? "is-kanji" : ""}" data-opt-idx="${i}">
                <span class="quiz-opt-main">${escapeHtml(opt.label)}</span>
                ${opt.sub ? `<span class="quiz-opt-sub">${escapeHtml(opt.sub)}</span>` : ""}
              </button>
            `
              )
              .join("")}
          </div>

          <div id="quiz-next-wrap" class="quiz-next-wrap hidden">
            <span id="quiz-result-msg"></span>
            <button id="btn-quiz-next" class="btn-primary">Câu tiếp theo →</button>
          </div>
        </div>
      </div>
    `;
  }

  bindRootEvents(filtered) {
    // Search input (keep focus & cursor position)
    const searchInput = this.root.querySelector("#kanji-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        this.searchQuery = e.target.value;
        this.fcDeck = [];
        this.quizItems = [];
        this.render();
        const nextInp = this.root.querySelector("#kanji-search-input");
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(pos, pos);
        }
      });
    }

    // Lesson pills
    this.root.querySelectorAll("[data-k-lesson]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = btn.dataset.kLesson;
        this.lessonFilter = /^\d+$/.test(raw) ? Number(raw) : raw;
        this.searchQuery = "";
        this.fcDeck = [];
        this.quizItems = [];
        this.render();
      });
    });

    // Submodes
    this.root.querySelectorAll("[data-k-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.subMode = btn.dataset.kMode;
        if (this.subMode === "flashcard") this.buildFlashcardDeck(false);
        if (this.subMode === "quiz") this.startQuiz();
        this.render();
      });
    });

    // Speak buttons anywhere
    this.root.querySelectorAll(".kanji-speak-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakJa(btn.dataset.speak);
      });
    });

    // Study mode events
    this.root.querySelectorAll("[data-select-kanji]").forEach((tile) => {
      tile.addEventListener("click", () => {
        this.selectedKanji = tile.dataset.selectKanji;
        this.render();
      });
    });

    this.root.querySelectorAll("[data-canvas-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.canvasMode = btn.dataset.canvasMode;
        this.render();
      });
    });

    this.root.querySelector("#btn-k-star")?.addEventListener("click", () => this.toggleStarred(this.selectedKanji));
    this.root.querySelector("#btn-k-master")?.addEventListener("click", () => this.toggleMastered(this.selectedKanji));

    this.root.querySelector("#btn-k-animate")?.addEventListener("click", () => {
      const svg = this.root.querySelector(".kanjivg-svg");
      this.animateKanjiSvg(svg);
    });

    this.root.querySelector("#btn-k-ghost")?.addEventListener("click", () => {
      this.showGhostTrace = !this.showGhostTrace;
      this.root.querySelector("#kanji-draw-ghost")?.classList.toggle("hidden", !this.showGhostTrace);
      const b = this.root.querySelector("#btn-k-ghost");
      if (b) b.textContent = this.showGhostTrace ? "👁️ Ẩn chữ mờ" : "👁️ Hiện chữ mờ";
    });

    this.root.querySelector("#btn-k-undo")?.addEventListener("click", () => {
      this.mainStrokes.list.pop();
      this.mainCanvasCtrl?.redraw();
    });

    this.root.querySelector("#btn-k-clear")?.addEventListener("click", () => {
      this.mainStrokes.list = [];
      this.mainCanvasCtrl?.redraw();
    });

    this.root.querySelector("#btn-k-clear-strip")?.addEventListener("click", () => {
      for (const s of this.stripControllers) {
        s.ref.list = [];
        s.ctrl.redraw();
      }
    });

    this.root.querySelector("#btn-k-prev")?.addEventListener("click", () => {
      const i = filtered.findIndex((k) => k.kanji === this.selectedKanji);
      if (i > 0) {
        this.selectedKanji = filtered[i - 1].kanji;
        this.render();
      }
    });

    this.root.querySelector("#btn-k-next")?.addEventListener("click", () => {
      const i = filtered.findIndex((k) => k.kanji === this.selectedKanji);
      if (i >= 0 && i < filtered.length - 1) {
        this.selectedKanji = filtered[i + 1].kanji;
        this.render();
      }
    });

    // Flashcard events
    this.root.querySelector("#fc-card")?.addEventListener("click", (e) => {
      if (e.target.closest(".kanji-speak-btn")) return;
      this.fcFlipped = !this.fcFlipped;
      this.root.querySelector("#fc-card")?.classList.toggle("flipped", this.fcFlipped);
    });
    this.root.querySelector("#btn-fc-hint")?.addEventListener("click", () => {
      this.fcShowHint = !this.fcShowHint;
      this.render();
    });
    this.root.querySelector("#btn-fc-shuffle")?.addEventListener("click", () => {
      this.buildFlashcardDeck(true);
      this.render();
      this.showToast("🔀 Đã trộn ngẫu nhiên bộ thẻ!", 1200);
    });
    this.root.querySelector("#btn-fc-star")?.addEventListener("click", () => {
      const card = this.fcDeck[this.fcIdx];
      if (card) this.toggleStarred(card.kanji);
    });
    this.root.querySelector("#btn-fc-again")?.addEventListener("click", () => {
      const card = this.fcDeck[this.fcIdx];
      if (card && this.fcDeck.length > 1) {
        this.fcDeck.push(card);
      }
      this.fcIdx = Math.min(this.fcDeck.length - 1, this.fcIdx + 1);
      this.fcFlipped = false;
      this.render();
    });
    this.root.querySelector("#btn-fc-good")?.addEventListener("click", () => {
      const card = this.fcDeck[this.fcIdx];
      if (card) {
        this.mastered.add(card.kanji);
        saveSet(LS_MASTERED, this.mastered);
      }
      if (this.fcIdx < this.fcDeck.length - 1) {
        this.fcIdx++;
      } else {
        this.fcIdx = 0;
        this.showToast("🎉 Đã ôn hết bộ thẻ!", 1800);
      }
      this.fcFlipped = false;
      this.render();
    });

    // Quiz events
    this.root.querySelectorAll("[data-qtype]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.quizType = btn.dataset.qtype;
        this.startQuiz();
        this.render();
      });
    });

    this.root.querySelectorAll("[data-opt-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (this.quizAnswered) return;
        this.quizAnswered = true;
        const idx = Number(btn.dataset.optIdx);
        const q = this.quizItems[this.quizIdx];
        const chosen = q.options[idx];

        this.root.querySelectorAll("[data-opt-idx]").forEach((b) => {
          const i = Number(b.dataset.optIdx);
          if (q.options[i].correct) b.classList.add("correct");
          else if (i === idx) b.classList.add("wrong");
          b.disabled = true;
        });

        const msgEl = this.root.querySelector("#quiz-result-msg");
        if (chosen.correct) {
          this.quizScore++;
          this.quizStreak++;
          if (msgEl) msgEl.textContent = "✅ Chính xác!";
        } else {
          this.quizStreak = 0;
          if (!this.quizMissed.includes(q.kanji)) this.quizMissed.push(q.kanji);
          if (msgEl) msgEl.textContent = `❌ Đáp án đúng: ${q.answerLabel}`;
        }
        this.root.querySelector("#quiz-next-wrap")?.classList.remove("hidden");
      });
    });

    this.root.querySelector("#btn-quiz-next")?.addEventListener("click", () => {
      if (this.quizIdx < this.quizItems.length - 1) {
        this.quizIdx++;
        this.quizAnswered = false;
      } else {
        this.quizFinished = true;
      }
      this.render();
    });

    this.root.querySelector("#btn-quiz-restart")?.addEventListener("click", () => {
      this.startQuiz();
      this.render();
    });

    this.root.querySelector("#btn-quiz-star-missed")?.addEventListener("click", () => {
      this.quizMissed.forEach((k) => this.starred.add(k));
      saveSet(LS_STARRED, this.starred);
      this.showToast(`⭐ Đã lưu ${this.quizMissed.length} chữ cần ôn!`, 1600);
      this.render();
    });

    this.root.querySelectorAll("[data-jump-kanji]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.selectedKanji = btn.dataset.jumpKanji;
        this.subMode = "study";
        this.lessonFilter = "all";
        this.render();
      });
    });
  }
}
