import { KANJI_DATA, KANJI_LESSONS } from "./kanjiData.js?v=12";
import { fetchKanjiVgSvg, mountGuidedStrokeWriter } from "./strokeGrader.js?v=12";
import { RADICALS_214, SOUND_SHIFT_RULES, STROKE_ORDER_RULES } from "./radicalsData.js?v=21";

const LS_STAGES = "shadowtube_kanji_stages_v1";
const LS_MASTERED_LEGACY = "shadowtube_kanji_mastered_v1";
const LS_STARRED = "shadowtube_kanji_starred_v1";
const LS_STUDY_SECONDS = "shadowtube_kanji_study_seconds_v1";

/**
 * Mastery stage definitions (inspired by Brain-Map Kanji progression):
 *  0: Chưa học
 * -1: Bị sai, cần ôn lại
 *  1: Đã học thẻ, chờ kiểm tra Cấp 1
 *  2: Đạt Cấp 1 — Thuộc mặt chữ & Hán Việt
 *  3: Đạt Cấp 2 — Thuộc từ ghép & cách đọc
 *  4: Đạt Cấp 3 — Viết đúng nét & thứ tự
 *  5: Đạt Cấp 4 — Thành thạo toàn diện (Vàng óng)
 */
export const STAGE_META = {
  0: { key: "unseen", short: "Chưa học", label: "Chưa học", cls: "st-unseen" },
  [-1]: { key: "wrong", short: "Cần ôn lại", label: "Bị sai, phải học lại", cls: "st-wrong" },
  1: { key: "learning", short: "Chờ thi C1", label: "Đã học, chờ kiểm tra", cls: "st-learning" },
  2: { key: "lv1", short: "Cấp 1 · Mặt chữ", label: "Cấp 1: Thuộc mặt chữ", cls: "st-lv1" },
  3: { key: "lv2", short: "Cấp 2 · Từ ghép", label: "Cấp 2: Thuộc từ ghép", cls: "st-lv2" },
  4: { key: "lv3", short: "Cấp 3 · Viết nét", label: "Cấp 3: Viết đúng nét", cls: "st-lv3" },
  5: { key: "lv4", short: "Cấp 4 · Thành thạo", label: "Cấp 4: Thành thạo", cls: "st-lv4" },
};

const LEVEL_INFO = {
  1: {
    level: 1,
    targetStage: 2,
    badge: "Cấp độ 1",
    title: "Thuộc mặt chữ & Hán Việt",
    desc: "Nhận diện 2 chiều Kanji ↔ Âm Hán Việt & nghĩa chính. Vượt qua để lên mốc Xanh lá.",
    colorCls: "lv-card-1",
    icon: "🟢",
  },
  2: {
    level: 2,
    targetStage: 3,
    badge: "Cấp độ 2",
    title: "Thuộc từ ghép & cách đọc",
    desc: "Luyện đọc & hiểu các từ ghép thực tế đi kèm (花火, 火曜日, 一生懸命...). Vượt qua để lên mốc Xanh dương.",
    colorCls: "lv-card-2",
    icon: "🔵",
  },
  3: {
    level: 3,
    targetStage: 4,
    badge: "Cấp độ 3",
    title: "Viết đúng nét & thứ tự",
    desc: "Viết từng nét bằng Apple Pencil / ngón tay / chuột, chấm điểm tự động theo nét chuẩn KanjiVG. Vượt qua để lên mốc Tím.",
    colorCls: "lv-card-3",
    icon: "🟣",
  },
  4: {
    level: 4,
    targetStage: 5,
    badge: "Cấp độ 4",
    title: "Phản xạ tổng hợp (Thành thạo)",
    desc: "Nghe phát âm 🔊 + gõ cách đọc Hiragana chuẩn không cần gợi ý. Hoàn thành để đạt huy hiệu Vàng óng 🏆.",
    colorCls: "lv-card-4",
    icon: "🟡",
  },
};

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

function normalizeKana(str) {
  return String(str || "")
    .normalize("NFKC")
    .replace(/[\s・～〜\-/]+/g, "")
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .trim();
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
    // Ignore speech synthesis errors
  }
}

function formatStudyDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} giờ ${m} phút`;
  if (m > 0) return `${m} phút`;
  return `${s} giây`;
}

function loadStages() {
  let map = {};
  try {
    const raw = localStorage.getItem(LS_STAGES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") map = parsed;
    }
  } catch {
    map = {};
  }
  // Migrate legacy mastered Set cleanly on first run
  try {
    const legacyRaw = localStorage.getItem(LS_MASTERED_LEGACY);
    if (legacyRaw) {
      const arr = JSON.parse(legacyRaw);
      if (Array.isArray(arr)) {
        let changed = false;
        for (const ch of arr) {
          if (map[ch] === undefined) {
            map[ch] = 2; // Level 1 passed
            changed = true;
          }
        }
        if (changed) saveStages(map);
      }
    }
  } catch {
    // Ignore migration errors
  }
  return map;
}

function saveStages(map) {
  try {
    localStorage.setItem(LS_STAGES, JSON.stringify(map));
  } catch {
    // Ignore quota errors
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

function attachDrawingCanvas(canvas, strokesRef) {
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
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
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

    this.stages = loadStages(); // { "一": 0|-1|1|2|3|4|5 }
    this.starred = loadSet(LS_STARRED);
    this.studySeconds = Number(localStorage.getItem(LS_STUDY_SECONDS) || 0);
    this.studyTimer = null;

    this.lessonFilter = 1; // 1..14 | 'all' | 'starred'
    this.stageFilter = "all"; // 'all' | 0 | -1 | 1 | 2 | 3 | 4 | 5
    this.searchQuery = "";

    this.subMode = "roadmap"; // 'roadmap' | 'study' | 'practice' | 'flashcard'
    this.selectedKanji = KANJI_DATA[0].kanji;
    this.canvasMode = "stroke"; // 'stroke' | 'draw'
    this.showGhostTrace = true;
    this.animTimer = null;

    this.mainStrokes = { list: [] };
    this.mainCanvasCtrl = null;
    this.stripControllers = [];

    // Active Level Practice Session (Levels 1..4)
    this.session = null;
    this.activeGrader = null;

    // Flashcard state
    this.fcDeck = [];
    this.fcIdx = 0;
    this.fcFlipped = false;
    this.fcShowHint = false;

    // 214 Radicals state (NhaiKanji-inspired)
    this.radSubTab = "grid"; // 'grid' | 'flashcard' | 'rules'
    this.radStrokeFilter = "all"; // 'all' | 1..10
    this.radSearch = "";
    this.radSelectedNum = 1;
    this.radFcIdx = 0;
    this.radFcFlipped = false;
    this.radFcDeck = [...RADICALS_214];

    // A4 Printable Kanji Worksheet Builder state
    this.a4Scope = "lesson-1"; // 'lesson-1'..'lesson-14' | 'starred' | 'wrong' | 'custom'
    this.a4CustomText = "一二三四五六七八九十日月火水木金土";
    this.a4TraceCount = 3;
    this.a4Cols = 8;

    this.initialized = false;
  }

  init() {
    this.startStudyClock();
    if (this.initialized) {
      this.render();
      return;
    }
    this.initialized = true;
    this.render();
  }

  pauseClock() {
    clearInterval(this.studyTimer);
    this.studyTimer = null;
  }

  startStudyClock() {
    if (this.studyTimer) return;
    this.studyTimer = setInterval(() => {
      if (document.hidden || this.root.classList.contains("hidden")) return;
      this.studySeconds += 5;
      try {
        localStorage.setItem(LS_STUDY_SECONDS, String(this.studySeconds));
      } catch {
        // Ignore storage error
      }
      const el = this.root.querySelector("#kanji-study-time-val");
      if (el) el.textContent = formatStudyDuration(this.studySeconds);
    }, 5000);
  }

  getStage(kanji) {
    const v = this.stages[kanji];
    return v === undefined ? 0 : Number(v);
  }

  setStage(kanji, newStage) {
    this.stages[kanji] = newStage;
    saveStages(this.stages);
  }

  promoteStage(kanji, targetStage) {
    const cur = this.getStage(kanji);
    const next = cur < targetStage ? targetStage : cur;
    this.setStage(kanji, next);
    return next > cur;
  }

  getStageCounts(list = KANJI_DATA) {
    const counts = { 0: 0, [-1]: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const k of list) {
      const st = this.getStage(k.kanji);
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }

  getScopeList() {
    let list = KANJI_DATA;
    if (typeof this.lessonFilter === "number") {
      list = list.filter((k) => k.lesson === this.lessonFilter);
    } else if (this.lessonFilter === "starred") {
      list = list.filter((k) => this.starred.has(k.kanji));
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

  getFilteredList() {
    let list = this.getScopeList();
    if (this.stageFilter !== "all") {
      list = list.filter((k) => this.getStage(k.kanji) === Number(this.stageFilter));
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
    return KANJI_DATA[0];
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

  // ==================== LEVEL PRACTICE ENGINE (CẤP 1 -> CẤP 4) ====================
  startLevelSession(level, onlyWrong = false) {
    const scope = this.getScopeList();
    let candidates = onlyWrong
      ? KANJI_DATA.filter((k) => this.getStage(k.kanji) === -1)
      : scope;

    if (!candidates.length) {
      this.showToast("Không có chữ nào phù hợp trong mục đang chọn!", 2000);
      return;
    }

    const targetStage = LEVEL_INFO[level].targetStage;
    // Prioritize Kanji that haven't reached this level yet (or were marked wrong!)
    const prioritized = [...candidates].sort((a, b) => {
      const sa = this.getStage(a.kanji);
      const sb = this.getStage(b.kanji);
      const pa = sa === -1 ? 0 : sa < targetStage ? 1 : 2;
      const pb = sb === -1 ? 0 : sb < targetStage ? 1 : 2;
      if (pa !== pb) return pa - pb;
      return Math.random() - 0.5;
    });

    const maxCount = level === 3 ? 6 : 10;
    const picked = prioritized.slice(0, Math.min(maxCount, prioritized.length));
    const distractorPool = scope.length >= 4 ? scope : KANJI_DATA;

    const questions = picked.map((item, qNum) => this._buildLevelQuestion(item, level, distractorPool, qNum));

    this.session = {
      level,
      onlyWrong,
      questions,
      idx: 0,
      correctCount: 0,
      streak: 0,
      promoted: [],
      demoted: [],
      answered: false,
      lastCorrect: false,
      lastMessage: "",
      finished: false,
      lv3GuideVisible: true,
      lv3StrokeText: "",
      lv3Mistakes: 0,
      lv4InputMode: "type", // 'type' | 'choice'
    };

    this.subMode = "practice";
    this.render();
  }

  _buildLevelQuestion(item, level, pool, qNum) {
    const distractors = [...pool]
      .filter((x) => x.kanji !== item.kanji)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    const ex = item.examples[Math.floor(Math.random() * item.examples.length)] || {
      word: item.kanji,
      reading: item.kun !== "—" ? item.kun : item.on,
      meaning: item.hanViet,
    };

    if (level === 1) {
      // Alternate Kanji -> HanViet/Meaning AND HanViet/Meaning -> Kanji
      const reverse = qNum % 2 === 1;
      const summaryMeaning = item.examples
        .slice(0, 2)
        .map((e) => e.meaning)
        .join(", ");

      if (reverse) {
        const options = [
          { label: item.kanji, sub: "", correct: true, isKanji: true },
          ...distractors.map((d) => ({ label: d.kanji, sub: "", correct: false, isKanji: true })),
        ].sort(() => Math.random() - 0.5);
        return {
          kind: "mcq",
          item,
          tag: "Cấp 1 · Chọn mặt chữ",
          promptBig: item.hanViet,
          promptIsText: true,
          promptSub: `Nghĩa: ${summaryMeaning}`,
          options,
          answerDisplay: `${item.kanji} (${item.hanViet})`,
        };
      }

      const options = [
        { label: item.hanViet, sub: summaryMeaning, correct: true },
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
        kind: "mcq",
        item,
        tag: "Cấp 1 · Nhận diện Hán Việt",
        promptBig: item.kanji,
        promptSub: `訓: ${item.kun}  ·  音: ${item.on}`,
        options,
        answerDisplay: `${item.hanViet} (${summaryMeaning})`,
      };
    }

    if (level === 2) {
      // Compound words & readings
      const reverse = qNum % 2 === 1;
      if (reverse) {
        const options = [
          { label: ex.word, sub: ex.reading, correct: true, isWord: true },
          ...distractors.map((d) => {
            const de = d.examples[0] || { word: d.kanji, reading: d.kun };
            return { label: de.word, sub: de.reading, correct: false, isWord: true };
          }),
        ].sort(() => Math.random() - 0.5);
        return {
          kind: "mcq",
          item,
          ex,
          tag: "Cấp 2 · Ghép từ theo nghĩa",
          promptBig: ex.meaning,
          promptIsText: true,
          promptSub: `Chứa chữ ${item.kanji} (${item.hanViet})`,
          speakWord: ex.word,
          options,
          answerDisplay: `${ex.word} (${ex.reading})`,
        };
      }

      const options = [
        { label: ex.reading, sub: ex.meaning, correct: true },
        ...distractors.map((d) => {
          const de = d.examples[0] || { word: d.kanji, reading: d.kun, meaning: d.hanViet };
          return { label: de.reading, sub: de.meaning, correct: false };
        }),
      ].sort(() => Math.random() - 0.5);
      return {
        kind: "mcq",
        item,
        ex,
        tag: "Cấp 2 · Đọc từ ghép đi kèm",
        promptBig: ex.word,
        promptSub: `Nghĩa: ${ex.meaning} · Hán Việt: ${item.hanViet}`,
        speakWord: ex.word,
        options,
        answerDisplay: `${ex.reading} — ${ex.meaning}`,
      };
    }

    if (level === 3) {
      return {
        kind: "write",
        item,
        ex,
        tag: "Cấp 3 · Viết đúng nét & thứ tự",
        answerDisplay: `${item.kanji} (${item.hanViet})`,
      };
    }

    // Level 4: Boss Mastery — Audio + Type Hiragana (or quick choice toggle)
    const options = [
      { label: ex.reading, sub: `${ex.word} · ${item.hanViet}`, correct: true },
      ...distractors.map((d) => {
        const de = d.examples[0] || { word: d.kanji, reading: d.kun };
        return { label: de.reading, sub: `${de.word} · ${d.hanViet}`, correct: false };
      }),
    ].sort(() => Math.random() - 0.5);

    const acceptedReadings = ex.reading
      .split("/")
      .map((r) => normalizeKana(r))
      .filter(Boolean);

    return {
      kind: "boss",
      item,
      ex,
      tag: "Cấp 4 · Phản xạ tổng hợp (Thành thạo)",
      speakWord: ex.word,
      acceptedReadings,
      options,
      answerDisplay: `${ex.word} (${ex.reading}) — ${ex.meaning}`,
    };
  }

  recordSessionVerdict(kanji, isCorrect, message) {
    const s = this.session;
    if (!s || s.answered) return;
    s.answered = true;
    s.lastCorrect = isCorrect;
    s.lastMessage = message;

    const targetStage = LEVEL_INFO[s.level].targetStage;
    if (isCorrect) {
      s.correctCount++;
      s.streak++;
      const leveledUp = this.promoteStage(kanji, targetStage);
      if (leveledUp && !s.promoted.includes(kanji)) {
        s.promoted.push(kanji);
      }
    } else {
      s.streak = 0;
      this.setStage(kanji, -1);
      if (!s.demoted.includes(kanji)) {
        s.demoted.push(kanji);
      }
    }
  }

  buildFlashcardDeck(shuffle = false) {
    const filtered = this.getFilteredList();
    this.fcDeck = [...(filtered.length ? filtered : this.getScopeList())];
    if (shuffle) {
      for (let i = this.fcDeck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.fcDeck[i], this.fcDeck[j]] = [this.fcDeck[j], this.fcDeck[i]];
      }
    }
    this.fcIdx = 0;
    this.fcFlipped = false;
  }

  // ==================== RENDERING ====================
  render() {
    clearInterval(this.animTimer);
    this.activeGrader = null;

    const countsAll = this.getStageCounts(KANJI_DATA);
    const total = KANJI_DATA.length;
    const passedAtLeastLv1 = countsAll[2] + countsAll[3] + countsAll[4] + countsAll[5];
    const pct = Math.round((passedAtLeastLv1 / total) * 100);
    const scopeList = this.getScopeList();
    const filtered = this.getFilteredList();

    const lessonPillsHtml = [
      { key: "all", label: `Tất cả (${total})` },
      { key: "starred", label: `⭐ Sao (${this.starred.size})` },
      ...KANJI_LESSONS.map((l) => {
        const items = KANJI_DATA.filter((k) => k.lesson === l.id);
        const done = items.filter((k) => this.getStage(k.kanji) >= 2).length;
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
    if (this.subMode === "roadmap") {
      bodyHtml = this.renderRoadmapMode(countsAll, scopeList, filtered);
    } else if (this.subMode === "study") {
      bodyHtml = this.renderStudyMode(filtered.length ? filtered : scopeList);
    } else if (this.subMode === "practice") {
      bodyHtml = this.renderPracticeMode();
    } else if (this.subMode === "radicals") {
      bodyHtml = this.renderRadicalsMode();
    } else if (this.subMode === "a4") {
      bodyHtml = this.renderA4BuilderMode();
    } else {
      bodyHtml = this.renderFlashcardMode(filtered);
    }

    const activeLessonObj =
      typeof this.lessonFilter === "number"
        ? KANJI_LESSONS.find((l) => l.id === this.lessonFilter)
        : null;

    this.root.innerHTML = `
      <div class="kanji-header-card">
        <div class="kanji-header-top">
          <div>
            <h1 class="kanji-main-title">Học Chữ Hán N5 theo Cấp độ (Bài 1 – 14)</h1>
            <p class="kanji-main-sub">
              ${
                activeLessonObj && !this.searchQuery.trim()
                  ? `${activeLessonObj.title}: ${activeLessonObj.subtitle} · `
                  : ""
              }Đã đạt từ Cấp 1: <strong>${passedAtLeastLv1} / ${total}</strong> chữ (${pct}%) · Thành thạo Cấp 4: <strong>${countsAll[5]}</strong>
            </p>
          </div>

          <div class="kanji-mode-tabs" role="tablist">
            <button class="mode-tab ${this.subMode === "roadmap" ? "active" : ""}" data-k-mode="roadmap">🧠 Lộ trình</button>
            <button class="mode-tab ${this.subMode === "study" ? "active" : ""}" data-k-mode="study">📖 Học &amp; Viết</button>
            <button class="mode-tab ${this.subMode === "practice" ? "active" : ""}" data-k-mode="practice">🚀 Luyện thi</button>
            <button class="mode-tab ${this.subMode === "flashcard" ? "active" : ""}" data-k-mode="flashcard">🃏 Flashcard</button>
            <button class="mode-tab ${this.subMode === "radicals" ? "active" : ""}" data-k-mode="radicals">📚 214 Bộ thủ</button>
            <button class="mode-tab ${this.subMode === "a4" ? "active" : ""}" data-k-mode="a4">🖨️ Tạo tờ A4</button>
          </div>
        </div>

        <div class="kanji-progress-bar">
          <div class="kanji-progress-fill" style="width:${pct}%"></div>
        </div>

        ${
          this.subMode === "radicals" || this.subMode === "a4"
            ? ""
            : `
        <div class="kanji-filter-row">
          <input
            id="kanji-search-input"
            type="search"
            class="kanji-search-input"
            placeholder="Tìm Kanji, Hán Việt (vd: hỏa, điện), cách đọc hoặc nghĩa..."
            value="${escapeHtml(this.searchQuery)}"
          />
          <div class="kanji-lesson-strip">${lessonPillsHtml}</div>
        </div>`
        }
      </div>

      ${bodyHtml}
    `;

    this.bindRootEvents(filtered.length ? filtered : scopeList);

    if (this.subMode === "study") {
      const item = this.getSelectedItem(filtered.length ? filtered : scopeList);
      if (item) this.hydrateStudyInteractive(item);
    } else if (this.subMode === "practice" && this.session && !this.session.finished) {
      const q = this.session.questions[this.session.idx];
      if (q?.kind === "write") {
        this.hydrateLevel3Grader(q);
      } else if (q?.kind === "boss" && this.session.lv4InputMode === "type") {
        setTimeout(() => this.root.querySelector("#lv4-kana-input")?.focus(), 40);
      }
    }
  }

  renderRoadmapMode(countsAll, scopeList, filtered) {
    const scopeCounts = this.getStageCounts(scopeList);
    const passedTotal = countsAll[2] + countsAll[3] + countsAll[4] + countsAll[5];
    const wrongTotal = countsAll[-1];

    const legendStages = [0, -1, 1, 2, 3, 4, 5];
    const legendHtml = legendStages
      .map((st) => {
        const meta = STAGE_META[st];
        const active = String(this.stageFilter) === String(st);
        return `
          <button class="stage-legend-item ${active ? "active" : ""}" data-stage-filter="${st}">
            <span class="stage-legend-count">${countsAll[st]}</span>
            <span class="stage-swatch ${meta.cls}">${st === 1 ? "人" : st === 5 ? "★" : ""}</span>
            <span class="stage-legend-label">${escapeHtml(meta.label)}</span>
          </button>
        `;
      })
      .join("");

    const levelCardsHtml = [1, 2, 3, 4]
      .map((lv) => {
        const info = LEVEL_INFO[lv];
        const reached = scopeList.filter((k) => this.getStage(k.kanji) >= info.targetStage).length;
        const pct = scopeList.length ? Math.round((reached / scopeList.length) * 100) : 0;
        return `
          <div class="level-launch-card ${info.colorCls}">
            <div class="lv-card-head">
              <span class="lv-pill">${info.icon} ${info.badge}</span>
              <span class="lv-ratio">${reached} / ${scopeList.length} chữ (${pct}%)</span>
            </div>
            <h3 class="lv-title">${escapeHtml(info.title)}</h3>
            <p class="lv-desc">${escapeHtml(info.desc)}</p>
            <div class="lv-mini-bar"><div style="width:${pct}%"></div></div>
            <button class="btn-primary lv-start-btn" data-start-level="${lv}">Bắt đầu ${info.badge} →</button>
          </div>
        `;
      })
      .join("");

    const tilesHtml = filtered.length
      ? filtered
          .map((k) => {
            const st = this.getStage(k.kanji);
            const meta = STAGE_META[st];
            const starred = this.starred.has(k.kanji);
            return `
              <button class="kanji-stage-tile ${meta.cls}" data-jump-study="${escapeHtml(k.kanji)}" title="${escapeHtml(
              `${k.kanji} (${k.hanViet}) — ${meta.label}`
            )}">
                <span class="kst-group">${escapeHtml(k.group)}</span>
                ${starred ? `<span class="kst-star">★</span>` : ""}
                <span class="kst-char">${escapeHtml(k.kanji)}</span>
                <span class="kst-hv">${escapeHtml(k.hanViet.split(" ")[0])}</span>
              </button>
            `;
          })
          .join("")
      : `<div class="transcript-empty" style="grid-column:1/-1;">Không có chữ Kanji nào ở trạng thái này trong bài đang chọn. <button class="mini-pill-btn" data-stage-filter="all" style="margin-left:8px;">Xem tất cả trạng thái</button></div>`;

    return `
      <div class="roadmap-grid">
        <!-- Left: Brain Memory Map Card (inspired by reference screenshot) -->
        <section class="brain-card">
          <div class="brain-hero">
            <svg class="brain-svg" viewBox="0 0 360 250" aria-label="Bản đồ trí nhớ Kanji">
              <defs>
                <linearGradient id="gradGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#fde047" />
                  <stop offset="100%" stop-color="#d97706" />
                </linearGradient>
                <linearGradient id="gradRed" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#f87171" />
                  <stop offset="100%" stop-color="#dc2626" />
                </linearGradient>
                <linearGradient id="gradGreen" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#4ade80" />
                  <stop offset="100%" stop-color="#16a34a" />
                </linearGradient>
                <linearGradient id="gradBlue" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#60a5fa" />
                  <stop offset="100%" stop-color="#2563eb" />
                </linearGradient>
                <linearGradient id="gradPurple" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#a78bfa" />
                  <stop offset="100%" stop-color="#7c3aed" />
                </linearGradient>
              </defs>
              <!-- Head & Brain Silhouette -->
              <path class="brain-head-outline" d="M84 236 C82 198, 62 182, 54 156 C44 126, 48 82, 76 52 C110 16, 178 10, 232 24 C284 38, 314 78, 308 130 C303 172, 272 198, 256 236 Z" />

              <!-- Lobe -1: Bị sai (Red outline - Frontal left) -->
              <g class="brain-lobe" data-stage-filter="-1">
                <path d="M78 112 C74 84, 96 60, 128 58 C142 58, 146 78, 138 104 C132 122, 114 134, 92 134 C82 134, 80 124, 78 112 Z" fill="rgba(239,68,68,0.12)" stroke="#ef4444" stroke-width="3.2" />
                <text x="108" y="102" class="brain-count">${countsAll[-1]}</text>
              </g>

              <!-- Lobe 1: Đã học, chờ thi C1 (Red filled - Lower frontal) -->
              <g class="brain-lobe" data-stage-filter="1">
                <path d="M96 142 C116 138, 144 136, 162 146 C174 152, 174 170, 152 174 C122 178, 92 170, 88 156 C86 148, 90 144, 96 142 Z" fill="url(#gradRed)" />
                <text x="130" y="162" class="brain-count brain-count-light">${countsAll[1]}</text>
              </g>

              <!-- Lobe 2: Cấp 1 - Mặt chữ (Green - Top-mid) -->
              <g class="brain-lobe" data-stage-filter="2">
                <path d="M142 56 C158 34, 198 32, 214 52 C222 64, 212 96, 194 114 C176 128, 150 126, 144 106 C138 86, 136 66, 142 56 Z" fill="url(#gradGreen)" />
                <text x="178" y="88" class="brain-count brain-count-light">${countsAll[2]}</text>
              </g>

              <!-- Lobe 3: Cấp 2 - Từ ghép (Blue - Center right) -->
              <g class="brain-lobe" data-stage-filter="3">
                <path d="M218 58 C246 44, 276 58, 280 86 C284 106, 266 124, 236 122 C214 120, 204 104, 208 82 C210 70, 214 62, 218 58 Z" fill="url(#gradBlue)" />
                <text x="244" y="96" class="brain-count brain-count-light">${countsAll[3]}</text>
              </g>

              <!-- Lobe 4: Cấp 3 - Viết nét (Purple - Mid lower) -->
              <g class="brain-lobe" data-stage-filter="4">
                <path d="M162 132 C182 124, 216 126, 232 140 C244 150, 234 168, 208 170 C184 172, 166 164, 158 150 C154 142, 156 134, 162 132 Z" fill="url(#gradPurple)" />
                <text x="196" y="156" class="brain-count brain-count-light">${countsAll[4]}</text>
              </g>

              <!-- Lobe 5: Cấp 4 - Thành thạo (Gold - Rear upper) -->
              <g class="brain-lobe" data-stage-filter="5">
                <path d="M242 132 C266 124, 292 128, 294 152 C296 172, 278 186, 254 182 C238 178, 232 162, 236 144 C238 136, 240 134, 242 132 Z" fill="url(#gradGold)" />
                <text x="264" y="162" class="brain-count brain-count-light">${countsAll[5]}</text>
              </g>

              <!-- Lobe 0: Chưa học (Grey - Cerebellum bottom) -->
              <g class="brain-lobe" data-stage-filter="0">
                <path d="M180 182 C202 178, 238 180, 248 194 C256 206, 244 218, 216 218 C188 218, 170 208, 172 194 C174 186, 176 184, 180 182 Z" fill="#94a3b8" />
                <text x="210" y="206" class="brain-count brain-count-light">${countsAll[0]}</text>
              </g>

              <text x="180" y="244" text-anchor="middle" class="brain-title-text">BẢN ĐỒ KANJI N5</text>
            </svg>
          </div>

          <div class="stage-legend-grid">${legendHtml}</div>

          <div class="brain-stats-footer">
            <div class="brain-stat-box">
              <span class="bs-label">Tổng thời gian học</span>
              <strong id="kanji-study-time-val" class="bs-value">${formatStudyDuration(this.studySeconds)}</strong>
            </div>
            <div class="brain-stat-box">
              <span class="bs-label">Đã đạt từ Cấp 1 trở lên</span>
              <strong class="bs-value">${passedTotal} / ${KANJI_DATA.length} chữ</strong>
            </div>
          </div>
        </section>

        <!-- Right: 4-Level Launchpad -->
        <section class="levels-column">
          <div class="levels-quick-bar">
            <button id="btn-quick-study-lesson" class="btn-secondary">📖 Học thẻ mới (${scopeCounts[0]} chưa học)</button>
            ${
              wrongTotal > 0
                ? `<button id="btn-review-wrong" class="btn-danger-soft">⚠️ Ôn ngay ${wrongTotal} chữ bị sai</button>`
                : ""
            }
          </div>
          <div class="levels-grid">${levelCardsHtml}</div>
        </section>
      </div>

      <!-- Color-Coded Matrix of Kanji in current Lesson / Filter -->
      <section class="kanji-matrix-card">
        <div class="kanji-matrix-head">
          <div>
            <strong>Bảng chữ Hán (${filtered.length} chữ)</strong>
            ${
              this.stageFilter !== "all"
                ? `<span class="matrix-filter-tag">${escapeHtml(STAGE_META[this.stageFilter]?.label || "")} <button data-stage-filter="all">×</button></span>`
                : ""
            }
          </div>
          <span class="kanji-main-sub">Bấm vào bất kỳ chữ nào để xem chi tiết &amp; tập viết</span>
        </div>
        <div class="kanji-stage-matrix">${tilesHtml}</div>
      </section>
    `;
  }

  // ==================== PRACTICE ARENA (LEVELS 1, 2, 3, 4) ====================
  renderPracticeMode() {
    if (!this.session) {
      // If user clicked the "Luyện thi Cấp" tab directly, launch Level 1 on current lesson
      this.startLevelSession(1, false);
      return "";
    }

    const s = this.session;
    const info = LEVEL_INFO[s.level];

    if (s.finished) {
      const pct = s.questions.length ? Math.round((s.correctCount / s.questions.length) * 100) : 0;
      const promotedHtml = s.promoted.length
        ? `<div class="session-badge-row">
             <span class="session-row-label">🎉 Thăng cấp lên ${info.badge}:</span>
             <div class="quiz-missed-chips">${s.promoted
               .map((ch) => `<span class="phrase-chip st-badge-up">${escapeHtml(ch)}</span>`)
               .join("")}</div>
           </div>`
        : "";
      const demotedHtml = s.demoted.length
        ? `<div class="session-badge-row">
             <span class="session-row-label">⚠️ Rơi về mục cần ôn lại:</span>
             <div class="quiz-missed-chips">${s.demoted
               .map(
                 (ch) =>
                   `<button class="phrase-chip st-badge-down" data-jump-study="${escapeHtml(ch)}">${escapeHtml(
                     ch
                   )}</button>`
               )
               .join("")}</div>
           </div>`
        : "";

      return `
        <div class="practice-container">
          <div class="quiz-card quiz-summary">
            <span class="lv-pill">${info.icon} Hoàn thành ${info.badge}: ${escapeHtml(info.title)}</span>
            <div class="quiz-score-big">${s.correctCount} / ${s.questions.length} (${pct}%)</div>
            ${promotedHtml}
            ${demotedHtml}
            <div class="fc-actions">
              <button id="btn-back-roadmap" class="btn-ghost">← Về Bản đồ Cấp độ</button>
              <button id="btn-retry-level" class="btn-secondary">Luyện thêm ${info.badge}</button>
              ${
                s.level < 4
                  ? `<button id="btn-next-level-up" class="btn-primary">Lên luôn Cấp độ ${s.level + 1} →</button>`
                  : ""
              }
            </div>
          </div>
        </div>
      `;
    }

    const q = s.questions[s.idx];
    const progressPct = Math.round((s.idx / s.questions.length) * 100);
    const curStageMeta = STAGE_META[this.getStage(q.item.kanji)];

    let stageBody = "";
    if (q.kind === "mcq") {
      stageBody = `
        <div class="quiz-prompt-big ${q.promptIsText ? "is-text" : ""}">${escapeHtml(q.promptBig)}</div>
        <div class="quiz-prompt-sub">${escapeHtml(q.promptSub)}</div>
        ${
          q.speakWord
            ? `<button class="mini-pill-btn kanji-speak-btn" data-speak="${escapeHtml(q.speakWord)}">🔊 Nghe phát âm</button>`
            : ""
        }
        <div class="quiz-options">
          ${q.options
            .map(
              (opt, i) => `
            <button class="quiz-opt-btn ${opt.isKanji ? "is-kanji" : ""} ${opt.isWord ? "is-word" : ""}" data-sess-opt="${i}" ${
                s.answered ? "disabled" : ""
              }>
              <span class="quiz-opt-main">${escapeHtml(opt.label)}</span>
              ${opt.sub ? `<span class="quiz-opt-sub">${escapeHtml(opt.sub)}</span>` : ""}
            </button>
          `
            )
            .join("")}
        </div>
      `;
    } else if (q.kind === "write") {
      const mainMeaning = q.item.examples
        .slice(0, 3)
        .map((e) => `${e.word} (${e.meaning})`)
        .join(" · ");
      stageBody = `
        <div class="lv3-prompt-head">
          <div class="kanji-hv-ribbon">${escapeHtml(q.item.hanViet)}</div>
          <div class="lv3-readings">訓: ${escapeHtml(q.item.kun)} · 音: ${escapeHtml(q.item.on)}</div>
          <div class="lv3-meaning">${escapeHtml(mainMeaning)}</div>
        </div>

        <div class="lv3-board-wrap">
          <div class="kanji-square-box lv3-canvas-box">
            <div class="kanji-crosshair"></div>
            <div id="lv3-grader-mount" class="lv3-grader-mount"></div>
          </div>
          <div id="lv3-status-line" class="lv3-status-line">${escapeHtml(s.lv3StrokeText || "Hãy viết từng nét theo đúng thứ tự")}</div>
          <div class="kanji-canvas-tools">
            <button id="btn-lv3-guide" class="mini-pill-btn">${
              s.lv3GuideVisible ? "👁️ Ẩn nét mờ (Tự nhớ)" : "👁️ Hiện nét mờ"
            }</button>
            <button id="btn-lv3-hint" class="mini-pill-btn">💡 Gợi ý nét tiếp</button>
            <button id="btn-lv3-reset" class="mini-pill-btn">↺ Viết lại</button>
            <button id="btn-lv3-skip" class="mini-pill-btn">Chưa nhớ chữ này</button>
          </div>
        </div>
      `;
    } else if (q.kind === "boss") {
      stageBody = `
        <div class="lv4-head-tools">
          <button class="mini-pill-btn kanji-speak-btn" data-speak="${escapeHtml(q.speakWord)}">🔊 Nghe từ vựng</button>
          <button id="btn-lv4-toggle-mode" class="mini-pill-btn">${
            s.lv4InputMode === "type" ? "Chuyển sang chọn trắc nghiệm" : "Chuyển sang gõ Hiragana"
          }</button>
        </div>
        <div class="quiz-prompt-big">${escapeHtml(q.ex.word)}</div>
        <div class="quiz-prompt-sub">Nghĩa: <strong>${escapeHtml(q.ex.meaning)}</strong> · Hán Việt: ${escapeHtml(
        q.item.hanViet
      )}</div>

        ${
          s.lv4InputMode === "type"
            ? `<div class="lv4-input-row">
                 <input id="lv4-kana-input" type="text" class="dictation-input" placeholder="Gõ cách đọc Hiragana (vd: ${
                   q.ex.reading.slice(0, 1)
                 }...) rồi nhấn Enter" autocomplete="off" ${s.answered ? "disabled" : ""} />
                 <button id="btn-lv4-submit" class="btn-primary-sm" ${s.answered ? "disabled" : ""}>Kiểm tra</button>
               </div>`
            : `<div class="quiz-options">
                 ${q.options
                   .map(
                     (opt, i) => `
                   <button class="quiz-opt-btn" data-sess-opt="${i}" ${s.answered ? "disabled" : ""}>
                     <span class="quiz-opt-main">${escapeHtml(opt.label)}</span>
                     <span class="quiz-opt-sub">${escapeHtml(opt.sub)}</span>
                   </button>
                 `
                   )
                   .join("")}
               </div>`
        }
      `;
    }

    return `
      <div class="practice-container">
        <div class="practice-topbar">
          <button id="btn-back-roadmap" class="back-link">← Bản đồ Cấp độ</button>
          <span class="lv-pill">${info.icon} ${escapeHtml(q.tag)}</span>
          <span class="dictation-stats">Câu ${s.idx + 1}/${s.questions.length} · Điểm: ${s.correctCount}${
      s.streak >= 2 ? ` · 🔥 ${s.streak}` : ""
    }</span>
        </div>

        <div class="kanji-progress-bar"><div class="kanji-progress-fill" style="width:${progressPct}%"></div></div>

        <div class="quiz-card">
          <div class="practice-card-meta">
            <span class="stage-inline-pill ${curStageMeta.cls}">${escapeHtml(curStageMeta.short)}</span>
            <span class="kanji-lesson-badge">Bài ${q.item.lesson} · ${escapeHtml(q.item.group)}</span>
          </div>

          ${stageBody}

          <div id="sess-next-wrap" class="quiz-next-wrap ${s.answered ? "" : "hidden"}">
            <span id="sess-result-msg" class="${s.lastCorrect ? "msg-ok" : "msg-err"}">${escapeHtml(s.lastMessage)}</span>
            <button id="btn-sess-next" class="btn-primary">${
              s.idx >= s.questions.length - 1 ? "Xem kết quả →" : "Câu tiếp theo →"
            }</button>
          </div>
        </div>
      </div>
    `;
  }

  async hydrateLevel3Grader(q) {
    const mount = this.root.querySelector("#lv3-grader-mount");
    const statusEl = this.root.querySelector("#lv3-status-line");
    if (!mount || !this.session) return;
    const s = this.session;

    this.activeGrader = await mountGuidedStrokeWriter(mount, q.item.kanji, {
      showGuide: s.lv3GuideVisible,
      onProgress: (done, total) => {
        if (statusEl) {
          statusEl.className = "lv3-status-line";
          statusEl.textContent =
            done >= total
              ? `🎉 Hoàn thành đủ ${total}/${total} nét!`
              : `Nét ${done + 1} / ${total} — Viết theo đúng thứ tự nét`;
        }
      },
      onMistake: (reason, strokeNo, mistakes) => {
        s.lv3Mistakes = mistakes;
        if (statusEl) {
          statusEl.className = "lv3-status-line err";
          statusEl.textContent = `❌ Nét ${strokeNo}: ${reason}`;
        }
      },
      onComplete: ({ mistakes, totalStrokes }) => {
        const passed = mistakes <= Math.max(3, Math.ceil(totalStrokes * 0.6));
        speakJa(q.item.examples[0]?.word || q.item.kanji);
        const msg = passed
          ? `✅ Tuyệt vời! Viết chuẩn ${totalStrokes}/${totalStrokes} nét (${mistakes} lỗi nhỏ) → Lên Cấp 3!`
          : `⚠️ Đã hoàn thành nhưng sai ${mistakes} lần — chữ này sẽ được đưa vào mục ôn lại!`;
        this.recordSessionVerdict(q.item.kanji, passed, msg);
        const wrap = this.root.querySelector("#sess-next-wrap");
        const msgEl = this.root.querySelector("#sess-result-msg");
        if (msgEl) {
          msgEl.textContent = msg;
          msgEl.className = passed ? "msg-ok" : "msg-err";
        }
        wrap?.classList.remove("hidden");
      },
    });
  }

  // ==================== STUDY CARD MODE ====================
  renderStudyMode(filtered) {
    if (!filtered.length) {
      return `<div class="transcript-empty">Không có chữ Kanji nào khớp bộ lọc hiện tại.</div>`;
    }
    const item = this.getSelectedItem(filtered);
    const curIdx = filtered.findIndex((k) => k.kanji === item.kanji);
    const curStage = this.getStage(item.kanji);
    const stageMeta = STAGE_META[curStage];
    const isStarred = this.starred.has(item.kanji);

    const gridHtml = filtered
      .map((k) => {
        const active = k.kanji === item.kanji;
        const st = this.getStage(k.kanji);
        const sm = STAGE_META[st];
        const star = this.starred.has(k.kanji);
        return `
          <button class="kanji-tile ${sm.cls} ${active ? "active" : ""}" data-select-kanji="${escapeHtml(k.kanji)}">
            <span class="kanji-tile-group">${escapeHtml(k.group)}</span>
            ${star ? `<span class="kanji-tile-star">★</span>` : ""}
            <span class="kanji-tile-char">${escapeHtml(k.kanji)}</span>
            <span class="kanji-tile-hv">${escapeHtml(k.hanViet.split(" ")[0])}</span>
            <span class="kanji-tile-dot ${sm.cls}"></span>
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
                <span class="stage-inline-pill ${stageMeta.cls}">${escapeHtml(stageMeta.short)}</span>
              </div>
              <div class="kanji-detail-actions">
                <button id="btn-k-star" class="control-pill ${isStarred ? "active" : ""}">
                  ${isStarred ? "★ Đã lưu sao" : "☆ Đánh dấu"}
                </button>
                <button id="btn-k-mark-studied" class="control-pill ${curStage >= 1 ? "active-green" : ""}">
                  ${curStage === 0 || curStage === -1 ? "✓ Đã xem (Chờ thi C1)" : `↑ ${stageMeta.short}`}
                </button>
              </div>
            </div>

            <div class="kanji-detail-body">
              <div class="kanji-left-box">
                <div class="kanji-canvas-tabs">
                  <button class="k-subtab ${this.canvasMode === "stroke" ? "active" : ""}" data-canvas-mode="stroke">▶ Thứ tự nét</button>
                  <button class="k-subtab ${this.canvasMode === "draw" ? "active" : ""}" data-canvas-mode="draw">✍️ Tập viết</button>
                </div>

                <div class="kanji-square-box">
                  <div class="kanji-crosshair"></div>
                  <div id="kanji-svg-holder" class="kanji-svg-holder ${this.canvasMode === "stroke" ? "" : "hidden"}">
                    <span class="kanji-fallback-glyph">${escapeHtml(item.kanji)}</span>
                  </div>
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

              <div class="kanji-right-box">
                <div class="kanji-ex-header">Từ vựng ghép &amp; Cách đọc</div>
                <div class="kanji-ex-list">${examplesHtml}</div>
              </div>
            </div>

            <div class="kanji-practice-strip-wrap">
              <div class="kanji-strip-head">
                <span>✍️ Ô luyện viết nối tiếp (Apple Pencil / ngón tay / chuột)</span>
                <button id="btn-k-clear-strip" class="mini-pill-btn">Xóa dòng</button>
              </div>
              <div class="kanji-practice-strip">${practiceCells}</div>
            </div>

            <div class="kanji-nav-footer">
              <button id="btn-k-prev" class="btn-secondary" ${curIdx <= 0 ? "disabled" : ""}>← Chữ trước</button>
              <button id="btn-k-test-now" class="btn-secondary" data-start-level="1">🚀 Kiểm tra Cấp 1 bài này</button>
              <button id="btn-k-next" class="btn-primary" ${curIdx >= filtered.length - 1 ? "disabled" : ""}>Chữ tiếp theo →</button>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  hydrateStudyInteractive(item) {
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

    const mainCanvas = this.root.querySelector("#kanji-main-canvas");
    if (mainCanvas) {
      this.mainStrokes = { list: [] };
      this.mainCanvasCtrl = attachDrawingCanvas(mainCanvas, this.mainStrokes);
    }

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

  // ==================== 214 RADICALS MODE (NHAI KANJI STYLE) ====================
  getFilteredRadicals() {
    const q = stripAccents(this.radSearch.trim());
    return RADICALS_214.filter((r) => {
      if (this.radStrokeFilter !== "all") {
        if (this.radStrokeFilter === 10) {
          if (r.strokes < 10) return false;
        } else if (r.strokes !== this.radStrokeFilter) {
          return false;
        }
      }
      if (!q) return true;
      const hay = stripAccents(`${r.num} ${r.radical} ${r.variants} ${r.hanViet} ${r.meaning} ${r.examples.join(" ")}`);
      return hay.includes(q);
    });
  }

  renderRadicalsMode() {
    const subTabs = `
      <div class="nhai-subbar">
        <div class="nhai-subpills">
          <button class="mini-pill-btn ${this.radSubTab === "grid" ? "active" : ""}" data-rad-tab="grid">📋 Bảng 214 Bộ thủ</button>
          <button class="mini-pill-btn ${this.radSubTab === "flashcard" ? "active" : ""}" data-rad-tab="flashcard">🃏 Flashcard Bộ thủ</button>
          <button class="mini-pill-btn ${this.radSubTab === "rules" ? "active" : ""}" data-rad-tab="rules">✍️ Quy tắc thuận bút &amp; Chuyển âm</button>
        </div>
      </div>
    `;

    if (this.radSubTab === "rules") {
      const strokeHtml = STROKE_ORDER_RULES.map(
        (r) => `
          <div class="nhai-rule-card">
            <div class="nhai-rule-num">${r.num}</div>
            <div>
              <strong>${escapeHtml(r.title)}</strong>
              <p>${escapeHtml(r.desc)}</p>
              <span class="nhai-rule-ex">Ví dụ: ${escapeHtml(r.ex)}</span>
            </div>
          </div>
        `
      ).join("");

      const soundHtml = SOUND_SHIFT_RULES.map(
        (r) => `
          <div class="nhai-sound-row">
            <div class="nsr-vn">${escapeHtml(r.vn)}</div>
            <div class="nsr-arrow">→</div>
            <div class="nsr-jp">
              <strong>${escapeHtml(r.jp)}</strong>
              <small>${escapeHtml(r.ex)}</small>
            </div>
          </div>
        `
      ).join("");

      return `
        ${subTabs}
        <div class="nhai-rules-grid">
          <section class="nhai-panel-card">
            <h2 class="nhai-section-title">✍️ 8 Quy tắc thuận bút viết Kanji chuẩn</h2>
            <div class="nhai-rule-list">${strokeHtml}</div>
          </section>
          <section class="nhai-panel-card">
            <h2 class="nhai-section-title">🔊 Quy tắc chuyển âm Hán Việt → On'yomi</h2>
            <p class="nhai-section-sub">Nắm quy luật chuyển âm giúp bạn đoán nhanh cách đọc âm On của hàng trăm chữ Hán mới.</p>
            <div class="nhai-sound-list">${soundHtml}</div>
          </section>
        </div>
      `;
    }

    if (this.radSubTab === "flashcard") {
      const deck = this.radFcDeck.length ? this.radFcDeck : RADICALS_214;
      const r = deck[this.radFcIdx % deck.length];
      return `
        ${subTabs}
        <div class="fc-container">
          <div class="fc-topbar">
            <span class="dictation-stats">Bộ thủ #${r.num} (${this.radFcIdx + 1} / ${deck.length}) · ${r.strokes} nét</span>
            <button id="btn-rad-fc-shuffle" class="mini-pill-btn">🔀 Trộn ngẫu nhiên 214 bộ</button>
          </div>
          <div id="rad-fc-card" class="fc-card ${this.radFcFlipped ? "flipped" : ""}" role="button" tabindex="0">
            <div class="fc-face fc-front">
              <span class="fc-tap-hint">Chạm vào thẻ để lật xem tên Hán Việt &amp; nghĩa</span>
              <div class="fc-big-kanji">${escapeHtml(r.radical)}</div>
              ${r.variants ? `<div class="fc-front-hv">Biến thể: ${escapeHtml(r.variants)}</div>` : ""}
            </div>
            <div class="fc-face fc-back">
              <div class="fc-back-head">
                <span class="fc-back-kanji">${escapeHtml(r.radical)}</span>
                <div>
                  <div class="kanji-hv-ribbon">Bộ ${escapeHtml(r.hanViet)} (#${r.num})</div>
                  <div class="fc-back-readings">${r.strokes} nét${r.variants ? ` · Biến thể: ${escapeHtml(r.variants)}` : ""}</div>
                </div>
              </div>
              <div class="fc-ex-box">
                <div class="fc-ex-line"><strong>Ý nghĩa:</strong> <span>${escapeHtml(r.meaning)}</span></div>
                <div class="fc-ex-line"><strong>Chữ ví dụ:</strong> <span>${escapeHtml(r.examples.join(" · "))}</span></div>
              </div>
            </div>
          </div>
          <div class="fc-actions">
            <button id="btn-rad-fc-prev" class="btn-secondary">← Bộ trước</button>
            <button id="btn-rad-fc-next" class="btn-primary">Bộ tiếp theo →</button>
          </div>
        </div>
      `;
    }

    const list = this.getFilteredRadicals();
    const selected = list.find((r) => r.num === this.radSelectedNum) || list[0] || RADICALS_214[0];
    const n5Map = new Map(KANJI_DATA.map((k) => [k.kanji, k]));

    const strokeBtns = [
      { k: "all", label: "Tất cả (214)" },
      ...Array.from({ length: 9 }, (_, i) => ({ k: i + 1, label: `${i + 1} nét` })),
      { k: 10, label: "10+ nét" },
    ]
      .map(
        (b) =>
          `<button class="kanji-lesson-pill ${String(this.radStrokeFilter) === String(b.k) ? "active" : ""}" data-rad-stroke="${b.k}">${b.label}</button>`
      )
      .join("");

    const gridHtml = list.length
      ? list
          .map(
            (r) => `
            <button class="rad-tile ${selected && r.num === selected.num ? "active" : ""}" data-rad-select="${r.num}">
              <span class="rad-num">#${r.num} · ${r.strokes}n</span>
              <span class="rad-char">${escapeHtml(r.radical)}</span>
              <span class="rad-hv">${escapeHtml(r.hanViet)}</span>
            </button>
          `
          )
          .join("")
      : `<div class="transcript-empty" style="grid-column:1/-1;">Không tìm thấy bộ thủ nào khớp từ khóa.</div>`;

    const exChips = (selected?.examples || [])
      .map((ch) => {
        const inN5 = n5Map.get(ch);
        if (inN5) {
          return `<button class="rad-ex-chip clickable" data-jump-study="${escapeHtml(ch)}" title="Bấm để mở bài học Kanji N5 của chữ ${escapeHtml(ch)}">${escapeHtml(ch)} <small>${escapeHtml(inN5.hanViet)}</small></button>`;
        }
        return `<span class="rad-ex-chip">${escapeHtml(ch)}</span>`;
      })
      .join("");

    return `
      ${subTabs}
      <div class="nhai-panel-card" style="margin-bottom:14px;">
        <div class="kanji-filter-row" style="margin-top:0;">
          <input id="rad-search-input" type="search" class="kanji-search-input" placeholder="Tìm bộ thủ theo chữ (氵, 亻), Hán Việt (thủy, nhân) hoặc nghĩa..." value="${escapeHtml(this.radSearch)}" />
          <div class="kanji-lesson-strip">${strokeBtns}</div>
        </div>
      </div>

      <div class="rad-layout">
        <div class="rad-grid-wrap">${gridHtml}</div>
        <aside class="rad-detail-card">
          <div class="rad-detail-hero">
            <div class="rad-detail-glyph">${escapeHtml(selected.radical)}</div>
            <div>
              <span class="kanji-lesson-badge">Bộ thủ #${selected.num} · ${selected.strokes} nét</span>
              <h2 class="rad-detail-title">Bộ ${escapeHtml(selected.hanViet)}</h2>
              ${selected.variants ? `<div class="rad-detail-var">Biến thể: <strong>${escapeHtml(selected.variants)}</strong></div>` : ""}
            </div>
          </div>
          <div class="rad-detail-meaning">
            <strong>Ý nghĩa:</strong> ${escapeHtml(selected.meaning)}
          </div>
          <div class="rad-detail-examples">
            <strong>Chữ Hán chứa bộ ${escapeHtml(selected.hanViet)}:</strong>
            <div class="rad-ex-list">${exChips}</div>
            <small class="rad-ex-hint">💡 Chữ có nền xanh dương nằm trong 161 Kanji N5 — bấm để học viết &amp; chiết tự ngay!</small>
          </div>
        </aside>
      </div>
    `;
  }

  // ==================== A4 PRINTABLE KANJI WORKSHEET BUILDER ====================
  getA4KanjiList() {
    const n5ByChar = new Map(KANJI_DATA.map((k) => [k.kanji, k]));
    if (this.a4Scope === "starred") {
      return KANJI_DATA.filter((k) => this.starred.has(k.kanji));
    }
    if (this.a4Scope === "wrong") {
      return KANJI_DATA.filter((k) => this.getStage(k.kanji) === -1);
    }
    if (this.a4Scope === "custom") {
      const chars = Array.from(this.a4CustomText || "").filter((c) => /[\u3040-\u30ff\u4e00-\u9faf]/.test(c));
      const unique = [];
      for (const c of chars) {
        if (!unique.includes(c)) unique.push(c);
      }
      return unique.map((ch) => {
        const hit = n5ByChar.get(ch);
        return hit || { kanji: ch, hanViet: "", on: "—", kun: "—", examples: [] };
      });
    }
    const m = /^lesson-(\d+)$/.exec(this.a4Scope);
    const lId = m ? Number(m[1]) : 1;
    return KANJI_DATA.filter((k) => k.lesson === lId);
  }

  renderA4BuilderMode() {
    const items = this.getA4KanjiList();
    const scopeOpts = [
      ...KANJI_LESSONS.map((l) => `<option value="lesson-${l.id}" ${this.a4Scope === `lesson-${l.id}` ? "selected" : ""}>${escapeHtml(l.title)} — ${escapeHtml(l.subtitle)}</option>`),
      `<option value="starred" ${this.a4Scope === "starred" ? "selected" : ""}>⭐ Chữ đã gắn sao (${this.starred.size} chữ)</option>`,
      `<option value="wrong" ${this.a4Scope === "wrong" ? "selected" : ""}>🔴 Chữ làm sai cần ôn</option>`,
      `<option value="custom" ${this.a4Scope === "custom" ? "selected" : ""}>✏️ Tự nhập danh sách Kanji / Kana tùy chọn</option>`,
    ].join("");

    const previewRows = items
      .slice(0, 16)
      .map((k) => {
        const boxes = Array.from({ length: this.a4Cols }, (_, i) => {
          const cls = i === 0 ? "a4-box sample" : i <= this.a4TraceCount ? "a4-box trace" : "a4-box blank";
          const txt = i <= this.a4TraceCount ? escapeHtml(k.kanji) : "";
          return `<div class="${cls}">${txt}</div>`;
        }).join("");
        const ex = k.examples?.[0] ? `${k.examples[0].word} (${k.examples[0].reading}): ${k.examples[0].meaning}` : "";
        return `
          <div class="a4-preview-row">
            <div class="a4-row-meta">
              <strong>${escapeHtml(k.kanji)} ${escapeHtml(k.hanViet || "")}</strong>
              <span>音: ${escapeHtml(k.on || "—")} · 訓: ${escapeHtml(k.kun || "—")} ${ex ? `· ${escapeHtml(ex)}` : ""}</span>
            </div>
            <div class="a4-boxes-row" style="grid-template-columns: repeat(${this.a4Cols}, 1fr);">${boxes}</div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="nhai-panel-card">
        <div class="a4-toolbar">
          <div>
            <h2 class="nhai-section-title">🖨️ Tạo tờ luyện viết Kanji khổ A4 (In giấy / Xuất PDF)</h2>
            <p class="nhai-section-sub">Chọn bài học hoặc nhập bất kỳ chữ Hán nào để tạo bảng ô ly luyện viết chuẩn Nhật (có chữ mờ để đồ theo).</p>
          </div>
          <button id="btn-a4-print" class="btn-primary" ${!items.length ? "disabled" : ""}>🖨️ In / Lưu thành PDF A4 (${items.length} chữ)</button>
        </div>

        <div class="a4-controls-grid">
          <label class="a4-field">
            <span>Nguồn chữ luyện viết</span>
            <select id="a4-scope-select" class="select-input">${scopeOpts}</select>
          </label>
          <label class="a4-field">
            <span>Số ô chữ mờ để đồ nét</span>
            <select id="a4-trace-select" class="select-input">
              <option value="1" ${this.a4TraceCount === 1 ? "selected" : ""}>1 ô mờ</option>
              <option value="2" ${this.a4TraceCount === 2 ? "selected" : ""}>2 ô mờ</option>
              <option value="3" ${this.a4TraceCount === 3 ? "selected" : ""}>3 ô mờ (Khuyên dùng)</option>
              <option value="4" ${this.a4TraceCount === 4 ? "selected" : ""}>4 ô mờ</option>
            </select>
          </label>
          <label class="a4-field">
            <span>Số ô mỗi dòng</span>
            <select id="a4-cols-select" class="select-input">
              <option value="8" ${this.a4Cols === 8 ? "selected" : ""}>8 ô / dòng (Chữ to dễ viết)</option>
              <option value="10" ${this.a4Cols === 10 ? "selected" : ""}>10 ô / dòng (Tiết kiệm giấy)</option>
            </select>
          </label>
        </div>

        ${
          this.a4Scope === "custom"
            ? `<div style="margin-top:10px;">
                <input id="a4-custom-input" type="text" class="url-input" style="width:100%;" placeholder="Nhập các chữ Kanji / Hiragana / Katakana muốn luyện viết..." value="${escapeHtml(this.a4CustomText)}" />
              </div>`
            : ""
        }

        <div class="a4-paper-preview">
          <div class="a4-paper-head">
            <strong>SHADOWTUBE · PHIẾU LUYỆN VIẾT KANJI (A4)</strong>
            <span>${items.length} chữ · Hiển thị xem trước</span>
          </div>
          ${previewRows || `<div class="transcript-empty">Chưa có chữ nào trong mục đã chọn.</div>`}
        </div>
      </div>
    `;
  }

  openPrintableA4Sheet() {
    const items = this.getA4KanjiList();
    if (!items.length) {
      this.showToast("Chưa có chữ nào để in!", 1800);
      return;
    }
    const rowsHtml = items
      .map((k) => {
        const boxes = Array.from({ length: this.a4Cols }, (_, i) => {
          const cls = i === 0 ? "box sample" : i <= this.a4TraceCount ? "box trace" : "box";
          const txt = i <= this.a4TraceCount ? escapeHtml(k.kanji) : "";
          return `<td class="${cls}">${txt}</td>`;
        }).join("");
        const ex = k.examples?.[0] ? `${k.examples[0].word} (${k.examples[0].reading}) — ${k.examples[0].meaning}` : "";
        return `
          <div class="row-block">
            <div class="meta">
              <strong>${escapeHtml(k.kanji)} ${escapeHtml(k.hanViet || "")}</strong>
              <span>音: ${escapeHtml(k.on || "—")} · 訓: ${escapeHtml(k.kun || "—")}${ex ? ` · ${escapeHtml(ex)}` : ""}</span>
            </div>
            <table><tr>${boxes}</tr></table>
          </div>
        `;
      })
      .join("");

    const win = window.open("", "_blank");
    if (!win) {
      this.showToast("Trình duyệt đang chặn cửa sổ in — hãy cho phép popup nhé!", 2600);
      return;
    }
    win.document.write(`<!DOCTYPE html>
<html lang="vi"><head><meta charset="UTF-8"><title>Phiếu luyện viết Kanji A4 — ShadowTube</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  body { font-family: "Noto Sans JP", "Be Vietnam Pro", "Yu Gothic", sans-serif; color: #0f172a; margin: 0; padding: 8px; }
  .sheet-head { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #1e293b; padding-bottom:6px; margin-bottom:12px; font-size:12px; }
  .row-block { break-inside: avoid; margin-bottom: 11px; }
  .meta { display:flex; justify-content:space-between; font-size: 11px; margin-bottom: 4px; color: #334155; }
  .meta strong { color: #0f172a; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td.box {
    border: 1.2px solid #475569;
    height: ${this.a4Cols === 10 ? "16.5mm" : "20.5mm"};
    text-align: center;
    vertical-align: middle;
    font-size: ${this.a4Cols === 10 ? "26px" : "34px"};
    background-image:
      linear-gradient(to right, transparent 49.5%, #cbd5e1 49.5%, #cbd5e1 50.5%, transparent 50.5%),
      linear-gradient(to bottom, transparent 49.5%, #cbd5e1 49.5%, #cbd5e1 50.5%, transparent 50.5%);
  }
  td.sample { color: #0f172a; font-weight: 700; background-color: #f8fafc; }
  td.trace { color: #cbd5e1; }
  .no-print { text-align:right; margin-bottom: 10px; }
  .no-print button { padding:8px 16px; background:#2563eb; color:#fff; border:none; border-radius:8px; font-weight:700; cursor:pointer; }
  @media print { .no-print { display:none; } }
</style></head><body>
  <div class="no-print"><button onclick="window.print()">🖨️ In ngay / Chọn "Lưu dưới dạng PDF"</button></div>
  <div class="sheet-head"><strong>SHADOWTUBE · PHIẾU LUYỆN VIẾT KANJI A4</strong><span>Tổng: ${items.length} chữ · Ngày in: ${new Date().toLocaleDateString("vi-VN")}</span></div>
  ${rowsHtml}
</body></html>`);
    win.document.close();
    setTimeout(() => win.print(), 350);
  }

  // ==================== FLASHCARD MODE ====================
  renderFlashcardMode(filtered) {
    const pool = filtered.length ? filtered : this.getScopeList();
    if (!pool.length) {
      return `<div class="transcript-empty">Chưa có chữ Kanji nào trong mục này để ôn Flashcard.</div>`;
    }
    if (!this.fcDeck.length || !pool.some((k) => k.kanji === this.fcDeck[0]?.kanji)) {
      this.buildFlashcardDeck(false);
    }
    const card = this.fcDeck[this.fcIdx] || this.fcDeck[0];
    const stageMeta = STAGE_META[this.getStage(card.kanji)];
    const isStarred = this.starred.has(card.kanji);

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
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="dictation-stats">Thẻ ${this.fcIdx + 1} / ${this.fcDeck.length} · Bài ${card.lesson}</span>
            <span class="stage-inline-pill ${stageMeta.cls}">${escapeHtml(stageMeta.short)}</span>
          </div>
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
          <button id="btn-fc-again" class="btn-secondary">😓 Chưa nhớ (Cần ôn)</button>
          <button id="btn-fc-star" class="control-pill ${isStarred ? "active" : ""}">${
      isStarred ? "★ Đã lưu sao" : "☆ Đánh dấu"
    }</button>
          <button id="btn-fc-good" class="btn-primary">✅ Đã nhớ · Chờ thi Cấp 1 →</button>
        </div>
      </div>
    `;
  }

  // ==================== EVENT BINDINGS ====================
  bindRootEvents(filtered) {
    const searchInput = this.root.querySelector("#kanji-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        this.searchQuery = e.target.value;
        this.fcDeck = [];
        this.render();
        const nextInp = this.root.querySelector("#kanji-search-input");
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(pos, pos);
        }
      });
    }

    this.root.querySelectorAll("[data-k-lesson]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = btn.dataset.kLesson;
        this.lessonFilter = /^\d+$/.test(raw) ? Number(raw) : raw;
        this.searchQuery = "";
        this.fcDeck = [];
        if (this.subMode === "practice") this.session = null;
        this.render();
      });
    });

    this.root.querySelectorAll("[data-k-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.subMode = btn.dataset.kMode;
        if (this.subMode === "flashcard") this.buildFlashcardDeck(false);
        this.render();
      });
    });

    // Stage filter click (Brain lobes & legend cards)
    this.root.querySelectorAll("[data-stage-filter]").forEach((el) => {
      el.addEventListener("click", () => {
        const raw = el.dataset.stageFilter;
        if (raw === "all" || String(this.stageFilter) === String(raw)) {
          this.stageFilter = "all";
        } else {
          this.stageFilter = Number(raw);
        }
        this.render();
      });
    });

    // Start Level 1..4 buttons
    this.root.querySelectorAll("[data-start-level]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.startLevelSession(Number(btn.dataset.startLevel), false);
      });
    });

    this.root.querySelector("#btn-quick-study-lesson")?.addEventListener("click", () => {
      const scope = this.getScopeList();
      const firstUnseen = scope.find((k) => this.getStage(k.kanji) <= 0) || scope[0];
      if (firstUnseen) this.selectedKanji = firstUnseen.kanji;
      this.stageFilter = "all";
      this.subMode = "study";
      this.render();
    });

    this.root.querySelector("#btn-review-wrong")?.addEventListener("click", () => {
      this.startLevelSession(1, true);
    });

    // Jump straight from matrix / summary into Study Card
    this.root.querySelectorAll("[data-jump-study]").forEach((el) => {
      el.addEventListener("click", () => {
        this.selectedKanji = el.dataset.jumpStudy;
        this.stageFilter = "all";
        this.subMode = "study";
        this.render();
      });
    });

    // Speak audio buttons
    this.root.querySelectorAll(".kanji-speak-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakJa(btn.dataset.speak);
      });
    });

    // Study mode bindings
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
    this.root.querySelector("#btn-k-mark-studied")?.addEventListener("click", () => {
      const cur = this.getStage(this.selectedKanji);
      if (cur <= 0) {
        this.setStage(this.selectedKanji, 1);
        this.showToast(`Đã đánh dấu xem chữ ${this.selectedKanji} → Sẵn sàng thi Cấp 1!`, 1500);
      } else {
        this.setStage(this.selectedKanji, 0);
        this.showToast(`Đã đặt lại trạng thái chữ ${this.selectedKanji} về Chưa học`, 1400);
      }
      this.render();
    });

    this.root.querySelector("#btn-k-animate")?.addEventListener("click", () => {
      this.animateKanjiSvg(this.root.querySelector(".kanjivg-svg"));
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
      // Auto-mark current unseen kanji as 'learning' (Stage 1) when stepping forward!
      if (this.getStage(this.selectedKanji) === 0) {
        this.setStage(this.selectedKanji, 1);
      }
      const i = filtered.findIndex((k) => k.kanji === this.selectedKanji);
      if (i >= 0 && i < filtered.length - 1) {
        this.selectedKanji = filtered[i + 1].kanji;
        this.render();
      }
    });

    // Practice Session bindings (Levels 1, 2, 3, 4)
    this.root.querySelector("#btn-back-roadmap")?.addEventListener("click", () => {
      this.subMode = "roadmap";
      this.render();
    });
    this.root.querySelector("#btn-retry-level")?.addEventListener("click", () => {
      if (this.session) this.startLevelSession(this.session.level, this.session.onlyWrong);
    });
    this.root.querySelector("#btn-next-level-up")?.addEventListener("click", () => {
      if (this.session && this.session.level < 4) {
        this.startLevelSession(this.session.level + 1, false);
      }
    });

    this.root.querySelectorAll("[data-sess-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = this.session;
        if (!s || s.answered) return;
        const idx = Number(btn.dataset.sessOpt);
        const q = s.questions[s.idx];
        const chosen = q.options[idx];
        const info = LEVEL_INFO[s.level];

        if (q.speakWord) speakJa(q.speakWord);
        this.root.querySelectorAll("[data-sess-opt]").forEach((b) => {
          const i = Number(b.dataset.sessOpt);
          if (q.options[i].correct) b.classList.add("correct");
          else if (i === idx) b.classList.add("wrong");
          b.disabled = true;
        });

        const msg = chosen.correct
          ? `✅ Chính xác! ${q.item.kanji} đạt ${info.badge}`
          : `❌ Đáp án đúng: ${q.answerDisplay}`;
        this.recordSessionVerdict(q.item.kanji, chosen.correct, msg);

        const wrap = this.root.querySelector("#sess-next-wrap");
        const msgEl = this.root.querySelector("#sess-result-msg");
        if (msgEl) {
          msgEl.textContent = msg;
          msgEl.className = chosen.correct ? "msg-ok" : "msg-err";
        }
        wrap?.classList.remove("hidden");
      });
    });

    // Level 3 writing buttons
    this.root.querySelector("#btn-lv3-guide")?.addEventListener("click", () => {
      if (!this.session) return;
      this.session.lv3GuideVisible = !this.session.lv3GuideVisible;
      this.activeGrader?.setGuideVisible?.(this.session.lv3GuideVisible);
      const b = this.root.querySelector("#btn-lv3-guide");
      if (b) b.textContent = this.session.lv3GuideVisible ? "👁️ Ẩn nét mờ (Tự nhớ)" : "👁️ Hiện nét mờ";
    });
    this.root.querySelector("#btn-lv3-hint")?.addEventListener("click", () => {
      this.activeGrader?.hintNextStroke?.();
    });
    this.root.querySelector("#btn-lv3-reset")?.addEventListener("click", () => {
      if (this.session) this.session.lv3Mistakes = 0;
      this.activeGrader?.reset?.();
    });
    this.root.querySelector("#btn-lv3-skip")?.addEventListener("click", () => {
      const s = this.session;
      if (!s || s.answered) return;
      const q = s.questions[s.idx];
      this.activeGrader?.setGuideVisible?.(true);
      const msg = `⚠️ Đã đưa ${q.item.kanji} (${q.item.hanViet}) vào mục ôn lại!`;
      this.recordSessionVerdict(q.item.kanji, false, msg);
      const msgEl = this.root.querySelector("#sess-result-msg");
      if (msgEl) {
        msgEl.textContent = msg;
        msgEl.className = "msg-err";
      }
      this.root.querySelector("#sess-next-wrap")?.classList.remove("hidden");
    });

    // Level 4 Boss Kana typing
    this.root.querySelector("#btn-lv4-toggle-mode")?.addEventListener("click", () => {
      if (!this.session) return;
      this.session.lv4InputMode = this.session.lv4InputMode === "type" ? "choice" : "type";
      this.render();
    });
    const submitLv4 = () => {
      const s = this.session;
      if (!s || s.answered) return;
      const q = s.questions[s.idx];
      const inp = this.root.querySelector("#lv4-kana-input");
      const typed = normalizeKana(inp?.value || "");
      if (!typed) return;
      const ok = q.acceptedReadings.includes(typed) || typed === normalizeKana(q.ex.word);
      speakJa(q.speakWord);
      const msg = ok
        ? `🏆 Chính xác tuyệt đối! ${q.item.kanji} đạt Cấp 4 — Thành thạo Vàng óng!`
        : `❌ Bạn gõ "${inp.value}" · Đáp án chuẩn: ${q.answerDisplay}`;
      this.recordSessionVerdict(q.item.kanji, ok, msg);
      this.render();
    };
    this.root.querySelector("#btn-lv4-submit")?.addEventListener("click", submitLv4);
    this.root.querySelector("#lv4-kana-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitLv4();
      }
    });

    this.root.querySelector("#btn-sess-next")?.addEventListener("click", () => {
      const s = this.session;
      if (!s) return;
      if (s.idx < s.questions.length - 1) {
        s.idx++;
        s.answered = false;
        s.lastMessage = "";
        s.lv3Mistakes = 0;
      } else {
        s.finished = true;
      }
      this.render();
    });

    // Flashcard bindings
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
      if (card) {
        this.setStage(card.kanji, -1);
        if (this.fcDeck.length > 1) this.fcDeck.push(card);
      }
      this.fcIdx = Math.min(this.fcDeck.length - 1, this.fcIdx + 1);
      this.fcFlipped = false;
      this.render();
    });
    this.root.querySelector("#btn-fc-good")?.addEventListener("click", () => {
      const card = this.fcDeck[this.fcIdx];
      if (card) this.promoteStage(card.kanji, 1);
      if (this.fcIdx < this.fcDeck.length - 1) {
        this.fcIdx++;
      } else {
        this.fcIdx = 0;
        this.showToast("🎉 Đã ôn hết bộ thẻ — thử ngay Cấp 1 nhé!", 2000);
      }
      this.fcFlipped = false;
      this.render();
    });

    // 214 Radicals bindings
    this.root.querySelectorAll("[data-rad-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.radSubTab = btn.dataset.radTab;
        this.render();
      });
    });
    this.root.querySelectorAll("[data-rad-stroke]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = btn.dataset.radStroke;
        this.radStrokeFilter = raw === "all" ? "all" : Number(raw);
        this.render();
      });
    });
    this.root.querySelectorAll("[data-rad-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.radSelectedNum = Number(btn.dataset.radSelect);
        this.render();
      });
    });
    const radSearchInp = this.root.querySelector("#rad-search-input");
    if (radSearchInp) {
      radSearchInp.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        this.radSearch = e.target.value;
        this.render();
        const nextInp = this.root.querySelector("#rad-search-input");
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(pos, pos);
        }
      });
    }
    this.root.querySelector("#rad-fc-card")?.addEventListener("click", () => {
      this.radFcFlipped = !this.radFcFlipped;
      this.root.querySelector("#rad-fc-card")?.classList.toggle("flipped", this.radFcFlipped);
    });
    this.root.querySelector("#btn-rad-fc-shuffle")?.addEventListener("click", () => {
      this.radFcDeck = [...RADICALS_214].sort(() => Math.random() - 0.5);
      this.radFcIdx = 0;
      this.radFcFlipped = false;
      this.render();
      this.showToast("🔀 Đã trộn ngẫu nhiên 214 bộ thủ!", 1200);
    });
    this.root.querySelector("#btn-rad-fc-prev")?.addEventListener("click", () => {
      this.radFcIdx = (this.radFcIdx - 1 + this.radFcDeck.length) % this.radFcDeck.length;
      this.radFcFlipped = false;
      this.render();
    });
    this.root.querySelector("#btn-rad-fc-next")?.addEventListener("click", () => {
      this.radFcIdx = (this.radFcIdx + 1) % this.radFcDeck.length;
      this.radFcFlipped = false;
      this.render();
    });

    // A4 Worksheet Builder bindings
    this.root.querySelector("#a4-scope-select")?.addEventListener("change", (e) => {
      this.a4Scope = e.target.value;
      this.render();
    });
    this.root.querySelector("#a4-trace-select")?.addEventListener("change", (e) => {
      this.a4TraceCount = Number(e.target.value) || 3;
      this.render();
    });
    this.root.querySelector("#a4-cols-select")?.addEventListener("change", (e) => {
      this.a4Cols = Number(e.target.value) || 8;
      this.render();
    });
    this.root.querySelector("#a4-custom-input")?.addEventListener("input", (e) => {
      const pos = e.target.selectionStart;
      this.a4CustomText = e.target.value;
      this.render();
      const nextInp = this.root.querySelector("#a4-custom-input");
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(pos, pos);
      }
    });
    this.root.querySelector("#btn-a4-print")?.addEventListener("click", () => {
      this.openPrintableA4Sheet();
    });
  }
}
