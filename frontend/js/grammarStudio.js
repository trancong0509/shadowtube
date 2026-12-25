import {
  conjugateVerb,
  N5_GRAMMAR_PATTERNS,
  parseCustomVerbInput,
  PARTICLE_LESSONS,
  VERB_FORMS,
  VERBS_ADVANCED,
  VERBS_BASIC,
} from "./grammarData.js?v=21";
import { KANJI_DATA } from "./kanjiData.js?v=12";
import { RADICALS_214 } from "./radicalsData.js?v=21";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeJp(str) {
  return String(str || "")
    .normalize("NFKC")
    .replace(/[\s。、！？!?.,・「」『』（）()]+/g, "")
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .trim();
}

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function speakJa(text, rate = 0.9) {
  if (!window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.rate = rate;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore
  }
}

const SAMPLE_SENTENCES = [
  "私は毎日図書館で日本語を勉強しています。",
  "昨日の夜、友達と美味しいラーメンを食べました。",
  "日本の夏はとても暑いですが、祭りが楽しいです。",
  "雨が降っているので、傘を持って出かけましょう。",
];

export class GrammarStudio {
  constructor(rootEl, showToast) {
    this.root = rootEl;
    this.showToast = showToast;
    this.initialized = false;

    this.topTab = "conjugation"; // 'conjugation' | 'particles' | 'sentence' | 'n5'

    // Verb conjugation state
    this.conjMode = "basic"; // 'basic' | 'advanced' | 'custom'
    this.selectedFormKeys = new Set(["masu", "te", "nai", "ta", "potential", "volitional"]);
    this.conjSession = null;
    this.customVerbInput = "食べる";
    this.customVerbGroup = "auto";
    this.refVerb = VERBS_BASIC[0];

    // Particles state
    this.particleLessonId = PARTICLE_LESSONS[0].id;
    this.particleShowFuri = true;
    this.particleSession = null;

    // Sentence Analyzer state
    this.sentenceInput = SAMPLE_SENTENCES[0];
    this.sentenceLoading = false;
    this.sentenceResult = null;
    this.sentenceError = "";

    // N5 Grammar Mindmap state
    this.grammarGroup = "all";
    this.grammarSearch = "";

    this.kanjiLookup = new Map(KANJI_DATA.map((k) => [k.kanji, k]));
    this.radicalLookup = new Map(RADICALS_214.map((r) => [r.radical, r]));

    this._onKeyDown = (e) => this.handleKeyDown(e);
  }

  init() {
    if (!this.initialized) {
      this.initialized = true;
      window.addEventListener("keydown", this._onKeyDown);
      this.startParticleSession(this.particleLessonId);
    }
    this.render();
  }

  // ==================== VERB CONJUGATION TRAINER ====================
  startConjSession() {
    const pool = this.conjMode === "advanced" ? VERBS_ADVANCED : VERBS_BASIC;
    const formKeys = Array.from(this.selectedFormKeys).filter((k) => k !== "dict");
    const activeForms = formKeys.length ? formKeys : ["masu", "te", "nai", "ta"];

    const questions = [];
    const shuffledVerbs = [...pool].sort(() => Math.random() - 0.5);
    for (let i = 0; i < 10; i++) {
      const verb = shuffledVerbs[i % shuffledVerbs.length];
      const fKey = activeForms[Math.floor(Math.random() * activeForms.length)];
      const formMeta = VERB_FORMS.find((f) => f.key === fKey);
      const allConj = conjugateVerb(verb);
      questions.push({
        verb,
        formKey: fKey,
        formMeta,
        expected: allConj[fKey],
        userInput: "",
        answered: false,
        ok: false,
      });
    }
    this.conjSession = { questions, idx: 0, correct: 0, finished: false };
    this.render();
    setTimeout(() => this.root.querySelector("#conj-answer-input")?.focus(), 40);
  }

  checkConjAnswer() {
    const sess = this.conjSession;
    if (!sess || sess.finished) return;
    const q = sess.questions[sess.idx];
    if (q.answered) return;
    const inp = this.root.querySelector("#conj-answer-input");
    q.userInput = (inp?.value || "").trim();
    const u = normalizeJp(q.userInput);
    const ok = Boolean(u) && (u === normalizeJp(q.expected.kanji) || u === normalizeJp(q.expected.reading));
    q.answered = true;
    q.ok = ok;
    if (ok) sess.correct++;
    speakJa(q.expected.kanji);
    this.render();
  }

  // ==================== PARTICLE TRAINER ====================
  startParticleSession(lessonId) {
    this.particleLessonId = lessonId;
    let pool = [];
    if (lessonId === "all") {
      pool = PARTICLE_LESSONS.flatMap((l) => l.questions.map((q) => ({ ...q, lessonTitle: l.title })));
    } else {
      const l = PARTICLE_LESSONS.find((x) => x.id === lessonId) || PARTICLE_LESSONS[0];
      pool = l.questions.map((q) => ({ ...q, lessonTitle: l.title }));
    }
    const questions = [...pool]
      .sort(() => Math.random() - 0.5)
      .slice(0, Math.min(10, pool.length))
      .map((q) => ({
        ...q,
        shuffledOpts: [...q.opts].sort(() => Math.random() - 0.5),
        chosen: "",
      }));
    this.particleSession = { questions, idx: 0, correct: 0, finished: false };
  }

  pickParticleOption(optVal) {
    const sess = this.particleSession;
    if (!sess || sess.finished) return;
    const q = sess.questions[sess.idx];
    if (q.chosen) return;
    q.chosen = optVal;
    if (optVal === q.ans) sess.correct++;
    const fullSentence = q.sentence.replace("（　）", q.ans);
    speakJa(fullSentence);
    this.render();
  }

  // ==================== SENTENCE ANALYZER ====================
  async runSentenceAnalysis(text) {
    const s = String(text ?? this.sentenceInput).trim();
    if (!s) {
      this.showToast("Vui lòng nhập một câu tiếng Nhật để phân tích!", 2000);
      return;
    }
    this.sentenceInput = s;
    this.sentenceLoading = true;
    this.sentenceError = "";
    this.render();

    try {
      const res = await fetch("/api/tools/analyze-sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentence: s }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || `HTTP ${res.status}`);
      }
      this.sentenceResult = await res.json();
    } catch (err) {
      this.sentenceError = err?.message || "Không thể phân tích câu lúc này.";
    } finally {
      this.sentenceLoading = false;
      this.render();
    }
  }

  handleKeyDown(e) {
    if (this.root.classList.contains("hidden")) return;
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;

    if (this.topTab === "particles" && this.particleSession && !this.particleSession.finished) {
      const q = this.particleSession.questions[this.particleSession.idx];
      if (/^[1-9]$/.test(e.key) && !q.chosen) {
        const idx = Number(e.key) - 1;
        if (q.shuffledOpts[idx]) {
          e.preventDefault();
          this.pickParticleOption(q.shuffledOpts[idx]);
        }
      } else if (e.key === "Enter" && q.chosen) {
        e.preventDefault();
        this.root.querySelector("#btn-part-next")?.click();
      }
    }
  }

  // ==================== RENDERING ====================
  render() {
    let bodyHtml = "";
    if (this.topTab === "particles") bodyHtml = this.renderParticlesTab();
    else if (this.topTab === "sentence") bodyHtml = this.renderSentenceTab();
    else if (this.topTab === "n5") bodyHtml = this.renderN5GrammarTab();
    else bodyHtml = this.renderConjugationTab();

    this.root.innerHTML = `
      <div class="kanji-header-card">
        <div class="kanji-header-top">
          <div>
            <h1 class="kanji-main-title">🧩 Nhai Ngữ pháp · Chia 12 thể · Trợ từ &amp; Phân tích câu</h1>
            <p class="kanji-main-sub">
              Luyện chia đủ <strong>12 thể động từ</strong> · Trắc nghiệm <strong>Trợ từ</strong> có giải thích · <strong>Phân tích câu Janome miễn phí</strong> · Tổng hợp <strong>Ngữ pháp N5</strong>
            </p>
          </div>
          <div class="kanji-mode-tabs" role="tablist">
            <button class="mode-tab ${this.topTab === "conjugation" ? "active" : ""}" data-g-tab="conjugation">⚡ Chia 12 thể động từ</button>
            <button class="mode-tab ${this.topTab === "particles" ? "active" : ""}" data-g-tab="particles">🎯 Luyện Trợ từ</button>
            <button class="mode-tab ${this.topTab === "sentence" ? "active" : ""}" data-g-tab="sentence">🔬 Phân tích câu</button>
            <button class="mode-tab ${this.topTab === "n5" ? "active" : ""}" data-g-tab="n5">🗺️ Ngữ pháp N5</button>
          </div>
        </div>
      </div>

      ${bodyHtml}
    `;

    this.bindEvents();
    if (this.topTab === "sentence" && !this.sentenceResult && !this.sentenceLoading && !this.sentenceError) {
      this.runSentenceAnalysis(this.sentenceInput);
    }
  }

  // ==================== TAB 1: 12-FORM VERB CONJUGATION ====================
  renderConjugationTab() {
    const modeBtns = `
      <div class="nhai-subbar">
        <div class="nhai-subpills">
          <button class="mini-pill-btn ${this.conjMode === "basic" ? "active" : ""}" data-conj-mode="basic">🟢 Cơ bản (N5–N4)</button>
          <button class="mini-pill-btn ${this.conjMode === "advanced" ? "active" : ""}" data-conj-mode="advanced">🔥 Nâng cao (N3–N1 &amp; Bẫy Nhóm 1)</button>
          <button class="mini-pill-btn ${this.conjMode === "custom" ? "active" : ""}" data-conj-mode="custom">✏️ Tự nhập &amp; Tra bảng 12 thể</button>
        </div>
      </div>
    `;

    if (this.conjMode === "custom") {
      const parsed = parseCustomVerbInput(this.customVerbInput, this.customVerbGroup);
      const conj = parsed ? conjugateVerb(parsed) : null;
      const rowsHtml = conj
        ? VERB_FORMS.map(
            (f) => `
            <div class="conj-table-row">
              <div class="ctr-meta">
                <strong>${escapeHtml(f.name)}</strong>
                <small>${escapeHtml(f.jp)} · ${escapeHtml(f.desc)}</small>
              </div>
              <div class="ctr-val">
                <strong>${escapeHtml(conj[f.key].kanji)}</strong>
                ${conj[f.key].reading !== conj[f.key].kanji ? `<span>(${escapeHtml(conj[f.key].reading)})</span>` : ""}
              </div>
              <button class="mini-pill-btn g-speak-btn" data-gspeak="${escapeHtml(conj[f.key].kanji)}">🔊</button>
            </div>
          `
          ).join("")
        : "";

      const quickVerbs = [...VERBS_BASIC.slice(0, 8), ...VERBS_ADVANCED.slice(0, 4)]
        .map((v) => `<button class="mini-pill-btn" data-quick-verb="${escapeHtml(v.dict)}">${escapeHtml(v.dict)} (${escapeHtml(v.meaning.split("(")[0].trim())})</button>`)
        .join("");

      return `
        ${modeBtns}
        <div class="nhai-panel-card">
          <h2 class="nhai-section-title">✏️ Nhập bất kỳ động từ tiếng Nhật nào (thể từ điển hoặc thể ます) để chia ngay 12 thể</h2>
          <div class="url-input-group" style="margin:12px 0;">
            <input id="custom-verb-input" type="text" class="url-input" placeholder="Nhập động từ (vd: 食べる, 書きます, 勉強する, 帰る, 来る)..." value="${escapeHtml(this.customVerbInput)}" />
            <select id="custom-verb-group" class="select-input" style="width:auto;">
              <option value="auto" ${this.customVerbGroup === "auto" ? "selected" : ""}>Tự nhận diện nhóm</option>
              <option value="1" ${this.customVerbGroup === "1" ? "selected" : ""}>Nhóm 1 (五段)</option>
              <option value="2" ${this.customVerbGroup === "2" ? "selected" : ""}>Nhóm 2 (一段)</option>
              <option value="3" ${this.customVerbGroup === "3" ? "selected" : ""}>Nhóm 3 (する / 来る)</option>
            </select>
            <button id="btn-custom-verb-go" class="btn-primary">Chia 12 thể</button>
          </div>
          <div class="nhai-subpills" style="margin-bottom:14px;">${quickVerbs}</div>
          ${
            parsed
              ? `<div class="conj-header-pill">Động từ gốc: <strong>${escapeHtml(parsed.dict)}</strong> · <span class="kanji-lesson-badge">Nhóm ${parsed.group}</span> · ${escapeHtml(parsed.meaning)}</div>
                 <div class="conj-table-list">${rowsHtml}</div>`
              : `<div class="transcript-empty">Nhập một động từ tiếng Nhật để xem trọn bộ 12 thể chia.</div>`
          }
        </div>
      `;
    }

    const formCheckboxes = VERB_FORMS.filter((f) => f.key !== "dict")
      .map(
        (f) => `
        <button class="kanji-lesson-pill ${this.selectedFormKeys.has(f.key) ? "active" : ""}" data-toggle-form="${f.key}" title="${escapeHtml(f.desc)}">
          ${this.selectedFormKeys.has(f.key) ? "✓ " : ""}${escapeHtml(f.name)}
        </button>
      `
      )
      .join("");

    let arenaHtml = "";
    if (!this.conjSession) {
      arenaHtml = `
        <div class="nhai-panel-card nhai-center-card">
          <div style="font-size:2.4rem;">⚡</div>
          <h2>Sẵn sàng luyện chia động từ (${this.conjMode === "advanced" ? "Nâng cao N3–N1" : "Cơ bản N5–N4"})?</h2>
          <p class="nhai-section-sub">Chọn các thể muốn luyện ở phía trên, sau đó bấm Bắt đầu (10 câu / lượt, chấp nhận cả Kanji &amp; Hiragana).</p>
          <button id="btn-conj-start" class="btn-primary">▶ Bắt đầu luyện 10 câu</button>
        </div>
      `;
    } else if (this.conjSession.finished) {
      const pct = Math.round((this.conjSession.correct / this.conjSession.questions.length) * 100);
      arenaHtml = `
        <div class="nhai-panel-card nhai-center-card">
          <div style="font-size:2.6rem;">${pct >= 80 ? "🏆" : "🎯"}</div>
          <h2>Hoàn thành luyện chia động từ: ${this.conjSession.correct} / ${this.conjSession.questions.length} (${pct}%)</h2>
          <button id="btn-conj-start" class="btn-primary">🔁 Luyện lượt mới</button>
        </div>
      `;
    } else {
      const q = this.conjSession.questions[this.conjSession.idx];
      arenaHtml = `
        <div class="nhai-panel-card nhai-arena-card">
          <div class="fc-topbar">
            <span class="dictation-stats">Câu ${this.conjSession.idx + 1} / ${this.conjSession.questions.length} · Đúng ${this.conjSession.correct}</span>
            <span class="kanji-lesson-badge">Nhóm ${q.verb.group}</span>
          </div>
          <div class="nhai-quiz-prompt">
            <span class="conj-target-badge">Chuyển sang: ${escapeHtml(q.formMeta.name)} (${escapeHtml(q.formMeta.jp)})</span>
            <div class="vfc-main-text">${escapeHtml(q.verb.dict)}</div>
            <div class="vfc-sub-reading">${escapeHtml(q.verb.reading)} · ${escapeHtml(q.verb.meaning)}</div>
            <button class="mini-pill-btn g-speak-btn" data-gspeak="${escapeHtml(q.verb.dict)}">🔊 Nghe từ gốc</button>
          </div>
          <div class="nhai-cram-input-row">
            <input id="conj-answer-input" type="text" class="url-input" placeholder="Nhập thể ${escapeHtml(q.formMeta.name)} (Kanji hoặc Hiragana)..." value="${escapeHtml(q.userInput)}" ${q.answered ? "disabled" : ""} />
            ${
              !q.answered
                ? `<button id="btn-conj-check" class="btn-primary">Kiểm tra (Enter)</button>`
                : `<button id="btn-conj-next" class="btn-primary">${this.conjSession.idx + 1 < this.conjSession.questions.length ? "Câu tiếp theo →" : "Xem tổng kết →"}</button>`
            }
          </div>
          ${
            q.answered
              ? `<div class="status-banner ${q.ok ? "success" : "error"}" style="margin-top:12px;">
                  ${q.ok ? "✅ Chính xác tuyệt đối!" : "❌ Chưa đúng!"} Đáp án: <strong>${escapeHtml(q.expected.kanji)}</strong> (${escapeHtml(q.expected.reading)})
                  <button class="mini-pill-btn g-speak-btn" data-gspeak="${escapeHtml(q.expected.kanji)}" style="margin-left:8px;">🔊 Nghe đáp án</button>
                  <br/><small>💡 ${escapeHtml(q.formMeta.desc)}</small>
                </div>`
              : ""
          }
        </div>
      `;
    }

    return `
      ${modeBtns}
      <div class="nhai-panel-card" style="margin-bottom:14px;">
        <div style="font-size:0.82rem;font-weight:700;color:var(--text-muted);margin-bottom:8px;">Chọn các thể động từ muốn luyện (${this.selectedFormKeys.size} thể đang bật):</div>
        <div class="kanji-lesson-strip">${formCheckboxes}</div>
      </div>
      ${arenaHtml}
    `;
  }

  // ==================== TAB 2: PARTICLES QUIZ & GUIDE ====================
  renderParticlesTab() {
    const lessonPills = [
      ...PARTICLE_LESSONS.map((l) => ({ id: l.id, label: l.title })),
      { id: "all", label: "🔥 Ôn tập tổng hợp (Tất cả)" },
    ]
      .map(
        (p) =>
          `<button class="kanji-lesson-pill ${this.particleLessonId === p.id ? "active" : ""}" data-part-lesson="${p.id}">${escapeHtml(p.label)}</button>`
      )
      .join("");

    const sess = this.particleSession;
    let quizHtml = "";
    if (sess?.finished) {
      const pct = Math.round((sess.correct / sess.questions.length) * 100);
      quizHtml = `
        <div class="nhai-panel-card nhai-center-card">
          <div style="font-size:2.6rem;">${pct >= 80 ? "🏆" : "🎯"}</div>
          <h2>Hoàn thành bài Trợ từ: ${sess.correct} / ${sess.questions.length} (${pct}%)</h2>
          <button id="btn-part-restart" class="btn-primary">🔁 Làm lại bài này</button>
        </div>
      `;
    } else if (sess?.questions?.length) {
      const q = sess.questions[sess.idx];
      const answered = Boolean(q.chosen);
      const displaySent = answered
        ? q.sentence.replace("（　）", `<span class="part-filled ${q.chosen === q.ans ? "ok" : "wrong"}">${escapeHtml(q.ans)}</span>`)
        : q.sentence.replace("（　）", `<span class="part-blank">（　）</span>`);

      const optsHtml = q.shuffledOpts
        .map((o, i) => {
          let cls = "part-opt-btn";
          if (answered) {
            if (o === q.ans) cls += " correct";
            else if (o === q.chosen) cls += " wrong";
          }
          return `<button class="${cls}" data-part-opt="${escapeHtml(o)}" ${answered ? "disabled" : ""}><kbd>${i + 1}</kbd><span>${escapeHtml(o)}</span></button>`;
        })
        .join("");

      quizHtml = `
        <div class="part-arena-card">
          <div class="fc-topbar">
            <span class="part-progress-txt">Câu ${sess.idx + 1} / ${sess.questions.length} · Đúng ${sess.correct}</span>
            <div style="display:flex;gap:8px;align-items:center;">
              <button id="btn-part-furi" class="mini-pill-btn">${this.particleShowFuri ? "Ẩn Hiragana" : "Hiện Hiragana"}</button>
              <button class="mini-pill-btn g-speak-btn" data-gspeak="${escapeHtml(q.sentence.replace("（　）", q.ans))}">🔊 Nghe câu</button>
            </div>
          </div>

          <div class="part-sentence-box">
            <div class="part-sentence-main">${displaySent}</div>
            ${this.particleShowFuri ? `<div class="part-sentence-read">${escapeHtml(q.reading)}</div>` : ""}
            <div class="part-sentence-vi">${escapeHtml(q.vi)}</div>
          </div>

          <div class="part-options-row">${optsHtml}</div>

          ${
            answered
              ? `<div class="part-explain-box ${q.chosen === q.ans ? "ok" : "wrong"}">
                  <div>
                    <strong>${q.chosen === q.ans ? "✅ Chính xác!" : `❌ Đáp án đúng là「${escapeHtml(q.ans)}」`}</strong>
                    <p>${escapeHtml(q.exp)}</p>
                  </div>
                  <button id="btn-part-next" class="btn-primary">${sess.idx + 1 < sess.questions.length ? "Câu tiếp theo (Enter) →" : "Xem kết quả →"}</button>
                </div>`
              : `<div class="part-kbd-hint">💡 Dùng phím số <strong>1–4</strong> để chọn nhanh · <strong>Enter</strong> sang câu tiếp</div>`
          }
        </div>
      `;
    }

    const activeLesson = PARTICLE_LESSONS.find((l) => l.id === this.particleLessonId);
    const guideItems = activeLesson ? activeLesson.guide : PARTICLE_LESSONS.flatMap((l) => l.guide);
    const guideHtml = guideItems
      .map(
        (g) => `
        <div class="part-guide-card">
          <div class="pgc-badge">${escapeHtml(g.p)}</div>
          <div>
            <p>${escapeHtml(g.desc)}</p>
            <small>Ví dụ: ${escapeHtml(g.ex)}</small>
          </div>
        </div>
      `
      )
      .join("");

    return `
      <div class="nhai-panel-card" style="margin-bottom:14px;">
        <div class="kanji-lesson-strip">${lessonPills}</div>
      </div>
      ${quizHtml}
      <div class="nhai-panel-card" style="margin-top:14px;">
        <h3 class="nhai-section-title">📘 Cẩm nang cách dùng trợ từ</h3>
        <div class="part-guide-list">${guideHtml}</div>
      </div>
    `;
  }

  // ==================== TAB 3: SENTENCE ANALYZER (JANOME) ====================
  renderSentenceTab() {
    const sampleBtns = SAMPLE_SENTENCES.map(
      (s, i) => `<button class="mini-pill-btn" data-sample-sent="${i}">Mẫu ${i + 1}: ${escapeHtml(s.slice(0, 18))}...</button>`
    ).join("");

    let resultHtml = "";
    if (this.sentenceLoading) {
      resultHtml = `<div class="nhai-panel-card"><div class="transcript-empty">⏳ Đang phân tích từ loại, ngữ pháp, Furigana &amp; dịch tiếng Việt...</div></div>`;
    } else if (this.sentenceError) {
      resultHtml = `<div class="status-banner error">${escapeHtml(this.sentenceError)}</div>`;
    } else if (this.sentenceResult?.tokens?.length) {
      const r = this.sentenceResult;

      const tokensHtml = r.tokens
        .map(
          (t) => `
          <div class="sa-token-card pos-${escapeHtml(t.pos_key)}">
            <div class="sat-top">
              <strong class="sat-surface">${escapeHtml(t.surface)}</strong>
              <span class="sat-pos">${escapeHtml(t.pos_vi)}</span>
            </div>
            ${t.reading ? `<div class="sat-read">${escapeHtml(t.reading)} · ${escapeHtml(t.romaji)}</div>` : `<div class="sat-read">${escapeHtml(t.romaji)}</div>`}
            ${t.base_form ? `<div class="sat-base">Thể gốc: <strong>${escapeHtml(t.base_form)}</strong></div>` : ""}
            ${t.role ? `<div class="sat-role">${escapeHtml(t.role)}</div>` : ""}
          </div>
        `
        )
        .join("");

      const chunksHtml = (r.chunks || [])
        .map(
          (ch) => `
          <div class="sa-chunk-box">
            <div class="sac-jp">${escapeHtml(ch.text)}</div>
            <div class="sac-read">${escapeHtml(ch.reading)}</div>
            <div class="sac-vi">${escapeHtml(ch.meaning || "")}</div>
          </div>
        `
        )
        .join("");

      const kanjiCardsHtml = (r.kanji_list || [])
        .map((ch) => {
          const kInfo = this.kanjiLookup.get(ch);
          const rInfo = this.radicalLookup.get(ch);
          return `
            <div class="sa-kanji-chip">
              <span class="sak-glyph">${escapeHtml(ch)}</span>
              <div class="sak-info">
                <strong>${escapeHtml(kInfo?.hanViet || rInfo?.hanViet || "Kanji")}</strong>
                <small>${escapeHtml(kInfo ? `音: ${kInfo.on} · 訓: ${kInfo.kun}` : rInfo ? rInfo.meaning : "Chữ Hán")}</small>
              </div>
            </div>
          `;
        })
        .join("");

      resultHtml = `
        <div class="nhai-panel-card" style="margin-top:14px;">
          <div class="sa-hero-row">
            <div>
              <div class="sa-sent-big">${escapeHtml(r.sentence)}</div>
              <div class="sa-sent-read">${escapeHtml(r.reading)}</div>
              <div class="sa-sent-romaji">${escapeHtml(r.romaji)}</div>
              <div class="sa-sent-vi">🇻🇳 ${escapeHtml(r.translation || "(Chưa dịch được)")}</div>
            </div>
            <button class="btn-primary g-speak-btn" data-gspeak="${escapeHtml(r.sentence)}">🔊 Nghe cả câu</button>
          </div>

          <h3 class="nhai-sub-head">1. Phân tích cụm từ (Bunsetsu) &amp; nghĩa từng cụm</h3>
          <div class="sa-chunks-row">${chunksHtml}</div>

          <h3 class="nhai-sub-head">2. Phân tách từ loại, vai trò ngữ pháp &amp; thể gốc</h3>
          <div class="sa-legend">
            <span class="sa-leg pos-noun">Danh từ</span>
            <span class="sa-leg pos-verb">Động từ</span>
            <span class="sa-leg pos-adj">Tính từ</span>
            <span class="sa-leg pos-particle">Trợ từ</span>
            <span class="sa-leg pos-aux">Trợ động từ</span>
            <span class="sa-leg pos-adv">Phó từ</span>
          </div>
          <div class="sa-tokens-grid">${tokensHtml}</div>

          ${
            kanjiCardsHtml
              ? `<h3 class="nhai-sub-head">3. Chữ Kanji xuất hiện trong câu (${r.kanji_list.length} chữ)</h3>
                 <div class="sa-kanji-row">${kanjiCardsHtml}</div>`
              : ""
          }
        </div>
      `;
    }

    return `
      <div class="nhai-panel-card">
        <h2 class="nhai-section-title">🔬 Phân tích câu tiếng Nhật tự động (Miễn phí · Không tốn AI credit)</h2>
        <p class="nhai-section-sub">Dán bất kỳ câu tiếng Nhật nào để tách cụm ngữ pháp, xác định Chủ đề/Tân ngữ/Vị ngữ, thể gốc động từ, Furigana và Hán Việt.</p>
        <textarea id="sa-input-textarea" class="srt-textarea" rows="3" placeholder="Nhập hoặc dán câu tiếng Nhật vào đây...">${escapeHtml(this.sentenceInput)}</textarea>
        <div class="nhai-next-row" style="margin-top:10px;">
          <div class="nhai-subpills">${sampleBtns}</div>
          <button id="btn-sa-analyze" class="btn-primary" ${this.sentenceLoading ? "disabled" : ""}>🔬 Phân tích câu ngay</button>
        </div>
      </div>
      ${resultHtml}
    `;
  }

  // ==================== TAB 4: N5 GRAMMAR REFERENCE ====================
  renderN5GrammarTab() {
    const groups = ["all", ...Array.from(new Set(N5_GRAMMAR_PATTERNS.map((p) => p.group)))];
    const groupBtns = groups
      .map(
        (g) =>
          `<button class="kanji-lesson-pill ${this.grammarGroup === g ? "active" : ""}" data-gr-group="${escapeHtml(g)}">${g === "all" ? `Tất cả (${N5_GRAMMAR_PATTERNS.length})` : escapeHtml(g)}</button>`
      )
      .join("");

    const q = stripAccents(this.grammarSearch.trim());
    const filtered = N5_GRAMMAR_PATTERNS.filter((p) => {
      if (this.grammarGroup !== "all" && p.group !== this.grammarGroup) return false;
      if (!q) return true;
      return stripAccents(`${p.group} ${p.formula} ${p.meaning} ${p.note} ${p.ex} ${p.exVi}`).includes(q);
    });

    const cardsHtml = filtered
      .map(
        (p) => `
        <article class="n5-gram-card">
          <div class="ngc-top">
            <span class="kanji-lesson-badge">${escapeHtml(p.group)}</span>
            <button class="mini-pill-btn g-speak-btn" data-gspeak="${escapeHtml(p.ex)}">🔊 Nghe ví dụ</button>
          </div>
          <h3 class="ngc-formula">${escapeHtml(p.formula)}</h3>
          <div class="ngc-meaning">👉 ${escapeHtml(p.meaning)}</div>
          <p class="ngc-note">${escapeHtml(p.note)}</p>
          <div class="ngc-example">
            <div class="ngc-ex-jp">${escapeHtml(p.ex)}</div>
            <div class="ngc-ex-vi">${escapeHtml(p.exVi)}</div>
          </div>
        </article>
      `
      )
      .join("");

    return `
      <div class="nhai-panel-card" style="margin-bottom:14px;">
        <div class="ng-legend-strip">
          <span><strong>Ký hiệu:</strong></span>
          <span><code>N</code> Danh từ</span>
          <span><code>V</code> Động từ</span>
          <span><code>Aい</code> Tính từ đuôi い</span>
          <span><code>Aな</code> Tính từ đuôi な</span>
          <span><code>S</code> Mệnh đề / Câu</span>
        </div>
        <div class="kanji-filter-row" style="margin-top:10px;">
          <input id="gr-search-input" type="search" class="kanji-search-input" placeholder="Tìm mẫu ngữ pháp (vd: てください, たい, より, ながら)..." value="${escapeHtml(this.grammarSearch)}" />
          <div class="kanji-lesson-strip">${groupBtns}</div>
        </div>
      </div>
      <div class="n5-gram-grid">${cardsHtml || `<div class="transcript-empty" style="grid-column:1/-1;">Không tìm thấy mẫu ngữ pháp nào khớp từ khóa.</div>`}</div>
    `;
  }

  // ==================== EVENTS ====================
  bindEvents() {
    this.root.querySelectorAll("[data-g-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.topTab = btn.dataset.gTab;
        this.render();
      });
    });

    this.root.querySelectorAll(".g-speak-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakJa(btn.dataset.gspeak);
      });
    });

    // Conjugation events
    this.root.querySelectorAll("[data-conj-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.conjMode = btn.dataset.conjMode;
        this.conjSession = null;
        this.render();
      });
    });
    this.root.querySelectorAll("[data-toggle-form]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.toggleForm;
        if (this.selectedFormKeys.has(key)) {
          if (this.selectedFormKeys.size > 1) this.selectedFormKeys.delete(key);
        } else {
          this.selectedFormKeys.add(key);
        }
        this.render();
      });
    });
    this.root.querySelector("#btn-conj-start")?.addEventListener("click", () => this.startConjSession());
    this.root.querySelector("#btn-conj-check")?.addEventListener("click", () => this.checkConjAnswer());
    this.root.querySelector("#conj-answer-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.checkConjAnswer();
      }
    });
    this.root.querySelector("#btn-conj-next")?.addEventListener("click", () => {
      if (this.conjSession.idx + 1 < this.conjSession.questions.length) {
        this.conjSession.idx++;
      } else {
        this.conjSession.finished = true;
      }
      this.render();
      setTimeout(() => this.root.querySelector("#conj-answer-input")?.focus(), 40);
    });

    this.root.querySelector("#btn-custom-verb-go")?.addEventListener("click", () => {
      this.customVerbInput = this.root.querySelector("#custom-verb-input")?.value.trim() || "";
      this.customVerbGroup = this.root.querySelector("#custom-verb-group")?.value || "auto";
      this.render();
    });
    this.root.querySelector("#custom-verb-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.customVerbInput = e.target.value.trim();
        this.render();
      }
    });
    this.root.querySelector("#custom-verb-group")?.addEventListener("change", (e) => {
      this.customVerbGroup = e.target.value;
      this.render();
    });
    this.root.querySelectorAll("[data-quick-verb]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.customVerbInput = btn.dataset.quickVerb;
        this.customVerbGroup = "auto";
        this.render();
      });
    });

    // Particles events
    this.root.querySelectorAll("[data-part-lesson]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.startParticleSession(btn.dataset.partLesson);
        this.render();
      });
    });
    this.root.querySelectorAll("[data-part-opt]").forEach((btn) => {
      btn.addEventListener("click", () => this.pickParticleOption(btn.dataset.partOpt));
    });
    this.root.querySelector("#btn-part-next")?.addEventListener("click", () => {
      if (this.particleSession.idx + 1 < this.particleSession.questions.length) {
        this.particleSession.idx++;
      } else {
        this.particleSession.finished = true;
      }
      this.render();
    });
    this.root.querySelector("#btn-part-restart")?.addEventListener("click", () => {
      this.startParticleSession(this.particleLessonId);
      this.render();
    });
    this.root.querySelector("#btn-part-furi")?.addEventListener("click", () => {
      this.particleShowFuri = !this.particleShowFuri;
      this.render();
    });

    // Sentence Analyzer events
    this.root.querySelector("#sa-input-textarea")?.addEventListener("input", (e) => {
      this.sentenceInput = e.target.value;
    });
    this.root.querySelector("#btn-sa-analyze")?.addEventListener("click", () => {
      const val = this.root.querySelector("#sa-input-textarea")?.value;
      this.runSentenceAnalysis(val);
    });
    this.root.querySelectorAll("[data-sample-sent]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = SAMPLE_SENTENCES[Number(btn.dataset.sampleSent)];
        if (s) this.runSentenceAnalysis(s);
      });
    });

    // N5 Grammar events
    this.root.querySelectorAll("[data-gr-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.grammarGroup = btn.dataset.grGroup;
        this.render();
      });
    });
    const grSearch = this.root.querySelector("#gr-search-input");
    if (grSearch) {
      grSearch.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        this.grammarSearch = e.target.value;
        this.render();
        const ni = this.root.querySelector("#gr-search-input");
        if (ni) {
          ni.focus();
          ni.setSelectionRange(pos, pos);
        }
      });
    }
  }
}
