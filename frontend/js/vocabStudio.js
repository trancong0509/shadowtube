import {
  ACCENT_PRESETS,
  ALL_KANA_104,
  BUILTIN_VOCAB_DECKS,
  KANA_DAKUON,
  KANA_SEION,
  KANA_YOON,
} from "./vocabData.js?v=21";

const LS_CUSTOM_WORDS = "shadowtube_custom_vocab_v1";
const LS_SRS_DATA = "shadowtube_vocab_srs_v1";
const LS_STATS = "shadowtube_study_stats_v1";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeKana(str) {
  return String(str || "")
    .normalize("NFKC")
    .replace(/[\s。、！？!?.,・「」『』（）()]+/g, "")
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .toLowerCase();
}

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore quota error
  }
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function speakJa(text, rate = 0.9, onEnd = null) {
  if (!window.speechSynthesis || !text) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.rate = rate;
    if (onEnd) {
      u.onend = () => onEnd();
      u.onerror = () => onEnd();
    }
    window.speechSynthesis.speak(u);
  } catch {
    onEnd?.();
  }
}

function speakVi(text, onEnd = null) {
  if (!window.speechSynthesis || !text) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "vi-VN";
    u.rate = 1.0;
    if (onEnd) {
      u.onend = () => onEnd();
      u.onerror = () => onEnd();
    }
    window.speechSynthesis.speak(u);
  } catch {
    onEnd?.();
  }
}

function renderPitchSvg(morae, levels, particleLevel) {
  const stepW = 54;
  const padX = 28;
  const yH = 22;
  const yL = 56;
  const totalNodes = morae.length + 1; // +1 for following particle が
  const width = Math.max(180, padX * 2 + (totalNodes - 1) * stepW);

  const pts = [];
  for (let i = 0; i < morae.length; i++) {
    pts.push({
      x: padX + i * stepW,
      y: levels[i] === "H" ? yH : yL,
      label: morae[i],
      isParticle: false,
      dropAfter: levels[i] === "H" && ((i + 1 < morae.length ? levels[i + 1] : particleLevel) === "L"),
    });
  }
  pts.push({
    x: padX + morae.length * stepW,
    y: particleLevel === "H" ? yH : yL,
    label: "(が)",
    isParticle: true,
    dropAfter: false,
  });

  const lineMain = pts
    .slice(0, morae.length)
    .map((p) => `${p.x},${p.y}`)
    .join(" ");
  const lastMora = pts[morae.length - 1];
  const partPt = pts[morae.length];

  const dotsHtml = pts
    .map((p) => {
      const circle = p.isParticle
        ? `<circle cx="${p.x}" cy="${p.y}" r="6" class="pitch-dot-particle" />`
        : `<circle cx="${p.x}" cy="${p.y}" r="6.5" class="${p.dropAfter ? "pitch-dot-drop" : "pitch-dot"}" />`;
      const dropTag = p.dropAfter
        ? `<text x="${p.x + stepW * 0.42}" y="${(yH + yL) / 2 - 4}" class="pitch-drop-mark">↓</text>`
        : "";
      const txt = `<text x="${p.x}" y="86" text-anchor="middle" class="${p.isParticle ? "pitch-mora-part" : "pitch-mora-txt"}">${escapeHtml(p.label)}</text>`;
      return `${circle}${dropTag}${txt}`;
    })
    .join("");

  return `
    <svg class="pitch-svg" viewBox="0 0 ${width} 98" width="${width}" height="98" role="img" aria-label="Biểu đồ trọng âm">
      <line x1="12" y1="${yH}" x2="${width - 12}" y2="${yH}" class="pitch-guide" />
      <line x1="12" y1="${yL}" x2="${width - 12}" y2="${yL}" class="pitch-guide" />
      <polyline points="${lineMain}" fill="none" class="pitch-line" />
      ${
        lastMora && partPt
          ? `<line x1="${lastMora.x}" y1="${lastMora.y}" x2="${partPt.x}" y2="${partPt.y}" class="pitch-line-dashed" />`
          : ""
      }
      ${dotsHtml}
    </svg>
  `;
}

export class VocabStudio {
  constructor(rootEl, showToast) {
    this.root = rootEl;
    this.showToast = showToast;
    this.initialized = false;

    this.topTab = "decks"; // 'decks' | 'kana' | 'accent' | 'srs'

    // Decks & 6 study modes
    this.customWords = loadJson(LS_CUSTOM_WORDS, []);
    this.srs = loadJson(LS_SRS_DATA, {}); // wordId -> { intervalDays, ease, dueAt, reps }
    this.stats = loadJson(LS_STATS, { xp: 0, streak: 0, lastDay: "", reviewedToday: 0, days: {} });

    this.selectedDeckId = BUILTIN_VOCAB_DECKS[0].id;
    this.studyMode = "flashcard"; // 'flashcard' | 'quiz' | 'cram' | 'translate' | 'chase' | 'match' | 'list'
    this.deckSearch = "";
    this.fcIdx = 0;
    this.fcFlipped = false;
    this.fcReverse = false; // false = JP->VI, true = VI->JP
    this.fcOrder = [];

    // Quiz mode state
    this.quizState = null;
    // Cram (typing) mode state
    this.cramState = null;
    // Translate mode state
    this.transState = null;
    // Audio chase (Nghe đuổi) state
    this.chaseActive = false;
    this.chaseIdx = 0;
    this.chaseTimer = null;
    this.chaseRate = 0.9;
    this.chaseSpeakVi = true;
    // Match game state
    this.matchState = null;
    this.matchTimer = null;

    // Kana (104 sounds) state
    this.kanaScript = "hira"; // 'hira' | 'kata'
    this.kanaGroup = "seion"; // 'seion' | 'dakuon' | 'yoon'
    this.kanaSubMode = "chart"; // 'chart' | 'quiz' | 'write'
    this.kanaSelected = ALL_KANA_104[0];
    this.kanaQuiz = null;
    this._kanaCanvasDrawing = false;

    // Pitch Accent state
    this.accentQuery = "日本";
    this.accentResult = null;
    this.accentLoading = false;

    // SRS Review session state
    this.srsQueue = [];
    this.srsIdx = 0;
    this.srsFlipped = false;

    this._onKeyDown = (e) => this.handleKeyDown(e);
  }

  init() {
    if (!this.initialized) {
      this.initialized = true;
      window.addEventListener("keydown", this._onKeyDown);
      this.rebuildDeckOrder(false);
    }
    this.render();
  }

  pauseAudio() {
    this.stopChase();
    clearInterval(this.matchTimer);
    this.matchTimer = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore
    }
  }

  addCustomWord({ word, reading = "", meaning = "", example = "", exampleVi = "" }) {
    const cleanWord = String(word || "").trim();
    if (!cleanWord) return false;
    const exists = this.customWords.find((w) => w.word === cleanWord);
    if (exists) {
      if (meaning && !exists.meaning) exists.meaning = meaning;
      if (reading && !exists.reading) exists.reading = reading;
      saveJson(LS_CUSTOM_WORDS, this.customWords);
      if (this.initialized) this.render();
      return false;
    }
    this.customWords.unshift({
      id: `custom::${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      word: cleanWord,
      reading: String(reading || "").trim() || cleanWord,
      meaning: String(meaning || "").trim() || "(chưa có nghĩa)",
      example: String(example || "").trim(),
      exampleVi: String(exampleVi || "").trim(),
    });
    saveJson(LS_CUSTOM_WORDS, this.customWords);
    if (this.initialized) this.render();
    return true;
  }

  getAllDecks() {
    const customDeck = {
      id: "custom-notebook",
      title: "⭐ Sổ tay của tôi",
      badge: `Tự tạo · ${this.customWords.length}`,
      items: this.customWords,
    };
    return [customDeck, ...BUILTIN_VOCAB_DECKS];
  }

  getActiveDeck() {
    const decks = this.getAllDecks();
    return decks.find((d) => d.id === this.selectedDeckId) || decks[1] || decks[0];
  }

  getAllWordsFlat() {
    return this.getAllDecks().flatMap((d) => d.items);
  }

  recordActivity(xpGain = 5) {
    const today = todayKey();
    const prevDay = this.stats.lastDay;
    if (prevDay !== today) {
      // Check if yesterday
      const yd = new Date();
      yd.setDate(yd.getDate() - 1);
      const yKey = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, "0")}-${String(yd.getDate()).padStart(2, "0")}`;
      this.stats.streak = prevDay === yKey ? (this.stats.streak || 0) + 1 : 1;
      this.stats.lastDay = today;
      this.stats.reviewedToday = 0;
    }
    this.stats.xp = (this.stats.xp || 0) + xpGain;
    this.stats.reviewedToday = (this.stats.reviewedToday || 0) + 1;
    if (!this.stats.days) this.stats.days = {};
    this.stats.days[today] = (this.stats.days[today] || 0) + 1;
    saveJson(LS_STATS, this.stats);
  }

  rateSrs(wordId, quality) {
    // quality: 1 (Again), 2 (Hard), 3 (Good), 4 (Easy)
    const cur = this.srs[wordId] || { intervalDays: 0, ease: 2.5, reps: 0, dueAt: 0 };
    let { intervalDays, ease, reps } = cur;
    if (quality === 1) {
      reps = 0;
      intervalDays = 0;
      ease = Math.max(1.3, ease - 0.2);
    } else {
      reps += 1;
      if (reps === 1) intervalDays = quality === 4 ? 3 : 1;
      else if (reps === 2) intervalDays = quality === 2 ? 2 : quality === 4 ? 7 : 4;
      else intervalDays = Math.max(1, Math.round(intervalDays * ease * (quality === 2 ? 0.8 : quality === 4 ? 1.3 : 1)));
      ease = Math.max(1.3, ease + (quality === 4 ? 0.15 : quality === 2 ? -0.1 : 0));
    }
    const dueAt = quality === 1 ? Date.now() + 10 * 60 * 1000 : Date.now() + intervalDays * 86400 * 1000;
    this.srs[wordId] = { intervalDays, ease, reps, dueAt, lastRated: Date.now() };
    saveJson(LS_SRS_DATA, this.srs);
    this.recordActivity(quality === 1 ? 2 : 6);
  }

  getDueWords() {
    const now = Date.now();
    const all = this.getAllWordsFlat();
    return all.filter((w) => {
      const rec = this.srs[w.id];
      return rec && rec.dueAt <= now;
    });
  }

  rebuildDeckOrder(shuffle = false) {
    const deck = this.getActiveDeck();
    const list = [...(deck?.items || [])];
    if (shuffle) list.sort(() => Math.random() - 0.5);
    this.fcOrder = list;
    this.fcIdx = 0;
    this.fcFlipped = false;
  }

  // ==================== 6 STUDY MODE INITIALIZERS ====================
  startQuiz() {
    const items = this.getActiveDeck().items;
    if (items.length < 2) {
      this.quizState = null;
      return;
    }
    const pool = [...items].sort(() => Math.random() - 0.5).slice(0, Math.min(12, items.length));
    const globalPool = this.getAllWordsFlat();
    const questions = pool.map((w) => {
      const distSource = items.length >= 4 ? items : globalPool;
      const dist = [...distSource]
        .filter((x) => x.word !== w.word && x.meaning !== w.meaning)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      const opts = [
        { label: w.meaning, correct: true },
        ...dist.map((d) => ({ label: d.meaning, correct: false })),
      ].sort(() => Math.random() - 0.5);
      return { item: w, opts, chosen: -1 };
    });
    this.quizState = { questions, idx: 0, correct: 0, combo: 0, finished: false };
  }

  startCram() {
    const items = [...this.getActiveDeck().items].sort(() => Math.random() - 0.5);
    this.cramState = { items, idx: 0, correct: 0, answered: false, lastOk: false, userVal: "", finished: false };
  }

  startTranslate() {
    const items = this.getActiveDeck().items.filter((x) => x.example);
    const pool = (items.length ? items : this.getActiveDeck().items).slice();
    this.transState = { items: pool, idx: 0, revealed: false, userDraft: "" };
  }

  startMatchGame() {
    clearInterval(this.matchTimer);
    const items = [...this.getActiveDeck().items].sort(() => Math.random() - 0.5).slice(0, 6);
    if (items.length < 2) {
      this.matchState = null;
      return;
    }
    const cards = [];
    items.forEach((it, i) => {
      cards.push({ uid: `jp-${i}`, pairId: i, side: "jp", text: it.word, sub: it.reading !== it.word ? it.reading : "" });
      cards.push({ uid: `vi-${i}`, pairId: i, side: "vi", text: it.meaning, sub: "" });
    });
    cards.sort(() => Math.random() - 0.5);
    this.matchState = {
      cards,
      selectedUid: null,
      matchedPairs: new Set(),
      wrongUids: [],
      moves: 0,
      startedAt: Date.now(),
      elapsedSec: 0,
      finished: false,
    };
    this.matchTimer = setInterval(() => {
      if (!this.matchState || this.matchState.finished) {
        clearInterval(this.matchTimer);
        return;
      }
      this.matchState.elapsedSec = Math.floor((Date.now() - this.matchState.startedAt) / 1000);
      const tEl = this.root.querySelector("#match-timer-val");
      if (tEl) tEl.textContent = `${this.matchState.elapsedSec}s`;
    }, 500);
  }

  startChase() {
    const items = this.getActiveDeck().items;
    if (!items.length) return;
    this.stopChase();
    this.chaseActive = true;
    const step = () => {
      if (!this.chaseActive) return;
      const curList = this.getActiveDeck().items;
      if (!curList.length) {
        this.stopChase();
        return;
      }
      if (this.chaseIdx >= curList.length) this.chaseIdx = 0;
      const w = curList[this.chaseIdx];
      this.renderChaseHighlight();
      speakJa(w.word, this.chaseRate, () => {
        if (!this.chaseActive) return;
        this.chaseTimer = setTimeout(() => {
          if (!this.chaseActive) return;
          const finishWord = () => {
            if (!this.chaseActive) return;
            this.chaseTimer = setTimeout(() => {
              if (!this.chaseActive) return;
              this.chaseIdx = (this.chaseIdx + 1) % curList.length;
              step();
            }, 1300);
          };
          if (this.chaseSpeakVi) {
            speakVi(w.meaning, finishWord);
          } else {
            finishWord();
          }
        }, 2100);
      });
    };
    this.render();
    step();
  }

  stopChase() {
    this.chaseActive = false;
    clearTimeout(this.chaseTimer);
    this.chaseTimer = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore
    }
  }

  renderChaseHighlight() {
    const items = this.getActiveDeck().items;
    const w = items[this.chaseIdx];
    const box = this.root.querySelector("#chase-active-word");
    if (box && w) {
      box.innerHTML = `
        <div class="chase-word-jp">${escapeHtml(w.word)}</div>
        <div class="chase-word-read">${escapeHtml(w.reading)}</div>
        <div class="chase-word-vi">${escapeHtml(w.meaning)}</div>
        <div class="chase-progress">Từ ${this.chaseIdx + 1} / ${items.length}</div>
      `;
    }
  }

  startKanaQuiz() {
    const pool = [...ALL_KANA_104].sort(() => Math.random() - 0.5).slice(0, 12);
    const questions = pool.map((target) => {
      const dist = [...ALL_KANA_104]
        .filter((x) => x[2] !== target[2])
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      const opts = [target, ...dist].sort(() => Math.random() - 0.5);
      return { target, opts, chosen: -1 };
    });
    this.kanaQuiz = { questions, idx: 0, correct: 0, finished: false };
    this.render();
    speakJa(questions[0].target[0], 0.85);
  }

  async fetchAccent(word) {
    const q = String(word || "").trim();
    if (!q) return;
    this.accentQuery = q;
    this.accentLoading = true;
    this.render();
    try {
      const res = await fetch(`/api/tools/accent?word=${encodeURIComponent(q)}`);
      if (res.ok) {
        this.accentResult = await res.json();
      } else {
        this.accentResult = { error: "Không tra được trọng âm từ này." };
      }
    } catch {
      this.accentResult = { error: "Lỗi kết nối máy chủ tra cứu trọng âm." };
    } finally {
      this.accentLoading = false;
      this.render();
    }
  }

  handleKeyDown(e) {
    if (this.root.classList.contains("hidden")) return;
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (this.topTab === "decks" && this.studyMode === "flashcard" && this.fcOrder.length) {
      const k = e.key.toLowerCase();
      if (e.code === "Space") {
        e.preventDefault();
        this.fcFlipped = !this.fcFlipped;
        this.root.querySelector("#vocab-fc-card")?.classList.toggle("flipped", this.fcFlipped);
      } else if (k === "z") {
        e.preventDefault();
        this.root.querySelector('[data-fc-rate="3"]')?.click();
      } else if (k === "x") {
        e.preventDefault();
        this.root.querySelector('[data-fc-rate="1"]')?.click();
      } else if (k === "r") {
        e.preventDefault();
        const card = this.fcOrder[this.fcIdx];
        if (card) speakJa(card.word);
      }
    }
  }

  // ==================== RENDERING ====================
  render() {
    const dueCount = this.getDueWords().length;
    const totalWords = this.getAllWordsFlat().length;

    let bodyHtml = "";
    if (this.topTab === "kana") {
      bodyHtml = this.renderKanaTab();
    } else if (this.topTab === "accent") {
      bodyHtml = this.renderAccentTab();
    } else if (this.topTab === "srs") {
      bodyHtml = this.renderSrsTab();
    } else {
      bodyHtml = this.renderDecksTab();
    }

    this.root.innerHTML = `
      <div class="kanji-header-card">
        <div class="kanji-header-top">
          <div>
            <h1 class="kanji-main-title">📖 Nhai Từ vựng, Kana 104 âm &amp; Trọng âm</h1>
            <p class="kanji-main-sub">
              <strong>${totalWords}</strong> từ vựng · 🔥 Chuỗi <strong>${this.stats.streak || 0} ngày</strong> · ⭐ <strong>${this.stats.xp || 0} XP</strong>
              ${dueCount > 0 ? ` · <span class="nhai-due-pill">⏰ ${dueCount} từ đến hạn ôn SRS</span>` : ""}
            </p>
          </div>

          <div class="kanji-mode-tabs" role="tablist">
            <button class="mode-tab ${this.topTab === "decks" ? "active" : ""}" data-v-tab="decks">📚 Từ vựng (6 chế độ)</button>
            <button class="mode-tab ${this.topTab === "kana" ? "active" : ""}" data-v-tab="kana">🔤 Bảng Kana 104 âm</button>
            <button class="mode-tab ${this.topTab === "accent" ? "active" : ""}" data-v-tab="accent">🎵 Từ điển Accent</button>
            <button class="mode-tab ${this.topTab === "srs" ? "active" : ""}" data-v-tab="srs">📊 SRS &amp; Thống kê${dueCount ? ` (${dueCount})` : ""}</button>
          </div>
        </div>
      </div>

      ${bodyHtml}
    `;

    this.bindEvents();
    if (this.topTab === "kana" && this.kanaSubMode === "write") {
      this.hydrateKanaCanvas();
    }
    if (this.topTab === "accent" && !this.accentResult && !this.accentLoading) {
      this.fetchAccent(this.accentQuery);
    }
  }

  renderDecksTab() {
    const decks = this.getAllDecks();
    const activeDeck = this.getActiveDeck();
    const items = activeDeck.items || [];

    const deckPills = decks
      .map(
        (d) => `
        <button class="kanji-lesson-pill ${d.id === activeDeck.id ? "active" : ""}" data-v-deck="${escapeHtml(d.id)}">
          ${escapeHtml(d.title)} <small style="opacity:0.75;">(${d.items.length})</small>
        </button>
      `
      )
      .join("");

    const modePills = [
      ["flashcard", "🃏 Flashcard"],
      ["quiz", "✅ Trắc nghiệm"],
      ["cram", "⌨️ Nhồi nhét"],
      ["translate", "📝 Dịch câu"],
      ["chase", "🎧 Nghe đuổi"],
      ["match", "🎮 Ghép cặp"],
      ["list", "📋 Danh sách"],
    ]
      .map(
        ([k, lbl]) =>
          `<button class="mini-pill-btn ${this.studyMode === k ? "active" : ""}" data-v-mode="${k}">${lbl}</button>`
      )
      .join("");

    const customFormHtml =
      activeDeck.id === "custom-notebook"
        ? `
        <div class="nhai-custom-add">
          <strong>➕ Thêm từ mới vào Sổ tay của bạn (hoặc bấm ⭐ Lưu khi tra từ trong tab Shadowing)</strong>
          <div class="nhai-custom-inputs">
            <input id="cv-word" type="text" class="url-input" placeholder="Từ tiếng Nhật (vd: 図書館)" />
            <input id="cv-reading" type="text" class="url-input" placeholder="Cách đọc Hiragana (vd: としょかん)" />
            <input id="cv-meaning" type="text" class="url-input" placeholder="Nghĩa tiếng Việt (vd: Thư viện)" />
            <input id="cv-example" type="text" class="url-input" placeholder="Câu ví dụ (không bắt buộc)" />
            <button id="btn-cv-add" type="button" class="btn-primary">+ Lưu từ</button>
          </div>
        </div>
      `
        : "";

    let stageHtml = "";
    if (!items.length) {
      stageHtml = `<div class="nhai-panel-card"><div class="transcript-empty">Sổ tay của bạn đang trống. Hãy thêm từ ở khung phía trên hoặc bấm nút <strong>⭐ Lưu vào Sổ tay</strong> khi tra từ trong phần Shadowing!</div></div>`;
    } else if (this.studyMode === "flashcard") {
      stageHtml = this.renderVocabFlashcard(items);
    } else if (this.studyMode === "quiz") {
      stageHtml = this.renderVocabQuiz();
    } else if (this.studyMode === "cram") {
      stageHtml = this.renderVocabCram();
    } else if (this.studyMode === "translate") {
      stageHtml = this.renderVocabTranslate();
    } else if (this.studyMode === "chase") {
      stageHtml = this.renderVocabChase(items);
    } else if (this.studyMode === "match") {
      stageHtml = this.renderVocabMatch();
    } else {
      stageHtml = this.renderVocabList(items, activeDeck.id === "custom-notebook");
    }

    return `
      <div class="nhai-panel-card" style="margin-bottom:14px;">
        <div class="kanji-lesson-strip" style="margin-bottom:10px;">${deckPills}</div>
        <div class="nhai-subbar" style="margin-bottom:0;">
          <div class="nhai-subpills">${modePills}</div>
          <span class="kanji-lesson-badge">${escapeHtml(activeDeck.badge)}</span>
        </div>
        ${customFormHtml}
      </div>
      ${stageHtml}
    `;
  }

  renderVocabFlashcard(items) {
    if (!this.fcOrder.length || !items.some((x) => x.id === this.fcOrder[0]?.id)) {
      this.fcOrder = [...items];
      this.fcIdx = 0;
    }
    const card = this.fcOrder[this.fcIdx] || this.fcOrder[0];
    const srsRec = this.srs[card.id];
    const srsTag = srsRec?.intervalDays ? `SRS · Nhắc lại sau ${srsRec.intervalDays} ngày` : "Từ mới";

    return `
      <div class="fc-container">
        <div class="fc-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="dictation-stats">Thẻ ${this.fcIdx + 1} / ${this.fcOrder.length}</span>
            <span class="kanji-lesson-badge">${escapeHtml(srsTag)}</span>
          </div>
          <div class="topbar-actions">
            <button id="btn-vfc-dir" class="mini-pill-btn">${this.fcReverse ? "🇻🇳 VI → JP" : "🇯🇵 JP → VI"}</button>
            <button id="btn-vfc-shuffle" class="mini-pill-btn">🔀 Trộn thẻ</button>
          </div>
        </div>

        <div id="vocab-fc-card" class="fc-card ${this.fcFlipped ? "flipped" : ""}" role="button" tabindex="0">
          <div class="fc-face fc-front">
            <span class="fc-tap-hint">Space / Chạm để lật · R nghe lại · Z đã nhớ · X chưa nhớ</span>
            <div class="vfc-main-text">${escapeHtml(this.fcReverse ? card.meaning : card.word)}</div>
            ${!this.fcReverse && card.reading && card.reading !== card.word ? `<div class="vfc-sub-reading">${escapeHtml(card.reading)}</div>` : ""}
            ${!this.fcReverse ? `<button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(card.word)}">🔊 Nghe phát âm (R)</button>` : ""}
          </div>
          <div class="fc-face fc-back">
            <div class="vfc-back-word">${escapeHtml(card.word)} <small>(${escapeHtml(card.reading)})</small></div>
            <div class="vfc-back-meaning">${escapeHtml(card.meaning)}</div>
            ${
              card.example
                ? `<div class="vfc-example-box">
                    <div class="vfc-ex-jp">${escapeHtml(card.example)} <button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(card.example)}" style="margin-left:6px;">🔊</button></div>
                    ${card.exampleVi ? `<div class="vfc-ex-vi">${escapeHtml(card.exampleVi)}</div>` : ""}
                  </div>`
                : ""
            }
          </div>
        </div>

        <div class="fc-actions">
          <button class="btn-secondary" data-fc-rate="1">😓 Chưa nhớ (X)</button>
          <button class="mini-pill-btn" data-fc-rate="2" style="padding:10px 14px;">🤔 Hơi khó</button>
          <button class="btn-primary" data-fc-rate="3">✅ Nhớ tốt (Z)</button>
          <button class="control-pill active-green" data-fc-rate="4">⚡ Quá dễ</button>
        </div>
      </div>
    `;
  }

  renderVocabQuiz() {
    if (!this.quizState) this.startQuiz();
    const qz = this.quizState;
    if (!qz) return `<div class="nhai-panel-card"><div class="transcript-empty">Cần ít nhất 2 từ trong bộ để chơi Trắc nghiệm.</div></div>`;

    if (qz.finished) {
      const pct = Math.round((qz.correct / qz.questions.length) * 100);
      return `
        <div class="nhai-panel-card nhai-center-card">
          <div style="font-size:2.6rem;">${pct >= 80 ? "🏆" : "🎯"}</div>
          <h2>Hoàn thành Trắc nghiệm: ${qz.correct} / ${qz.questions.length} (${pct}%)</h2>
          <p class="nhai-section-sub">Bạn đã nhận thêm XP và cập nhật chuỗi ngày học!</p>
          <button id="btn-vquiz-restart" class="btn-primary">🔁 Làm lượt mới</button>
        </div>
      `;
    }

    const q = qz.questions[qz.idx];
    const answered = q.chosen >= 0;
    const optsHtml = q.opts
      .map((o, i) => {
        let cls = "quiz-opt-btn";
        if (answered) {
          if (o.correct) cls += " correct";
          else if (i === q.chosen) cls += " wrong";
        }
        return `<button class="${cls}" data-vq-opt="${i}" ${answered ? "disabled" : ""}><span class="quiz-opt-num">${i + 1}</span><span>${escapeHtml(o.label)}</span></button>`;
      })
      .join("");

    return `
      <div class="nhai-panel-card nhai-arena-card">
        <div class="fc-topbar">
          <span class="dictation-stats">Câu ${qz.idx + 1} / ${qz.questions.length} · Đúng ${qz.correct}</span>
          <span class="kanji-lesson-badge">🔥 Combo x${qz.combo}</span>
        </div>
        <div class="nhai-quiz-prompt">
          <div class="vfc-main-text">${escapeHtml(q.item.word)}</div>
          ${q.item.reading && q.item.reading !== q.item.word ? `<div class="vfc-sub-reading">${escapeHtml(q.item.reading)}</div>` : ""}
          <button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(q.item.word)}">🔊 Nghe từ</button>
        </div>
        <div class="quiz-options">${optsHtml}</div>
        ${
          answered
            ? `<div class="nhai-next-row">
                ${q.item.example ? `<span class="nhai-ex-inline">VD: ${escapeHtml(q.item.example)} (${escapeHtml(q.item.exampleVi)})</span>` : "<span></span>"}
                <button id="btn-vquiz-next" class="btn-primary">${qz.idx + 1 < qz.questions.length ? "Câu tiếp theo →" : "Xem kết quả →"}</button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  renderVocabCram() {
    if (!this.cramState) this.startCram();
    const cs = this.cramState;
    if (cs.finished) {
      return `
        <div class="nhai-panel-card nhai-center-card">
          <div style="font-size:2.5rem;">⌨️</div>
          <h2>Hoàn thành chế độ Nhồi nhét: ${cs.correct} / ${cs.items.length} từ!</h2>
          <button id="btn-vcram-restart" class="btn-primary">🔁 Luyện gõ lại</button>
        </div>
      `;
    }
    const item = cs.items[cs.idx];
    return `
      <div class="nhai-panel-card nhai-arena-card">
        <div class="fc-topbar">
          <span class="dictation-stats">Từ ${cs.idx + 1} / ${cs.items.length} · Đúng ${cs.correct}</span>
          <span class="kanji-lesson-badge">Chế độ Nhồi nhét (Gõ từ)</span>
        </div>
        <div class="nhai-quiz-prompt">
          <div class="vfc-back-meaning" style="font-size:1.5rem;">${escapeHtml(item.meaning)}</div>
          <p class="nhai-section-sub">Gõ tiếng Nhật bằng Kanji hoặc Hiragana tương ứng với nghĩa trên</p>
        </div>
        <div class="nhai-cram-input-row">
          <input id="vcram-input" type="text" class="url-input" placeholder="Nhập Hiragana hoặc Kanji..." value="${escapeHtml(cs.userVal)}" ${cs.answered ? "disabled" : ""} />
          ${
            !cs.answered
              ? `<button id="btn-vcram-check" class="btn-primary">Kiểm tra</button>
                 <button id="btn-vcram-hint" class="mini-pill-btn">💡 Gợi ý</button>`
              : `<button id="btn-vcram-next" class="btn-primary">Từ tiếp theo →</button>`
          }
        </div>
        ${
          cs.answered
            ? `<div class="status-banner ${cs.lastOk ? "success" : "error"}" style="margin-top:12px;">
                ${cs.lastOk ? "✅ Chính xác!" : "❌ Chưa đúng!"} Đáp án: <strong>${escapeHtml(item.word)}</strong> (${escapeHtml(item.reading)})
                <button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(item.word)}" style="margin-left:8px;">🔊 Nghe</button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  renderVocabTranslate() {
    if (!this.transState) this.startTranslate();
    const ts = this.transState;
    const item = ts.items[ts.idx] || ts.items[0];
    return `
      <div class="nhai-panel-card nhai-arena-card">
        <div class="fc-topbar">
          <span class="dictation-stats">Câu ${ts.idx + 1} / ${ts.items.length}</span>
          <span class="kanji-lesson-badge">📝 Luyện dịch câu ngữ cảnh</span>
        </div>
        <div class="nhai-quiz-prompt">
          <div class="vfc-main-text" style="font-size:1.45rem;">${escapeHtml(item.example || item.word)}</div>
          <div class="vfc-sub-reading">Từ khóa: ${escapeHtml(item.word)} (${escapeHtml(item.reading)})</div>
          <button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(item.example || item.word)}">🔊 Nghe cả câu</button>
        </div>
        <textarea id="vtrans-input" class="srt-textarea" rows="2" placeholder="Nhập bản dịch tiếng Việt của bạn vào đây để đối chiếu...">${escapeHtml(ts.userDraft)}</textarea>
        <div class="nhai-next-row" style="margin-top:10px;">
          <button id="btn-vtrans-reveal" class="btn-primary">${ts.revealed ? "Ẩn đáp án" : "👁️ Xem bản dịch chuẩn"}</button>
          <div style="display:flex;gap:8px;">
            <button id="btn-vtrans-prev" class="mini-pill-btn">← Câu trước</button>
            <button id="btn-vtrans-next" class="btn-secondary">Câu tiếp theo →</button>
          </div>
        </div>
        ${
          ts.revealed
            ? `<div class="status-banner success" style="margin-top:12px;">
                <strong>Bản dịch chuẩn:</strong> ${escapeHtml(item.exampleVi || item.meaning)}
                <br/><small>Từ vựng chính: ${escapeHtml(item.word)} = ${escapeHtml(item.meaning)}</small>
              </div>`
            : ""
        }
      </div>
    `;
  }

  renderVocabChase(items) {
    const w = items[this.chaseIdx % items.length];
    return `
      <div class="nhai-panel-card nhai-center-card">
        <h2 class="nhai-section-title">🎧 Chế độ Nghe đuổi (Shadowing từ vựng rảnh tay)</h2>
        <p class="nhai-section-sub">Máy tự đọc từ tiếng Nhật → nghỉ 2 giây để bạn đọc nhại theo → đọc nghĩa tiếng Việt → chuyển từ kế tiếp.</p>

        <div id="chase-active-word" class="chase-stage-box ${this.chaseActive ? "playing" : ""}">
          <div class="chase-word-jp">${escapeHtml(w.word)}</div>
          <div class="chase-word-read">${escapeHtml(w.reading)}</div>
          <div class="chase-word-vi">${escapeHtml(w.meaning)}</div>
          <div class="chase-progress">Từ ${(this.chaseIdx % items.length) + 1} / ${items.length}</div>
        </div>

        <div class="chase-controls">
          <button id="btn-chase-toggle" class="btn-primary">${this.chaseActive ? "⏹ Dừng Nghe đuổi" : "▶ Bắt đầu Nghe đuổi"}</button>
          <select id="chase-rate-sel" class="select-input" style="width:auto;">
            <option value="0.7" ${this.chaseRate === 0.7 ? "selected" : ""}>Tốc độ 0.7x (Chậm)</option>
            <option value="0.9" ${this.chaseRate === 0.9 ? "selected" : ""}>Tốc độ 0.9x (Chuẩn)</option>
            <option value="1.15" ${this.chaseRate === 1.15 ? "selected" : ""}>Tốc độ 1.15x (Nhanh)</option>
          </select>
          <label class="checkbox-field" style="font-size:0.84rem;">
            <input id="chk-chase-vi" type="checkbox" ${this.chaseSpeakVi ? "checked" : ""} />
            <span>Đọc cả nghĩa tiếng Việt</span>
          </label>
        </div>
      </div>
    `;
  }

  renderVocabMatch() {
    if (!this.matchState) this.startMatchGame();
    const ms = this.matchState;
    if (!ms) return `<div class="nhai-panel-card"><div class="transcript-empty">Cần ít nhất 2 từ trong bộ để chơi Ghép cặp.</div></div>`;

    if (ms.finished) {
      return `
        <div class="nhai-panel-card nhai-center-card">
          <div style="font-size:2.6rem;">🎉</div>
          <h2>Xuất sắc! Ghép xong tất cả cặp trong ${ms.elapsedSec} giây (${ms.moves} lượt)!</h2>
          <button id="btn-vmatch-restart" class="btn-primary">🎮 Chơi ván mới</button>
        </div>
      `;
    }

    const cardsHtml = ms.cards
      .map((c) => {
        const matched = ms.matchedPairs.has(c.pairId);
        const sel = ms.selectedUid === c.uid;
        const wrong = ms.wrongUids.includes(c.uid);
        return `
          <button class="match-card ${c.side} ${matched ? "matched" : ""} ${sel ? "selected" : ""} ${wrong ? "wrong" : ""}" data-match-uid="${c.uid}" ${matched ? "disabled" : ""}>
            <span class="mc-main">${escapeHtml(c.text)}</span>
            ${c.sub ? `<span class="mc-sub">${escapeHtml(c.sub)}</span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="nhai-panel-card">
        <div class="fc-topbar" style="margin-bottom:12px;">
          <span class="dictation-stats">🎮 Ghép cặp Nhật ↔ Việt · Đã khớp ${ms.matchedPairs.size} / ${ms.cards.length / 2}</span>
          <div style="display:flex;gap:10px;align-items:center;">
            <span class="kanji-lesson-badge">⏱ <span id="match-timer-val">${ms.elapsedSec}s</span></span>
            <button id="btn-vmatch-restart" class="mini-pill-btn">🔀 Đổi ván mới</button>
          </div>
        </div>
        <div class="match-grid">${cardsHtml}</div>
      </div>
    `;
  }

  renderVocabList(items, isCustom) {
    const q = stripAccents(this.deckSearch.trim());
    const filtered = q
      ? items.filter((it) => stripAccents(`${it.word} ${it.reading} ${it.meaning} ${it.example}`).includes(q))
      : items;

    const rows = filtered
      .map(
        (it) => `
        <div class="vocab-table-row">
          <button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(it.word)}" title="Nghe phát âm">🔊</button>
          <div class="vtr-jp">
            <strong>${escapeHtml(it.word)}</strong>
            ${it.reading && it.reading !== it.word ? `<span>${escapeHtml(it.reading)}</span>` : ""}
          </div>
          <div class="vtr-vi">
            <strong>${escapeHtml(it.meaning)}</strong>
            ${it.example ? `<small>${escapeHtml(it.example)}${it.exampleVi ? ` — ${escapeHtml(it.exampleVi)}` : ""}</small>` : ""}
          </div>
          <div class="vtr-actions">
            <button class="mini-pill-btn" data-jump-accent="${escapeHtml(it.word)}" title="Tra trọng âm từ này">🎵 Accent</button>
            ${isCustom ? `<button class="icon-mini-btn" data-del-custom="${escapeHtml(it.id)}" title="Xóa từ khỏi sổ tay">×</button>` : ""}
          </div>
        </div>
      `
      )
      .join("");

    return `
      <div class="nhai-panel-card">
        <div style="margin-bottom:12px;">
          <input id="vlist-search" type="search" class="kanji-search-input" style="max-width:420px;" placeholder="Tìm nhanh từ trong danh sách..." value="${escapeHtml(this.deckSearch)}" />
        </div>
        <div class="vocab-table-list">${rows || `<div class="transcript-empty">Không có từ khớp từ khóa.</div>`}</div>
      </div>
    `;
  }

  // ==================== KANA 104 SOUNDS TAB ====================
  renderKanaTab() {
    const subBtns = `
      <div class="nhai-subbar">
        <div class="nhai-subpills">
          <button class="mini-pill-btn ${this.kanaSubMode === "chart" ? "active" : ""}" data-kana-sub="chart">📋 Bảng 104 âm + Audio</button>
          <button class="mini-pill-btn ${this.kanaSubMode === "quiz" ? "active" : ""}" data-kana-sub="quiz">🎧 Luyện nghe 104 âm</button>
          <button class="mini-pill-btn ${this.kanaSubMode === "write" ? "active" : ""}" data-kana-sub="write">✍️ Tập viết Kana</button>
        </div>
        <div class="nhai-subpills">
          <button class="mini-pill-btn ${this.kanaScript === "hira" ? "active" : ""}" data-kana-script="hira">あ Hiragana</button>
          <button class="mini-pill-btn ${this.kanaScript === "kata" ? "active" : ""}" data-kana-script="kata">ア Katakana</button>
        </div>
      </div>
    `;

    if (this.kanaSubMode === "quiz") {
      if (!this.kanaQuiz) {
        return `
          ${subBtns}
          <div class="nhai-panel-card nhai-center-card">
            <div style="font-size:2.4rem;">🎧</div>
            <h2>Kiểm tra phản xạ nghe 104 âm ${this.kanaScript === "hira" ? "Hiragana" : "Katakana"}</h2>
            <p class="nhai-section-sub">Máy đọc ngẫu nhiên các âm cơ bản, âm đục và âm ghép — bạn chọn mặt chữ tương ứng.</p>
            <button id="btn-kana-quiz-start" class="btn-primary">▶ Bắt đầu 12 câu luyện nghe</button>
          </div>
        `;
      }
      const kq = this.kanaQuiz;
      if (kq.finished) {
        return `
          ${subBtns}
          <div class="nhai-panel-card nhai-center-card">
            <div style="font-size:2.6rem;">🏆</div>
            <h2>Kết quả luyện nghe Kana: ${kq.correct} / ${kq.questions.length}</h2>
            <button id="btn-kana-quiz-start" class="btn-primary">🔁 Thi lượt mới</button>
          </div>
        `;
      }
      const q = kq.questions[kq.idx];
      const answered = q.chosen >= 0;
      const gIdx = this.kanaScript === "hira" ? 0 : 1;
      const opts = q.opts
        .map((o, i) => {
          let cls = "quiz-opt-btn kana-opt-btn";
          if (answered) {
            if (o[2] === q.target[2]) cls += " correct";
            else if (i === q.chosen) cls += " wrong";
          }
          return `<button class="${cls}" data-kq-opt="${i}" ${answered ? "disabled" : ""}><span class="kana-opt-glyph">${o[gIdx]}</span><small>${answered ? o[2] : ""}</small></button>`;
        })
        .join("");
      return `
        ${subBtns}
        <div class="nhai-panel-card nhai-arena-card">
          <div class="fc-topbar">
            <span class="dictation-stats">Câu ${kq.idx + 1} / ${kq.questions.length} · Đúng ${kq.correct}</span>
            <button class="btn-primary v-speak-btn" data-vspeak="${q.target[0]}">🔊 Nghe lại âm này</button>
          </div>
          <div class="quiz-options" style="margin-top:16px;">${opts}</div>
          ${answered ? `<div class="nhai-next-row"><span class="nhai-ex-inline">Âm đúng: <strong>${q.target[0]} / ${q.target[1]} (${q.target[2]})</strong></span><button id="btn-kq-next" class="btn-primary">Câu tiếp theo →</button></div>` : ""}
        </div>
      `;
    }

    if (this.kanaSubMode === "write") {
      const gIdx = this.kanaScript === "hira" ? 0 : 1;
      const glyph = this.kanaSelected[gIdx];
      const strip = ALL_KANA_104.slice(0, 46)
        .map(
          (k) =>
            `<button class="kana-mini-pick ${k[2] === this.kanaSelected[2] ? "active" : ""}" data-kana-pick="${k[2]}">${k[gIdx]}</button>`
        )
        .join("");
      return `
        ${subBtns}
        <div class="nhai-panel-card">
          <div class="kana-write-layout">
            <div class="kana-write-box">
              <div class="fc-topbar" style="margin-bottom:8px;">
                <strong>Tập viết chữ: ${glyph} (${this.kanaSelected[2]})</strong>
                <div style="display:flex;gap:6px;">
                  <button class="mini-pill-btn v-speak-btn" data-vspeak="${this.kanaSelected[0]}">🔊 Đọc âm</button>
                  <button id="btn-kana-clear-canvas" class="mini-pill-btn">🧹 Xóa nét</button>
                </div>
              </div>
              <div class="kana-canvas-stage">
                <div class="kana-ghost-glyph">${glyph}</div>
                <canvas id="kana-write-canvas" width="280" height="280"></canvas>
              </div>
            </div>
            <div class="kana-picker-grid">${strip}</div>
          </div>
        </div>
      `;
    }

    const gIdx = this.kanaScript === "hira" ? 0 : 1;
    const altIdx = this.kanaScript === "hira" ? 1 : 0;
    const rowsData = this.kanaGroup === "seion" ? KANA_SEION : this.kanaGroup === "dakuon" ? KANA_DAKUON : KANA_YOON;
    const cols = this.kanaGroup === "yoon" ? 3 : 5;

    const cellsHtml = rowsData
      .map((cell) => {
        if (!cell) return `<div class="kana-cell empty"></div>`;
        return `
          <button class="kana-cell v-speak-btn" data-vspeak="${cell[0]}" data-kana-pick="${cell[2]}" title="Bấm để nghe phát âm ${cell[0]} (${cell[2]})">
            <span class="kc-main">${cell[gIdx]}</span>
            <span class="kc-romaji">${cell[2]}</span>
            <span class="kc-alt">${cell[altIdx]}</span>
          </button>
        `;
      })
      .join("");

    return `
      ${subBtns}
      <div class="nhai-panel-card">
        <div class="nhai-subpills" style="margin-bottom:14px;">
          <button class="kanji-lesson-pill ${this.kanaGroup === "seion" ? "active" : ""}" data-kana-grp="seion">Âm cơ bản (46)</button>
          <button class="kanji-lesson-pill ${this.kanaGroup === "dakuon" ? "active" : ""}" data-kana-grp="dakuon">Âm đục &amp; Bán đục (25)</button>
          <button class="kanji-lesson-pill ${this.kanaGroup === "yoon" ? "active" : ""}" data-kana-grp="yoon">Âm ghép Yoon (33)</button>
        </div>
        <p class="nhai-section-sub" style="margin-bottom:12px;">💡 Bấm vào bất kỳ ô chữ nào để nghe phát âm chuẩn tiếng Nhật 🔊</p>
        <div class="kana-chart-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
          ${cellsHtml}
        </div>
      </div>
    `;
  }

  hydrateKanaCanvas() {
    const canvas = this.root.querySelector("#kana-write-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = document.documentElement.getAttribute("data-theme") === "dark" ? "#60a5fa" : "#2563eb";

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * canvas.width,
        y: ((e.clientY - r.top) / r.height) * canvas.height,
      };
    };

    canvas.onpointerdown = (e) => {
      this._kanaCanvasDrawing = true;
      canvas.setPointerCapture(e.pointerId);
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    };
    canvas.onpointermove = (e) => {
      if (!this._kanaCanvasDrawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    };
    canvas.onpointerup = () => {
      this._kanaCanvasDrawing = false;
    };
  }

  // ==================== PITCH ACCENT DICTIONARY TAB ====================
  renderAccentTab() {
    const presetsHtml = ACCENT_PRESETS.map(
      (p) => `<button class="mini-pill-btn" data-accent-preset="${escapeHtml(p.word)}">${escapeHtml(p.label)}</button>`
    ).join("");

    let resultHtml = "";
    if (this.accentLoading) {
      resultHtml = `<div class="transcript-empty">⏳ Đang tra cứu biểu đồ trọng âm chuẩn Tokyo...</div>`;
    } else if (this.accentResult?.error) {
      resultHtml = `<div class="status-banner error">${escapeHtml(this.accentResult.error)}</div>`;
    } else if (this.accentResult?.entries?.length) {
      const r = this.accentResult;
      const cardsHtml = r.entries
        .map((ent) => {
          const patsHtml = (ent.patterns || [])
            .map(
              (pat) => `
              <div class="pitch-pattern-card">
                <div class="pitch-pat-head">
                  <span class="kanji-lesson-badge">${escapeHtml(pat.type_jp)}</span>
                  <span class="pitch-pat-vi">${escapeHtml(pat.type_vi)}</span>
                </div>
                <div class="pitch-svg-scroll">${renderPitchSvg(ent.morae, pat.levels, pat.particle_level)}</div>
              </div>
            `
            )
            .join("");
          return `
            <div class="accent-entry-block">
              <div class="accent-entry-head">
                <div>
                  <strong class="accent-word-big">${escapeHtml(r.word)}</strong>
                  <span class="accent-reading-sub">${escapeHtml(ent.reading)} · ${escapeHtml(r.romaji)}</span>
                </div>
                <button class="btn-primary v-speak-btn" data-vspeak="${escapeHtml(r.word)}">🔊 Nghe phát âm</button>
              </div>
              ${r.meaning ? `<div class="accent-meaning"><strong>Nghĩa:</strong> ${escapeHtml(r.meaning)}</div>` : ""}
              ${ent.note ? `<div class="accent-note">💡 ${escapeHtml(ent.note)}</div>` : ""}
              <div class="pitch-patterns-wrap">${patsHtml}</div>
            </div>
          `;
        })
        .join("");

      resultHtml = `
        ${cardsHtml}
        <div class="accent-sources-bar">
          <span>Nguồn: <strong>${escapeHtml(r.source)}</strong> · Tham chiếu ngoài:</span>
          <a href="https://www.gavo.t.u-tokyo.ac.jp/ojad/search/index/word:${encodeURIComponent(r.word)}" target="_blank" rel="noopener">OJAD (ĐH Tokyo)</a>
          <a href="https://en.wiktionary.org/wiki/${encodeURIComponent(r.word)}#Japanese" target="_blank" rel="noopener">Wiktionary</a>
          <a href="https://mazii.net/vi-VN/search/word/javi/${encodeURIComponent(r.word)}" target="_blank" rel="noopener">Mazii</a>
        </div>
      `;
    }

    return `
      <div class="nhai-panel-card">
        <h2 class="nhai-section-title">🎵 Từ điển Trọng âm tiếng Nhật (Pitch Accent — Giọng Tokyo)</h2>
        <p class="nhai-section-sub">Tra cứu đường cao/thấp (Heiban · Atamadaka · Nakadaka · Odaka) để nói tự nhiên như người bản xứ và phân biệt từ đồng âm (橋 cầu / 箸 đũa / 雨 mưa / 飴 kẹo).</p>
        <div class="url-input-group" style="margin:12px 0;">
          <input id="accent-search-input" type="text" class="url-input" placeholder="Nhập từ tiếng Nhật (Kanji hoặc Hiragana, vd: 日本, 橋, 食べる)..." value="${escapeHtml(this.accentQuery)}" />
          <button id="btn-accent-search" class="btn-primary">Tra trọng âm</button>
        </div>
        <div class="nhai-subpills" style="margin-bottom:16px;">${presetsHtml}</div>
        ${resultHtml}
      </div>
    `;
  }

  // ==================== SRS & STATS TAB ====================
  renderSrsTab() {
    const allWords = this.getAllWordsFlat();
    const learnedCount = Object.values(this.srs).filter((x) => x.reps >= 1).length;
    const dueWords = this.getDueWords();

    // 14-day activity heatmap
    const heatDays = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const cnt = this.stats.days?.[k] || 0;
      const lvl = cnt === 0 ? 0 : cnt < 5 ? 1 : cnt < 15 ? 2 : 3;
      heatDays.push(`<div class="heat-cell lv-${lvl}" title="${k}: ${cnt} lượt ôn"><span>${d.getDate()}</span></div>`);
    }

    let reviewBox = "";
    if (this.srsQueue.length && this.srsIdx < this.srsQueue.length) {
      const card = this.srsQueue[this.srsIdx];
      reviewBox = `
        <div class="nhai-panel-card" style="margin-top:14px;">
          <div class="fc-topbar" style="margin-bottom:12px;">
            <span class="dictation-stats">⏰ Đang ôn tập SRS: ${this.srsIdx + 1} / ${this.srsQueue.length}</span>
            <button id="btn-srs-exit" class="mini-pill-btn">Đóng phiên ôn</button>
          </div>
          <div id="srs-fc-card" class="fc-card ${this.srsFlipped ? "flipped" : ""}" role="button" tabindex="0">
            <div class="fc-face fc-front">
              <span class="fc-tap-hint">Chạm vào thẻ để kiểm tra đáp án</span>
              <div class="vfc-main-text">${escapeHtml(card.word)}</div>
              <div class="vfc-sub-reading">${escapeHtml(card.reading)}</div>
              <button class="mini-pill-btn v-speak-btn" data-vspeak="${escapeHtml(card.word)}">🔊 Nghe</button>
            </div>
            <div class="fc-face fc-back">
              <div class="vfc-back-word">${escapeHtml(card.word)} <small>(${escapeHtml(card.reading)})</small></div>
              <div class="vfc-back-meaning">${escapeHtml(card.meaning)}</div>
              ${card.example ? `<div class="vfc-example-box"><div class="vfc-ex-jp">${escapeHtml(card.example)}</div><div class="vfc-ex-vi">${escapeHtml(card.exampleVi)}</div></div>` : ""}
            </div>
          </div>
          <div class="fc-actions" style="margin-top:12px;">
            <button class="btn-secondary" data-srs-rate="1">😓 Lại (10 phút)</button>
            <button class="mini-pill-btn" data-srs-rate="2">🤔 Khó</button>
            <button class="btn-primary" data-srs-rate="3">✅ Tốt</button>
            <button class="control-pill active-green" data-srs-rate="4">⚡ Quá dễ</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="srs-stats-grid">
        <div class="srs-stat-card"><span class="srs-stat-num">🔥 ${this.stats.streak || 0}</span><span class="srs-stat-lbl">Chuỗi ngày liên tiếp</span></div>
        <div class="srs-stat-card"><span class="srs-stat-num">⭐ ${this.stats.xp || 0}</span><span class="srs-stat-lbl">Tổng điểm XP</span></div>
        <div class="srs-stat-card"><span class="srs-stat-num">📚 ${learnedCount}/${allWords.length}</span><span class="srs-stat-lbl">Từ đã đưa vào SRS</span></div>
        <div class="srs-stat-card"><span class="srs-stat-num">⏰ ${dueWords.length}</span><span class="srs-stat-lbl">Thẻ đến hạn ôn hôm nay</span></div>
      </div>

      <div class="nhai-panel-card" style="margin-top:14px;">
        <div class="a4-toolbar" style="margin-bottom:12px;">
          <div>
            <h2 class="nhai-section-title">📅 Hoạt động 14 ngày gần nhất &amp; Hàng đợi ôn SRS (Anki)</h2>
            <p class="nhai-section-sub">Hệ thống lặp lại ngắt quãng SM-2 tự động hẹn ngày ôn lại các từ bạn hay quên.</p>
          </div>
          <button id="btn-srs-start" class="btn-primary" ${!dueWords.length ? "disabled" : ""}>🚀 Ôn ngay ${dueWords.length} thẻ đến hạn</button>
        </div>
        <div class="heat-row">${heatDays.join("")}</div>
      </div>
      ${reviewBox}
    `;
  }

  // ==================== EVENTS ====================
  bindEvents() {
    this.root.querySelectorAll("[data-v-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.stopChase();
        this.topTab = btn.dataset.vTab;
        this.render();
      });
    });

    this.root.querySelectorAll(".v-speak-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakJa(btn.dataset.vspeak);
      });
    });

    this.root.querySelectorAll("[data-v-deck]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.stopChase();
        this.selectedDeckId = btn.dataset.vDeck;
        this.rebuildDeckOrder(false);
        this.quizState = null;
        this.cramState = null;
        this.transState = null;
        this.matchState = null;
        this.chaseIdx = 0;
        this.render();
      });
    });

    this.root.querySelectorAll("[data-v-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.stopChase();
        this.studyMode = btn.dataset.vMode;
        if (this.studyMode === "quiz") this.startQuiz();
        else if (this.studyMode === "cram") this.startCram();
        else if (this.studyMode === "translate") this.startTranslate();
        else if (this.studyMode === "match") this.startMatchGame();
        this.render();
      });
    });

    // Custom notebook add/delete
    this.root.querySelector("#btn-cv-add")?.addEventListener("click", () => {
      const word = this.root.querySelector("#cv-word")?.value.trim();
      const reading = this.root.querySelector("#cv-reading")?.value.trim();
      const meaning = this.root.querySelector("#cv-meaning")?.value.trim();
      const example = this.root.querySelector("#cv-example")?.value.trim();
      if (!word || !meaning) {
        this.showToast("Vui lòng nhập ít nhất Từ tiếng Nhật và Nghĩa tiếng Việt!", 2000);
        return;
      }
      this.addCustomWord({ word, reading, meaning, example });
      this.rebuildDeckOrder(false);
      this.showToast(`⭐ Đã lưu "${word}" vào Sổ tay của tôi!`, 1800);
      this.render();
    });

    this.root.querySelectorAll("[data-del-custom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.delCustom;
        this.customWords = this.customWords.filter((w) => w.id !== id);
        saveJson(LS_CUSTOM_WORDS, this.customWords);
        this.rebuildDeckOrder(false);
        this.render();
      });
    });

    this.root.querySelectorAll("[data-jump-accent]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.topTab = "accent";
        this.fetchAccent(btn.dataset.jumpAccent);
      });
    });

    const vListInp = this.root.querySelector("#vlist-search");
    if (vListInp) {
      vListInp.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        this.deckSearch = e.target.value;
        this.render();
        const ni = this.root.querySelector("#vlist-search");
        if (ni) {
          ni.focus();
          ni.setSelectionRange(pos, pos);
        }
      });
    }

    // Flashcard events
    this.root.querySelector("#vocab-fc-card")?.addEventListener("click", (e) => {
      if (e.target.closest(".v-speak-btn")) return;
      this.fcFlipped = !this.fcFlipped;
      this.root.querySelector("#vocab-fc-card")?.classList.toggle("flipped", this.fcFlipped);
    });
    this.root.querySelector("#btn-vfc-dir")?.addEventListener("click", () => {
      this.fcReverse = !this.fcReverse;
      this.fcFlipped = false;
      this.render();
    });
    this.root.querySelector("#btn-vfc-shuffle")?.addEventListener("click", () => {
      this.rebuildDeckOrder(true);
      this.render();
      this.showToast("🔀 Đã trộn ngẫu nhiên bộ thẻ!", 1200);
    });
    this.root.querySelectorAll("[data-fc-rate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = Number(btn.dataset.fcRate);
        const card = this.fcOrder[this.fcIdx];
        if (card) {
          this.rateSrs(card.id, q);
          if (q === 1 && this.fcOrder.length > 1) this.fcOrder.push(card);
        }
        if (this.fcIdx < this.fcOrder.length - 1) {
          this.fcIdx++;
        } else {
          this.fcIdx = 0;
          this.showToast("🎉 Đã học hết 1 vòng bộ thẻ!", 1800);
        }
        this.fcFlipped = false;
        this.render();
      });
    });

    // Quiz events
    this.root.querySelectorAll("[data-vq-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.vqOpt);
        const qz = this.quizState;
        const q = qz.questions[qz.idx];
        if (q.chosen >= 0) return;
        q.chosen = idx;
        if (q.opts[idx].correct) {
          qz.correct++;
          qz.combo++;
          this.rateSrs(q.item.id, 3);
        } else {
          qz.combo = 0;
          this.rateSrs(q.item.id, 1);
        }
        speakJa(q.item.word);
        this.render();
      });
    });
    this.root.querySelector("#btn-vquiz-next")?.addEventListener("click", () => {
      if (this.quizState.idx + 1 < this.quizState.questions.length) this.quizState.idx++;
      else this.quizState.finished = true;
      this.render();
    });
    this.root.querySelector("#btn-vquiz-restart")?.addEventListener("click", () => {
      this.startQuiz();
      this.render();
    });

    // Cram (typing) events
    const checkCram = () => {
      const cs = this.cramState;
      const inp = this.root.querySelector("#vcram-input");
      if (!cs || cs.answered || !inp) return;
      cs.userVal = inp.value;
      const item = cs.items[cs.idx];
      const u = normalizeKana(cs.userVal);
      const ok = Boolean(u) && (u === normalizeKana(item.word) || u === normalizeKana(item.reading));
      cs.answered = true;
      cs.lastOk = ok;
      if (ok) {
        cs.correct++;
        this.rateSrs(item.id, 3);
      } else {
        this.rateSrs(item.id, 1);
      }
      speakJa(item.word);
      this.render();
    };
    this.root.querySelector("#btn-vcram-check")?.addEventListener("click", checkCram);
    this.root.querySelector("#vcram-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        checkCram();
      }
    });
    this.root.querySelector("#btn-vcram-hint")?.addEventListener("click", () => {
      const item = this.cramState?.items[this.cramState.idx];
      if (!item) return;
      this.cramState.userVal = item.reading.slice(0, Math.max(1, Math.ceil(item.reading.length / 2)));
      this.render();
      this.root.querySelector("#vcram-input")?.focus();
    });
    this.root.querySelector("#btn-vcram-next")?.addEventListener("click", () => {
      const cs = this.cramState;
      if (cs.idx + 1 < cs.items.length) {
        cs.idx++;
        cs.answered = false;
        cs.userVal = "";
      } else {
        cs.finished = true;
      }
      this.render();
      setTimeout(() => this.root.querySelector("#vcram-input")?.focus(), 40);
    });
    this.root.querySelector("#btn-vcram-restart")?.addEventListener("click", () => {
      this.startCram();
      this.render();
    });

    // Translate events
    this.root.querySelector("#vtrans-input")?.addEventListener("input", (e) => {
      if (this.transState) this.transState.userDraft = e.target.value;
    });
    this.root.querySelector("#btn-vtrans-reveal")?.addEventListener("click", () => {
      if (!this.transState) return;
      this.transState.revealed = !this.transState.revealed;
      if (this.transState.revealed) this.recordActivity(4);
      this.render();
    });
    this.root.querySelector("#btn-vtrans-prev")?.addEventListener("click", () => {
      if (!this.transState) return;
      this.transState.idx = (this.transState.idx - 1 + this.transState.items.length) % this.transState.items.length;
      this.transState.revealed = false;
      this.transState.userDraft = "";
      this.render();
    });
    this.root.querySelector("#btn-vtrans-next")?.addEventListener("click", () => {
      if (!this.transState) return;
      this.transState.idx = (this.transState.idx + 1) % this.transState.items.length;
      this.transState.revealed = false;
      this.transState.userDraft = "";
      this.render();
    });

    // Chase (Nghe đuổi) events
    this.root.querySelector("#btn-chase-toggle")?.addEventListener("click", () => {
      if (this.chaseActive) {
        this.stopChase();
        this.render();
      } else {
        this.startChase();
      }
    });
    this.root.querySelector("#chase-rate-sel")?.addEventListener("change", (e) => {
      this.chaseRate = Number(e.target.value) || 0.9;
    });
    this.root.querySelector("#chk-chase-vi")?.addEventListener("change", (e) => {
      this.chaseSpeakVi = e.target.checked;
    });

    // Match game events
    this.root.querySelectorAll("[data-match-uid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ms = this.matchState;
        if (!ms || ms.finished) return;
        const uid = btn.dataset.matchUid;
        const clicked = ms.cards.find((c) => c.uid === uid);
        if (!clicked || ms.matchedPairs.has(clicked.pairId)) return;
        if (clicked.side === "jp") speakJa(clicked.text);

        if (!ms.selectedUid) {
          ms.selectedUid = uid;
          ms.wrongUids = [];
          this.render();
          return;
        }
        if (ms.selectedUid === uid) {
          ms.selectedUid = null;
          this.render();
          return;
        }
        const first = ms.cards.find((c) => c.uid === ms.selectedUid);
        ms.moves++;
        if (first && first.pairId === clicked.pairId && first.side !== clicked.side) {
          ms.matchedPairs.add(clicked.pairId);
          ms.selectedUid = null;
          ms.wrongUids = [];
          this.recordActivity(5);
          if (ms.matchedPairs.size === ms.cards.length / 2) {
            ms.finished = true;
            ms.elapsedSec = Math.floor((Date.now() - ms.startedAt) / 1000);
            clearInterval(this.matchTimer);
          }
          this.render();
        } else {
          ms.wrongUids = [ms.selectedUid, uid];
          ms.selectedUid = null;
          this.render();
          setTimeout(() => {
            if (this.matchState) {
              this.matchState.wrongUids = [];
              this.render();
            }
          }, 550);
        }
      });
    });
    this.root.querySelector("#btn-vmatch-restart")?.addEventListener("click", () => {
      this.startMatchGame();
      this.render();
    });

    // Kana tab events
    this.root.querySelectorAll("[data-kana-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.kanaSubMode = btn.dataset.kanaSub;
        this.render();
      });
    });
    this.root.querySelectorAll("[data-kana-script]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.kanaScript = btn.dataset.kanaScript;
        this.render();
      });
    });
    this.root.querySelectorAll("[data-kana-grp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.kanaGroup = btn.dataset.kanaGrp;
        this.render();
      });
    });
    this.root.querySelectorAll("[data-kana-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hit = ALL_KANA_104.find((x) => x[2] === btn.dataset.kanaPick);
        if (hit) {
          this.kanaSelected = hit;
          if (this.kanaSubMode === "write") this.render();
        }
      });
    });
    this.root.querySelector("#btn-kana-clear-canvas")?.addEventListener("click", () => {
      const c = this.root.querySelector("#kana-write-canvas");
      if (c) c.getContext("2d").clearRect(0, 0, c.width, c.height);
    });
    this.root.querySelector("#btn-kana-quiz-start")?.addEventListener("click", () => this.startKanaQuiz());
    this.root.querySelectorAll("[data-kq-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kq = this.kanaQuiz;
        const q = kq.questions[kq.idx];
        if (q.chosen >= 0) return;
        const idx = Number(btn.dataset.kqOpt);
        q.chosen = idx;
        if (q.opts[idx][2] === q.target[2]) {
          kq.correct++;
          this.recordActivity(4);
        }
        this.render();
      });
    });
    this.root.querySelector("#btn-kq-next")?.addEventListener("click", () => {
      const kq = this.kanaQuiz;
      if (kq.idx + 1 < kq.questions.length) {
        kq.idx++;
        this.render();
        speakJa(kq.questions[kq.idx].target[0], 0.85);
      } else {
        kq.finished = true;
        this.render();
      }
    });

    // Accent dictionary events
    this.root.querySelector("#btn-accent-search")?.addEventListener("click", () => {
      const val = this.root.querySelector("#accent-search-input")?.value;
      this.fetchAccent(val);
    });
    this.root.querySelector("#accent-search-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.fetchAccent(e.target.value);
      }
    });
    this.root.querySelectorAll("[data-accent-preset]").forEach((btn) => {
      btn.addEventListener("click", () => this.fetchAccent(btn.dataset.accentPreset));
    });

    // SRS Review events
    this.root.querySelector("#btn-srs-start")?.addEventListener("click", () => {
      this.srsQueue = this.getDueWords();
      this.srsIdx = 0;
      this.srsFlipped = false;
      this.render();
    });
    this.root.querySelector("#btn-srs-exit")?.addEventListener("click", () => {
      this.srsQueue = [];
      this.render();
    });
    this.root.querySelector("#srs-fc-card")?.addEventListener("click", (e) => {
      if (e.target.closest(".v-speak-btn")) return;
      this.srsFlipped = !this.srsFlipped;
      this.root.querySelector("#srs-fc-card")?.classList.toggle("flipped", this.srsFlipped);
    });
    this.root.querySelectorAll("[data-srs-rate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = Number(btn.dataset.srsRate);
        const card = this.srsQueue[this.srsIdx];
        if (card) this.rateSrs(card.id, q);
        if (this.srsIdx + 1 < this.srsQueue.length) {
          this.srsIdx++;
          this.srsFlipped = false;
        } else {
          this.srsQueue = [];
          this.showToast("🎉 Hoàn thành toàn bộ phiên ôn tập SRS hôm nay!", 2400);
        }
        this.render();
      });
    });
  }
}
