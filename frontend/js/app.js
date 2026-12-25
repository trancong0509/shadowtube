import { YouTubePlayerController } from "./youtubePlayer.js?v=13";
import { evaluateDictation, generateNextHint } from "./dictation.js?v=13";
import { VoiceRecorder } from "./recorder.js?v=13";
import { KanjiStudio } from "./kanji.js?v=21";
import { LocalCourseStudio } from "./course.js?v=17";
import { PronunciationChecker } from "./pronunciation.js?v=20";
import { VocabStudio } from "./vocabStudio.js?v=21";
import { GrammarStudio } from "./grammarStudio.js?v=21";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const SPEEDS = [0.5, 0.65, 0.75, 0.85, 1, 1.25, 1.5];
const LS_LESSONS_KEY = "shadowtube_lessons_v1";
const LS_DELETED_KEY = "shadowtube_deleted_ids_v1";

const state = {
  view: "studio", // 'studio' | 'library'
  mode: "shadowing", // 'shadowing' | 'speaking' | 'dictation'
  lessons: [],
  lesson: null,
  activeIdx: 0,
  duration: 0,
  currentTime: 0,
  isPlaying: false,

  // Shadowing toggles
  hideVideo: false,
  autoPause: false,
  loopSentence: false,
  showMainTrans: true,
  showMainFurigana: false, // Matches screenshot default (crossed-eye Furigana toggleable with 1 click)
  showTrTrans: true,
  showTrFurigana: false,
  autoScroll: true,
  filterFlaggedOnly: false,
  theaterMode: false,
  darkMode: false,
  speed: 1,

  // Internal playback sync guards
  hasStarted: false,
  autoPausedForIdx: -1,
  loopTargetIdx: 0,
  seekGuardUntil: 0,
  inActiveSentence: false,

  // Guided Speaking Mode ('Nói từng câu') state
  speakPassThreshold: Number(localStorage.getItem("shadowtube_speak_threshold_v1") || 70),
  speakAutoMic: localStorage.getItem("shadowtube_speak_automic_v1") !== "0",
  speakPausedForIdx: -1,
  speakPhase: "idle", // 'idle' | 'playing' | 'ready' | 'listening' | 'evaluating' | 'passed' | 'retry'
  speakSessionPassed: new Set(),

  // Dictation state per lesson
  dictationSolved: new Set(),
  dictationRevealed: new Set(),
};

const recorder = new VoiceRecorder();
const pronChecker = new PronunciationChecker();
const lookupCache = new Map();
let player = null;
let kanjiStudio = null;
let vocabStudio = null;
let grammarStudio = null;
let courseStudio = null;
let toastTimer = null;
let videoRevealTimer = null;
let ipadUnlockTimer = null;
let speakAutoMicTimer = null;
let speakAutoNextTimer = null;
let activeLookupToken = 0;
let currentPopoverWord = "";
const IS_IOS_OR_IPAD = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// ===================== HELPERS =====================
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatSrtTime(sec) {
  const msTotal = Math.max(0, Math.round((Number(sec) || 0) * 1000));
  const hrs = Math.floor(msTotal / 3600000);
  const mins = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function showToast(msg, ms = 2400) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
}

function setBanner(el, type, msg) {
  if (!msg) {
    el.className = "status-banner hidden";
    el.textContent = "";
    return;
  }
  el.className = `status-banner ${type}`;
  el.textContent = msg;
}

function renderChunkRubyHtml(chunk) {
  const segs = chunk?.segments;
  if (!Array.isArray(segs) || !segs.length) {
    return escapeHtml(chunk?.text || "");
  }
  return segs
    .map((seg) => {
      if (seg.r) {
        return `<ruby>${escapeHtml(seg.t)}<rt>${escapeHtml(seg.r)}</rt></ruby>`;
      }
      return escapeHtml(seg.t);
    })
    .join("");
}

function getSentenceReading(sentence) {
  if (!sentence?.chunks) return "";
  return sentence.chunks.map((c) => c.reading || c.text).join("");
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.detail || `Lỗi máy chủ (${res.status})`);
  }
  return data;
}

// ===================== VIEW SWITCHING =====================
function showView(viewName) {
  state.view = viewName;
  $$(".taskbar-tab").forEach((tab) => {
    const active = tab.dataset.nav === viewName;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  if (viewName !== "studio") {
    player?.pause();
    stopPronunciationIfListening();
  }
  if (viewName !== "kanji") {
    kanjiStudio?.pauseClock?.();
  }
  if (viewName !== "vocab") {
    vocabStudio?.pauseAudio?.();
  }
  if (viewName !== "course") {
    courseStudio?.pauseMedia?.();
  }

  $("#studio-view").classList.toggle("hidden", viewName !== "studio");
  $("#library-view").classList.toggle("hidden", viewName !== "library");
  $("#kanji-view").classList.toggle("hidden", viewName !== "kanji");
  $("#vocab-view").classList.toggle("hidden", viewName !== "vocab");
  $("#grammar-view").classList.toggle("hidden", viewName !== "grammar");
  $("#course-view").classList.toggle("hidden", viewName !== "course");

  if (viewName === "library") {
    $("#btn-return-studio").classList.toggle("hidden", !state.lesson);
    refreshLibraryList();
  } else if (viewName === "kanji") {
    kanjiStudio?.init();
  } else if (viewName === "vocab") {
    vocabStudio?.init();
  } else if (viewName === "grammar") {
    grammarStudio?.init();
  } else if (viewName === "course") {
    courseStudio?.init();
  }
}

// ===================== LOCAL PERSISTENCE (VERCEL-SAFE) =====================
function readLocalLessons() {
  try {
    const raw = localStorage.getItem(LS_LESSONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalLessons(list) {
  try {
    localStorage.setItem(LS_LESSONS_KEY, JSON.stringify(list));
  } catch {
    // Storage quota exceeded or restricted mode
  }
}

function readDeletedIds() {
  try {
    const raw = localStorage.getItem(LS_DELETED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function writeDeletedIds(idSet) {
  try {
    localStorage.setItem(LS_DELETED_KEY, JSON.stringify(Array.from(idSet)));
  } catch {
    // Ignore storage errors
  }
}

function upsertLocalLesson(lesson) {
  if (!lesson?.id) return;
  const list = readLocalLessons();
  const idx = list.findIndex((item) => item.id === lesson.id);
  if (idx >= 0) {
    list[idx] = lesson;
  } else {
    list.unshift(lesson);
  }
  writeLocalLessons(list);
  const del = readDeletedIds();
  if (del.delete(lesson.id)) writeDeletedIds(del);
}

function removeLocalLesson(lessonId) {
  const list = readLocalLessons().filter((item) => item.id !== lessonId);
  writeLocalLessons(list);
  const del = readDeletedIds();
  del.add(lessonId);
  writeDeletedIds(del);
}

function toLessonSummary(lesson) {
  const sentences = lesson.sentences || [];
  const flaggedCount = sentences.filter((s) => s.flagged).length;
  const duration = sentences.length ? Math.max(...sentences.map((s) => Number(s.end) || 0)) : 0;
  return {
    id: lesson.id,
    video_id: lesson.video_id,
    title: lesson.title,
    channel: lesson.channel,
    thumbnail: lesson.thumbnail,
    language: lesson.language || "ja",
    sentence_count: sentences.length,
    flagged_count: flaggedCount,
    duration: Math.round(duration * 10) / 10,
    created_at: lesson.created_at || 0,
    updated_at: lesson.updated_at || 0,
  };
}

// ===================== LIBRARY LOGIC =====================
async function refreshLibraryList() {
  const localList = readLocalLessons();
  const deletedIds = readDeletedIds();
  const byId = new Map(localList.map((item) => [item.id, item]));

  try {
    const serverLessons = await apiJson("/api/seed-lessons");
    if (Array.isArray(serverLessons)) {
      let mergedAny = false;
      for (const srv of serverLessons) {
        if (srv?.id && !byId.has(srv.id) && !deletedIds.has(srv.id)) {
          byId.set(srv.id, srv);
          localList.push(srv);
          mergedAny = true;
        }
      }
      if (mergedAny) writeLocalLessons(localList);
    }
  } catch (err) {
    if (!localList.length) {
      showToast(`Không tải được thư viện: ${err.message}`);
    }
  }

  state.lessons = localList.map(toLessonSummary);
  renderLibraryGrid();
}

function renderLibraryGrid() {
  const grid = $("#lessons-grid");
  $("#library-count").textContent = `${state.lessons.length} bài học`;

  if (!state.lessons.length) {
    grid.innerHTML = `
      <div class="transcript-empty" style="grid-column: 1 / -1;">
        Chưa có video nào trong thư viện. Hãy dán một link YouTube ở phía trên để bắt đầu luyện Shadowing!
      </div>
    `;
    return;
  }

  grid.innerHTML = state.lessons
    .map(
      (item) => `
      <article class="lesson-card" data-open-lesson="${escapeHtml(item.id)}">
        <div class="lesson-thumb-wrap">
          <img src="${escapeHtml(item.thumbnail)}" alt="${escapeHtml(item.title)}" loading="lazy" />
          <span class="thumb-lang-pill">${escapeHtml((item.language || "ja").toUpperCase())}</span>
          <span class="thumb-duration-pill">${formatTime(item.duration)}</span>
        </div>
        <div class="lesson-card-body">
          <h3 class="lesson-card-title">${escapeHtml(item.title)}</h3>
          <p class="lesson-card-channel">${escapeHtml(item.channel || "YouTube")}</p>
          <div class="lesson-card-footer">
            <span>${item.sentence_count} câu${item.flagged_count ? ` · 🚩 ${item.flagged_count}` : ""}</span>
            <button class="delete-lesson-btn" data-delete-lesson="${escapeHtml(item.id)}" title="Xóa bài học">Xóa</button>
          </div>
        </div>
      </article>
    `
    )
    .join("");
}

async function inspectYouTubeUrl(url, els) {
  const trimmed = (url || "").trim();
  if (!trimmed) {
    setBanner(els.status, "error", "Vui lòng dán link hoặc ID video YouTube.");
    return;
  }
  setBanner(els.status, "loading", "Đang kiểm tra thông tin video và danh sách phụ đề trên YouTube...");
  els.preview.classList.add("hidden");
  try {
    const data = await apiJson("/api/youtube/inspect", {
      method: "POST",
      body: JSON.stringify({ url: trimmed }),
    });
    els.thumb.src = data.thumbnail;
    els.title.textContent = data.title;
    els.channel.textContent = data.channel;

    els.select.innerHTML = "";
    if (data.tracks && data.tracks.length) {
      els.warning.classList.add("hidden");
      data.tracks.forEach((tr) => {
        const opt = document.createElement("option");
        opt.value = tr.language_code;
        opt.textContent = `${tr.language} [${tr.language_code}] — ${tr.is_generated ? "Tự động" : "Thủ công"}`;
        els.select.appendChild(opt);
      });
      setBanner(els.status, "success", `Tìm thấy ${data.tracks.length} kênh phụ đề. Sẵn sàng nhúng!`);
    } else {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Không lấy tự động được";
      els.select.appendChild(opt);
      els.warning.textContent =
        data.track_error ||
        "Video này chưa có phụ đề sẵn. Bạn có thể dán bản chép lời YouTube hoặc file .SRT/.VTT.";
      els.warning.classList.remove("hidden");
      setBanner(els.status, "", "");
      els.onBlocked?.(data.video_id);
    }
    els.preview.classList.remove("hidden");
  } catch (err) {
    setBanner(els.status, "error", err.message);
  }
}

async function importYouTubeLesson({ url, langCode, autoTranslate, mergeSentences, statusEl, buttonEl, closeModalId, onBlocked }) {
  const trimmed = (url || "").trim();
  if (!trimmed) {
    setBanner(statusEl, "error", "Vui lòng dán link YouTube trước.");
    return;
  }
  buttonEl.disabled = true;
  setBanner(statusEl, "loading", "Đang tải phụ đề YouTube, tách cụm từ + Furigana và dịch tiếng Việt...");
  try {
    const lesson = await apiJson("/api/lessons/import-youtube", {
      method: "POST",
      body: JSON.stringify({
        url: trimmed,
        lang_code: langCode || null,
        auto_translate: autoTranslate,
        merge_sentences: mergeSentences,
      }),
    });
    setBanner(statusEl, "success", `Đã nhúng thành công "${lesson.title}" (${lesson.sentences.length} câu)!`);
    upsertLocalLesson(lesson);
    if (closeModalId) closeModal(closeModalId);
    await refreshLibraryList();
    openLesson(lesson);
    showToast(`Đã tạo bài học: ${lesson.title}`);
  } catch (err) {
    setBanner(statusEl, "error", err.message);
    onBlocked?.(trimmed);
  } finally {
    buttonEl.disabled = false;
  }
}

async function importManualLesson() {
  const url = $("#manual-yt-url").value.trim();
  const srt = $("#manual-srt-text").value.trim();
  const langCode = $("#manual-lang-select").value;
  const autoTranslate = $("#manual-opt-translate").checked;
  const statusEl = $("#manual-embed-status");
  const btn = $("#btn-manual-import");

  if (!url || !srt) {
    setBanner(statusEl, "error", "Vui lòng nhập cả link YouTube và nội dung phụ đề (.SRT / .VTT / [mm:ss]).");
    return;
  }

  btn.disabled = true;
  setBanner(statusEl, "loading", "Đang phân tích phụ đề, tách cụm từ và lưu bài học...");
  try {
    const lesson = await apiJson("/api/lessons/import-manual", {
      method: "POST",
      body: JSON.stringify({
        url,
        srt_content: srt,
        lang_code: langCode,
        auto_translate: autoTranslate,
      }),
    });
    setBanner(statusEl, "success", `Đã tạo thành công "${lesson.title}"!`);
    upsertLocalLesson(lesson);
    $("#manual-srt-text").value = "";
    await refreshLibraryList();
    openLesson(lesson);
    showToast(`Đã tạo bài học: ${lesson.title}`);
  } catch (err) {
    setBanner(statusEl, "error", err.message);
  } finally {
    btn.disabled = false;
  }
}

// ===================== STUDIO CORE =====================
async function openLessonById(lessonId) {
  const local = readLocalLessons().find((l) => l.id === lessonId);
  if (local) {
    openLesson(local);
    return;
  }
  try {
    const lesson = await apiJson(`/api/lessons/${encodeURIComponent(lessonId)}`);
    upsertLocalLesson(lesson);
    openLesson(lesson);
  } catch (err) {
    showToast(`Lỗi mở bài học: ${err.message}`);
  }
}

function openLesson(lesson) {
  state.lesson = lesson;
  state.activeIdx = 0;
  state.autoPausedForIdx = -1;
  state.speakPausedForIdx = -1;
  state.speakPhase = "idle";
  state.speakSessionPassed = new Set();
  state.dictationSolved = new Set();
  state.dictationRevealed = new Set();
  state.filterFlaggedOnly = false;
  recorder.clearAll();
  stopPronunciationIfListening();
  clearSpeakModeTimers();

  $("#btn-filter-flagged").classList.remove("active");
  $("#lesson-title").textContent = lesson.title || "YouTube Shadowing";
  $("#lesson-channel").textContent = lesson.channel || "YouTube";
  $("#lesson-lang-badge").textContent = (lesson.language || "ja").toUpperCase();
  $("#btn-open-youtube").href = `https://www.youtube.com/watch?v=${encodeURIComponent(lesson.video_id)}`;

  // Load crisp HD poster for initial screen before first play (with automatic hqdefault fallback)
  state.hasStarted = false;
  loadPlayerPoster(lesson.video_id, lesson.thumbnail);
  updatePlayButtonUI(false, false, false);

  // Enable Furigana button visually only when Japanese (still usable anytime)
  const isJa = (lesson.language || "ja") === "ja";
  $("#btn-toggle-furigana").classList.toggle("hidden", !isJa);
  $("#btn-tr-furigana").classList.toggle("hidden", !isJa);

  // Set default duration estimate from transcript until YouTube reports exact duration
  const lastEnd = lesson.sentences?.length ? Math.max(...lesson.sentences.map((s) => Number(s.end) || 0)) : 0;
  state.duration = lastEnd;

  showView("studio");
  renderTranscriptList();
  renderTimelineTicks();
  selectSentence(0, false);
  updateFlaggedCount();
  updateDictationStats();

  // Load real YouTube video into IFrame Player
  player.loadVideo(lesson.video_id, false);
}

function loadPlayerPoster(videoId, fallbackUrl) {
  const img = $("#player-poster-img");
  if (!img || !videoId) return;
  const maxRes = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
  const hq = fallbackUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  img.onload = () => {
    // YouTube returns a 120x90 grey placeholder when maxresdefault does not exist
    if (img.naturalWidth <= 120 && img.src !== hq) {
      img.src = hq;
    }
  };
  img.onerror = () => {
    if (img.src !== hq) img.src = hq;
  };
  img.src = maxRes;
}

function getSentences() {
  return state.lesson?.sentences || [];
}

function getActiveSentence() {
  const list = getSentences();
  return list[state.activeIdx] || null;
}

function renderTimelineTicks() {
  const container = $("#timeline-ticks");
  const list = getSentences();
  const dur = state.duration || (list.length ? list[list.length - 1].end : 0);
  if (!dur || !list.length) {
    container.innerHTML = "";
    return;
  }
  container.innerHTML = list
    .map((s) => {
      const pct = Math.min(99.5, Math.max(0.5, (s.start / dur) * 100));
      return `<span class="timeline-tick" style="left:${pct.toFixed(2)}%"></span>`;
    })
    .join("");
}

function renderTranscriptList() {
  const listEl = $("#transcript-list");
  const sentences = getSentences();
  const visible = state.filterFlaggedOnly ? sentences.filter((s) => s.flagged) : sentences;

  if (!visible.length) {
    listEl.innerHTML = `<div class="transcript-empty">${
      state.filterFlaggedOnly
        ? "Chưa có câu nào được đánh dấu 🚩. Nhấn biểu tượng cờ ở góc mỗi câu để lưu câu khó."
        : "Bài học chưa có câu phụ đề nào."
    }</div>`;
    return;
  }

  const isDictation = state.mode === "dictation";

  listEl.innerHTML = visible
    .map((s) => {
      const idx = s.index - 1;
      const isActive = idx === state.activeIdx;
      const isMasked = isDictation && !state.dictationSolved.has(idx) && !state.dictationRevealed.has(idx);
      const chipsHtml = (s.chunks || [{ text: s.text, segments: [{ t: s.text }] }])
        .map(
          (c) =>
            `<span class="phrase-chip" data-text="${escapeHtml(c.text)}" data-reading="${escapeHtml(
              c.reading || ""
            )}">${renderChunkRubyHtml(c)}</span>`
        )
        .join("");
      const transHtml =
        state.showTrTrans && s.translation
          ? `<div class="sentence-translation">${escapeHtml(s.translation)}</div>`
          : "";

      const pronRes = state.lesson ? pronChecker.getResult(state.lesson.id, idx) : null;
      const pronTier =
        pronRes && typeof pronRes.bestScore === "number"
          ? pronRes.bestScore >= 85
            ? "good"
            : pronRes.bestScore >= 60
              ? "warn"
              : "bad"
          : "";
      const pronBadgeHtml =
        pronRes && typeof pronRes.bestScore === "number"
          ? `<span class="pron-card-badge ${pronTier}" title="Điểm phát âm cao nhất câu này">🎤 ${pronRes.bestScore}%</span>`
          : "";

      return `
        <article class="sentence-card ${isActive ? "active" : ""} ${isMasked ? "masked-dictation" : ""}" data-idx="${idx}">
          <div class="sentence-card-top">
            <div class="sentence-badge-group">
              <span class="sentence-badge">#${s.index}</span>
              <span class="sentence-time-tag">${formatTime(s.start)}</span>
              ${pronBadgeHtml}
            </div>
            <button class="flag-btn ${s.flagged ? "flagged" : ""}" data-flag-idx="${idx}" title="Đánh dấu câu cần ôn lại">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
            </button>
          </div>
          <div class="sentence-chunks">${chipsHtml}</div>
          ${transHtml}
        </article>
      `;
    })
    .join("");

  applyFuriganaClasses();
}

function updateActiveTranscriptCard(shouldScroll = true) {
  $$(".sentence-card.active").forEach((el) => el.classList.remove("active"));
  const activeCard = $(`.sentence-card[data-idx="${state.activeIdx}"]`);
  if (activeCard) {
    activeCard.classList.add("active");
    if (shouldScroll && state.autoScroll) {
      activeCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
}

function renderFocusCard() {
  const s = getActiveSentence();
  const chunksEl = $("#focus-sentence-chunks");
  const transEl = $("#focus-sentence-translation");
  const overlayEl = $("#video-subtitle-overlay");
  const overlayText = $("#video-subtitle-text");
  const audioCaption = $("#audio-only-caption");

  hideWordPopover();

  if (!s) {
    chunksEl.innerHTML = `<span class="focus-sentence-translation">Chưa có phụ đề cho bài học này.</span>`;
    transEl.textContent = "";
    overlayEl.classList.add("empty");
    return;
  }

  // Shadowing Focus Card
  const pronRes = state.lesson ? pronChecker.getResult(state.lesson.id, state.activeIdx) : null;
  const chunks = s.chunks?.length ? s.chunks : [{ text: s.text, reading: "", segments: [{ t: s.text }] }];
  chunksEl.innerHTML = chunks
    .map((c, i) => {
      const pStatus = pronRes?.chunks?.[i]?.status || "";
      const pronCls = pStatus ? ` pron-${pStatus}` : "";
      return `<span class="focus-chunk${pronCls}" data-chunk-idx="${i}" data-text="${escapeHtml(c.text)}" data-reading="${escapeHtml(
        c.reading || ""
      )}">${renderChunkRubyHtml(c)}</span>`;
    })
    .join("");

  renderPronunciationUI(pronRes);

  const showTrans = state.showMainTrans && Boolean(s.translation);
  transEl.textContent = showTrans ? s.translation : "";
  transEl.classList.toggle("hidden", !showTrans);

  // Bottom video subtitle overlay (matches reference screenshot: Vietnamese translation when Translation is ON)
  if ((state.mode === "shadowing" || state.mode === "speaking") && showTrans && state.inActiveSentence) {
    overlayText.textContent = s.translation;
    overlayEl.classList.remove("empty");
  } else {
    overlayText.textContent = "";
    overlayEl.classList.add("empty");
  }

  // Hidden-video audio cover caption
  audioCaption.textContent = `Đang ở câu #${s.index} / ${getSentences().length} · ${formatTime(s.start)} – ${formatTime(s.end)}`;

  // Voice recording playback strip for this sentence
  const recUrl = recorder.getRecording(state.activeIdx);
  const recStrip = $("#recording-strip");
  if (recUrl) {
    $("#rec-audio").src = recUrl;
    recStrip.classList.remove("hidden");
  } else {
    recStrip.classList.add("hidden");
  }

  // Dictation Focus Card updates
  $("#dictation-badge").textContent = `#${s.index}`;
  const dictHintTrans = $("#dictation-translation-hint");
  if (showTrans) {
    dictHintTrans.textContent = `Gợi ý nghĩa: ${s.translation}`;
    dictHintTrans.classList.remove("hidden");
  } else {
    dictHintTrans.classList.add("hidden");
  }

  applyFuriganaClasses();
}

function selectSentence(idx, seekAndPlay = true) {
  const sentences = getSentences();
  if (!sentences.length) return;
  const clamped = Math.max(0, Math.min(sentences.length - 1, idx));
  const changed = clamped !== state.activeIdx;
  clearSpeakModeTimers();
  state.activeIdx = clamped;
  state.loopTargetIdx = clamped;
  state.autoPausedForIdx = -1;
  state.speakPausedForIdx = -1;
  state.inActiveSentence = true;

  if (changed) {
    stopPronunciationIfListening();
    $("#dictation-input").value = "";
    $("#dictation-feedback").classList.add("hidden");
  }

  if (state.mode === "speaking") {
    state.speakPhase = seekAndPlay ? "playing" : "ready";
  }

  renderFocusCard();
  updateActiveTranscriptCard(true);
  updateSpeakModeBanner();

  if (seekAndPlay) {
    const s = sentences[clamped];
    state.seekGuardUntil = Date.now() + 900;
    player.seekTo(s.start, true);
    updateTimelineUI(s.start, state.duration);
  }
}

function prevSentence() {
  selectSentence(state.activeIdx - 1, true);
}

function nextSentence() {
  if (state.mode === "speaking" && !state.speakSessionPassed.has(state.activeIdx)) {
    const s = getActiveSentence();
    showToast(
      `🔒 Chế độ Nói từng câu: Đọc câu #${s?.index || state.activeIdx + 1} đạt ≥ ${state.speakPassThreshold}% để qua câu tiếp (hoặc bấm "Bỏ qua").`,
      2600
    );
    const banner = $("#speak-mode-banner");
    banner?.classList.remove("speak-shake");
    void banner?.offsetWidth;
    banner?.classList.add("speak-shake");
    return;
  }
  selectSentence(state.activeIdx + 1, true);
}

function replayCurrentSentence() {
  const s = getActiveSentence();
  if (!s) return;
  clearSpeakModeTimers();
  stopPronunciationIfListening();
  state.loopTargetIdx = state.activeIdx;
  state.autoPausedForIdx = -1;
  state.speakPausedForIdx = -1;
  if (state.mode === "speaking") {
    state.speakPhase = "playing";
  }
  state.seekGuardUntil = Date.now() + 900;
  state.inActiveSentence = true;
  renderFocusCard();
  updateSpeakModeBanner();
  player.seekTo(s.start, true);
  showToast(`Phát lại câu #${s.index}`, 1100);
}

// ===================== PLAYBACK SYNC LOOP =====================
function onPlayerTick(currentTime, duration, isPlaying) {
  if (duration > 0 && Math.abs(duration - state.duration) > 0.5) {
    state.duration = duration;
    renderTimelineTicks();
  }
  state.currentTime = currentTime;
  updateTimelineUI(currentTime, state.duration);

  const sentences = getSentences();
  if (!sentences.length) return;

  // Ignore brief seek settle window so YouTube keyframe drift doesn't snap backward
  if (Date.now() < state.seekGuardUntil) return;

  // 1) Infinite single-sentence Loop mode: stay strictly locked on loopTargetIdx
  if (state.loopSentence) {
    const targetIdx = Math.max(0, Math.min(sentences.length - 1, state.loopTargetIdx));
    const target = sentences[targetIdx];
    if (state.activeIdx !== targetIdx) {
      state.activeIdx = targetIdx;
      state.inActiveSentence = true;
      renderFocusCard();
      updateActiveTranscriptCard(true);
    }
    if (isPlaying && target) {
      const nextStart = sentences[targetIdx + 1]?.start;
      const loopEnd = nextStart !== undefined ? Math.min(target.end, nextStart) : target.end;
      const safeEnd = Math.max(target.start + 0.45, loopEnd - 0.05);
      if (currentTime >= safeEnd) {
        state.seekGuardUntil = Date.now() + 900;
        player.seekTo(target.start, true);
      }
    }
    // Never let sentence tracking drift to previous/next sentences while Loop is ON
    return;
  }

  const active = sentences[state.activeIdx];

  // 1.5) Guided Speaking Mode ('Nói từng câu'): play ONLY current sentence, pause at end, wait for speech >= threshold!
  if (state.mode === "speaking") {
    if (isPlaying && active && state.speakPausedForIdx !== state.activeIdx) {
      const nextStart = sentences[state.activeIdx + 1]?.start;
      const endAt = nextStart !== undefined ? Math.min(active.end, nextStart) : active.end;
      const stopPoint = Math.max(active.start + 0.35, endAt - 0.06);
      if (currentTime >= stopPoint) {
        state.speakPausedForIdx = state.activeIdx;
        player.pause();
        onSpeakSentenceAudioEnded(state.activeIdx);
      }
    }
    // Strictly lock on active sentence — never auto-drift to next/previous sentence in Speaking Mode
    return;
  }

  // 2) Auto-Pause after each sentence ('Tự ngắt câu')
  if (isPlaying && state.autoPause && active && state.autoPausedForIdx !== state.activeIdx) {
    const nextStart = sentences[state.activeIdx + 1]?.start;
    const pauseAt = nextStart !== undefined ? Math.min(active.end, nextStart) : active.end;
    if (currentTime >= Math.max(active.start + 0.35, pauseAt - 0.06)) {
      state.autoPausedForIdx = state.activeIdx;
      player.pause();
      showToast(`Tự ngắt sau câu #${active.index} — Nhấn Space để tiếp tục hoặc R để nghe lại`, 2200);
      return;
    }
  }

  // 3) Track current sentence from video time using strict non-overlapping boundaries
  let matchedIdx = -1;
  let insideSpeech = false;
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    const nextStart = sentences[i + 1]?.start;
    const effectiveEnd = nextStart !== undefined ? Math.min(s.end, nextStart) : s.end;
    if (currentTime >= s.start - 0.04 && currentTime < effectiveEnd) {
      matchedIdx = i;
      insideSpeech = true;
      break;
    }
  }

  // Handle time before first sentence starts (e.g. intro 0:00 - 0:06)
  if (matchedIdx === -1 && currentTime < sentences[0].start - 0.04) {
    matchedIdx = 0;
    insideSpeech = false;
  } else if (matchedIdx === -1) {
    // Between sentences (silence gap): keep most recent started sentence
    for (let i = sentences.length - 1; i >= 0; i--) {
      if (currentTime >= sentences[i].start - 0.04) {
        matchedIdx = i;
        break;
      }
    }
  }

  const shouldShowOverlay = insideSpeech || (!isPlaying && matchedIdx === state.activeIdx && currentTime >= sentences[0].start - 0.12);
  const idxChanged = matchedIdx !== -1 && matchedIdx !== state.activeIdx;
  const overlayChanged = shouldShowOverlay !== state.inActiveSentence;

  if (idxChanged || overlayChanged) {
    if (idxChanged) {
      stopPronunciationIfListening();
      state.activeIdx = matchedIdx;
      state.loopTargetIdx = matchedIdx;
      state.autoPausedForIdx = -1;
      $("#dictation-input").value = "";
      $("#dictation-feedback").classList.add("hidden");
    }
    state.inActiveSentence = shouldShowOverlay;
    renderFocusCard();
    if (idxChanged) updateActiveTranscriptCard(true);
  }
}

function updateTimelineUI(currentTime, duration) {
  const dur = Math.max(duration || 0, 0.1);
  const pct = Math.min(100, Math.max(0, (currentTime / dur) * 100));
  $("#timeline-fill").style.width = `${pct}%`;
  $("#timeline-thumb").style.left = `${pct}%`;
  $("#time-display").textContent = `${formatTime(currentTime)} / ${formatTime(duration || 0)}`;
}

function updatePlayButtonUI(isPlaying, isBuffering = false, isEnded = false) {
  state.isPlaying = isPlaying;
  $("#icon-play").classList.toggle("hidden", isPlaying);
  $("#icon-pause").classList.toggle("hidden", !isPlaying);
  $("#audio-bars").classList.toggle("playing", isPlaying);

  const stage = $("#video-stage");
  const playSvg = $(".center-play-icon");
  const spinner = $(".center-spinner");
  clearTimeout(videoRevealTimer);

  if (isPlaying) {
    clearTimeout(ipadUnlockTimer);
    const firstStart = !state.hasStarted;
    state.hasStarted = true;
    stage.classList.remove("is-buffering", "is-paused", "touch-unlock");
    playSvg?.classList.remove("hidden");
    spinner?.classList.add("hidden");

    if (firstStart) {
      // Brief smooth fade on initial start; subsequent pauses reveal instantly
      videoRevealTimer = setTimeout(() => {
        if (state.isPlaying) {
          stage.classList.remove("is-initial");
          stage.classList.add("is-playing");
        }
      }, 220);
    } else {
      stage.classList.remove("is-initial");
      stage.classList.add("is-playing");
    }
  } else if (isBuffering) {
    clearTimeout(ipadUnlockTimer);
    stage.classList.remove("touch-unlock");
    stage.classList.add("is-buffering");
    playSvg?.classList.add("hidden");
    spinner?.classList.remove("hidden");
  } else {
    if (isEnded) {
      state.hasStarted = false;
    }
    stage.classList.remove("is-playing", "is-buffering");
    stage.classList.add("is-paused");
    stage.classList.toggle("is-initial", !state.hasStarted);
    playSvg?.classList.remove("hidden");
    spinner?.classList.add("hidden");
  }
}

function toggleVideoFullscreen() {
  const stage = $("#video-stage");
  if (!stage) return;
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl) {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
  } else {
    (stage.requestFullscreen || stage.webkitRequestFullscreen)?.call(stage)?.catch?.(() => {});
  }
}

async function openIpadModal() {
  openModal("modal-ipad");
  $("#ipad-qr-img").src = `/api/network-qr.svg?t=${Date.now()}`;
  try {
    const info = await apiJson("/api/network-info");
    $("#ipad-lan-url").value = info.url;
  } catch {
    $("#ipad-lan-url").value = window.location.origin;
  }
}

// ===================== TOGGLES & UI SYNC =====================
function applyFuriganaClasses() {
  $("#shadowing-focus-card").classList.toggle("hide-furigana-main", !state.showMainFurigana);
  $("#transcript-list").classList.toggle("hide-furigana-transcript", !state.showTrFurigana);
}

function applyTheme(isDark, persist = true) {
  state.darkMode = Boolean(isDark);
  if (state.darkMode) {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  const metaTheme = $("#meta-theme-color");
  if (metaTheme) metaTheme.setAttribute("content", state.darkMode ? "#0b1120" : "#eaf3fc");
  const metaApple = $("#meta-apple-status");
  if (metaApple) metaApple.setAttribute("content", state.darkMode ? "black-translucent" : "default");

  $$("#btn-toggle-theme").forEach((btn) => {
    btn.classList.toggle("active", state.darkMode);
    btn.querySelector(".icon-moon")?.classList.toggle("hidden", state.darkMode);
    btn.querySelector(".icon-sun")?.classList.toggle("hidden", !state.darkMode);
    const lbl = btn.querySelector(".label-theme");
    if (lbl) lbl.textContent = state.darkMode ? "Nền sáng" : "Nền tối";
  });

  if (kanjiStudio?.initialized && state.view === "kanji") {
    kanjiStudio.mainCanvasCtrl?.redraw();
    kanjiStudio.stripControllers?.forEach((s) => s.ctrl.redraw());
  }

  if (persist) {
    try {
      localStorage.setItem("shadowtube_theme", state.darkMode ? "dark" : "light");
    } catch {
      // Ignore storage restrictions
    }
  }
}

function toggleTheme() {
  applyTheme(!state.darkMode, true);
  showToast(state.darkMode ? "🌙 Đã bật chế độ Nền tối" : "☀️ Đã chuyển sang Nền sáng", 1300);
}

function toggleHideVideo() {
  state.hideVideo = !state.hideVideo;
  $("#video-hidden-cover").classList.toggle("hidden", !state.hideVideo);
  $("#btn-toggle-video").classList.toggle("active", state.hideVideo);
  $("#label-toggle-video").textContent = state.hideVideo ? "Hiện video" : "Ẩn video";
}

function toggleAutoPause() {
  state.autoPause = !state.autoPause;
  state.autoPausedForIdx = -1;
  $("#btn-auto-pause").classList.toggle("active", state.autoPause);
  showToast(state.autoPause ? "Đã bật Tự ngắt câu sau mỗi câu" : "Đã tắt Tự ngắt câu", 1500);
}

function toggleLoopSentence() {
  state.loopSentence = !state.loopSentence;
  $("#btn-loop-sentence").classList.toggle("active", state.loopSentence);
  if (state.loopSentence) {
    state.loopTargetIdx = state.activeIdx;
    const s = getActiveSentence();
    if (s) {
      state.seekGuardUntil = Date.now() + 900;
      state.inActiveSentence = true;
      renderFocusCard();
      player.seekTo(s.start, true);
      showToast(`Đang lặp vô hạn câu #${s.index}`, 1600);
    }
  } else {
    showToast("Đã tắt lặp câu", 1400);
  }
}

function toggleMainTranslation() {
  state.showMainTrans = !state.showMainTrans;
  $("#btn-toggle-trans").classList.toggle("active", state.showMainTrans);
  renderFocusCard();
}

function toggleMainFurigana() {
  state.showMainFurigana = !state.showMainFurigana;
  state.showTrFurigana = state.showMainFurigana;
  $("#btn-toggle-furigana").classList.toggle("active", state.showMainFurigana);
  $("#btn-tr-furigana").classList.toggle("active", state.showTrFurigana);
  applyFuriganaClasses();
}

function toggleTranscriptFurigana() {
  state.showTrFurigana = !state.showTrFurigana;
  $("#btn-tr-furigana").classList.toggle("active", state.showTrFurigana);
  applyFuriganaClasses();
}

function toggleTranscriptTranslation() {
  state.showTrTrans = !state.showTrTrans;
  $("#btn-tr-trans").classList.toggle("active", state.showTrTrans);
  renderTranscriptList();
}

function setSpeed(spd) {
  state.speed = Number(spd);
  player.setPlaybackRate(state.speed);
  $("#btn-speed").textContent = `${state.speed}x`;
  $$("#speed-menu button").forEach((b) => b.classList.toggle("active", Number(b.dataset.speed) === state.speed));
  $("#speed-menu").classList.add("hidden");
}

function switchMode(mode) {
  stopPronunciationIfListening();
  clearSpeakModeTimers();
  state.mode = mode;
  $$(".mode-tab").forEach((tab) => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  const isSpeaking = mode === "speaking";
  const showShadowCard = mode === "shadowing" || isSpeaking;
  $("#shadowing-focus-card").classList.toggle("hidden", !showShadowCard);
  $("#dictation-focus-card").classList.toggle("hidden", mode !== "dictation");
  $("#speak-mode-banner")?.classList.toggle("hidden", !isSpeaking);
  $("#btn-toggle-speak-mode")?.classList.toggle("active", isSpeaking);

  if (isSpeaking) {
    // Turn off infinite loop so Speaking Mode pauses cleanly for voice check
    if (state.loopSentence) {
      state.loopSentence = false;
      $("#btn-loop-sentence").classList.remove("active");
    }
    state.speakPausedForIdx = -1;
    state.speakPhase = "playing";
    renderFocusCard();
    renderTranscriptList();
    updateSpeakModeBanner();
    const s = getActiveSentence();
    if (s) {
      state.seekGuardUntil = Date.now() + 900;
      state.inActiveSentence = true;
      player.seekTo(s.start, true);
      showToast(`🗣️ Chế độ Nói từng câu: nghe câu #${s.index} xong rồi đọc đạt ≥ ${state.speakPassThreshold}% để qua câu tiếp!`, 2800);
    }
    return;
  }

  renderFocusCard();
  renderTranscriptList();
  if (mode === "dictation") {
    setTimeout(() => $("#dictation-input").focus(), 40);
  }
}

// ===================== WORD LOOKUP POPOVER (INSTANT VI TRANSLATION) =====================
function speakWord(word, langCode) {
  if (!window.speechSynthesis || !word) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    const map = { ja: "ja-JP", en: "en-US", ko: "ko-KR", zh: "zh-CN", vi: "vi-VN" };
    utter.lang = map[langCode] || "ja-JP";
    utter.rate = 0.9;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors on unsupported systems
  }
}

function positionPopoverNearAnchor(anchorEl) {
  const pop = $("#word-popover");
  const card = $("#shadowing-focus-card");
  if (!pop || !card) return;
  if (!anchorEl || !card.contains(anchorEl)) {
    pop.style.left = "50%";
    return;
  }
  const cardRect = card.getBoundingClientRect();
  const anchorRect = anchorEl.getBoundingClientRect();
  const centerX = anchorRect.left - cardRect.left + anchorRect.width / 2;
  const clamped = Math.max(145, Math.min(cardRect.width - 145, centerX));
  pop.style.left = `${clamped}px`;
}

function renderLookupData(data) {
  const meaningEl = $("#wp-meaning");
  const posEl = $("#wp-pos");
  const baseEl = $("#wp-base");
  const altsEl = $("#wp-alts");
  const readingEl = $("#wp-reading");

  const readingBits = [data.reading, data.romaji].filter(Boolean);
  readingEl.textContent = readingBits.join(" · ");

  if (data.pos) {
    posEl.textContent = data.pos;
    posEl.classList.remove("hidden");
  } else {
    posEl.classList.add("hidden");
  }

  meaningEl.classList.remove("loading");
  meaningEl.textContent = data.translation || "Không tìm thấy nghĩa tiếng Việt";

  if (data.base_form) {
    const br = data.base_reading ? ` (${data.base_reading})` : "";
    const bt = data.base_translation ? ` → ${data.base_translation}` : "";
    baseEl.textContent = `Thể gốc: ${data.base_form}${br}${bt}`;
    baseEl.classList.remove("hidden");
  } else {
    baseEl.classList.add("hidden");
  }

  if (Array.isArray(data.alternatives) && data.alternatives.length) {
    altsEl.textContent = `Nghĩa khác: ${data.alternatives.join(", ")}`;
    altsEl.classList.remove("hidden");
  } else {
    altsEl.classList.add("hidden");
  }
}

async function showWordPopover(word, reading, anchorEl = null) {
  const clean = (word || "").replace(/^[。、！？!?.,「」『』（）()\[\]"'\s]+|[。、！？!?.,「」『』（）()\[\]"'\s]+$/g, "").trim() || word;
  const lang = state.lesson?.language || "ja";
  currentPopoverWord = clean;

  $("#wp-word").textContent = clean;
  $("#wp-reading").textContent = reading && reading !== clean ? reading : "";
  $("#wp-pos").classList.add("hidden");
  $("#wp-base").classList.add("hidden");
  $("#wp-alts").classList.add("hidden");
  $("#wp-jisho").href = `https://jisho.org/search/${encodeURIComponent(clean)}`;
  $("#wp-mazii").href = `https://mazii.net/vi-VN/search/word/javi/${encodeURIComponent(clean)}`;
  $("#wp-gtrans").href = `https://translate.google.com/?sl=auto&tl=vi&text=${encodeURIComponent(clean)}`;

  const pop = $("#word-popover");
  pop.classList.remove("hidden");
  positionPopoverNearAnchor(anchorEl);

  const cacheKey = `${lang}::${clean}`;
  if (lookupCache.has(cacheKey)) {
    renderLookupData(lookupCache.get(cacheKey));
    return;
  }

  const meaningEl = $("#wp-meaning");
  meaningEl.classList.add("loading");
  meaningEl.textContent = "Đang dịch sang tiếng Việt...";

  const token = ++activeLookupToken;
  try {
    const data = await apiJson("/api/lookup", {
      method: "POST",
      body: JSON.stringify({ word: clean, lang }),
    });
    lookupCache.set(cacheKey, data);
    if (token === activeLookupToken) {
      renderLookupData(data);
    }
  } catch {
    if (token === activeLookupToken) {
      meaningEl.classList.remove("loading");
      meaningEl.textContent = "Không thể dịch lúc này (thử bấm Google Dịch bên dưới).";
    }
  }
}

function hideWordPopover() {
  $("#word-popover").classList.add("hidden");
}

// ===================== DICTATION LOGIC =====================
function updateDictationStats() {
  const total = getSentences().length;
  $("#dictation-stats").textContent = `Đúng ${state.dictationSolved.size} / ${total} câu`;
}

function checkDictation() {
  const s = getActiveSentence();
  if (!s) return;
  const userText = $("#dictation-input").value;
  const reading = getSentenceReading(s);
  const res = evaluateDictation(s.text, userText, reading);

  const feedbackEl = $("#dictation-feedback");
  const sep = res.cjk ? "" : " ";
  const diffHtml = res.ops
    .map((op) => {
      if (op.type === "ok") return `<span class="diff-ok">${escapeHtml(op.value)}</span>`;
      if (op.type === "miss") return `<span class="diff-miss">${escapeHtml(op.value)}</span>`;
      return `<span class="diff-extra">${escapeHtml(op.value)}</span>`;
    })
    .join(sep);

  feedbackEl.classList.remove("hidden", "perfect");
  if (res.perfect || res.score >= 95) {
    feedbackEl.classList.add("perfect");
    state.dictationSolved.add(state.activeIdx);
    updateDictationStats();
    renderTranscriptList();
  }

  feedbackEl.innerHTML = `
    <div class="dict-score-line">
      ${res.perfect ? "🎉 Chính xác 100%!" : `Độ chính xác: ${res.score}%`}
      ${!res.perfect ? ` · Đáp án chuẩn: <strong>${escapeHtml(s.text)}</strong>` : ""}
    </div>
    <div>${diffHtml}</div>
  `;
}

function giveDictationHint() {
  const s = getActiveSentence();
  if (!s) return;
  const input = $("#dictation-input");
  input.value = generateNextHint(s.text, input.value);
  input.focus();
}

function revealDictationAnswer() {
  const s = getActiveSentence();
  if (!s) return;
  state.dictationRevealed.add(state.activeIdx);
  const feedbackEl = $("#dictation-feedback");
  feedbackEl.classList.remove("hidden", "perfect");
  feedbackEl.innerHTML = `
    <div class="dict-score-line">Đáp án câu #${s.index}:</div>
    <div><strong>${escapeHtml(s.text)}</strong></div>
  `;
  renderTranscriptList();
}

// ===================== FLAGGING & TRANSCRIPT EDITOR =====================
function updateFlaggedCount() {
  const count = getSentences().filter((s) => s.flagged).length;
  $("#flagged-count-badge").textContent = String(count);
}

async function toggleSentenceFlag(idx) {
  const sentences = getSentences();
  const s = sentences[idx];
  if (!s || !state.lesson) return;
  s.flagged = !s.flagged;
  upsertLocalLesson(state.lesson);
  updateFlaggedCount();
  renderTranscriptList();
  try {
    await apiJson(`/api/lessons/${encodeURIComponent(state.lesson.id)}/flag`, {
      method: "POST",
      body: JSON.stringify({ sentence_index: s.index, flagged: s.flagged }),
    });
  } catch {
    // Stateless cloud fallback: already persisted in localStorage
  }
}

function openTranscriptEditor() {
  if (!state.lesson) return;
  const container = $("#editor-rows");
  const sentences = getSentences();
  container.innerHTML = sentences
    .map(
      (s, i) => `
      <div class="editor-row" data-row="${i}">
        <input type="number" step="0.1" class="ed-start" value="${s.start}" title="Bắt đầu (giây)" />
        <input type="number" step="0.1" class="ed-end" value="${s.end}" title="Kết thúc (giây)" />
        <input type="text" class="ed-text" value="${escapeHtml(s.text)}" placeholder="Nội dung gốc" />
        <input type="text" class="ed-trans" value="${escapeHtml(s.translation || "")}" placeholder="Bản dịch tiếng Việt" />
        <button class="icon-mini-btn ed-del" title="Xóa câu">×</button>
      </div>
    `
    )
    .join("");
  openModal("modal-editor");
}

function addEditorRow() {
  const container = $("#editor-rows");
  const lastEnd = Number(container.querySelector(".editor-row:last-child .ed-end")?.value || 0);
  const div = document.createElement("div");
  div.className = "editor-row";
  div.innerHTML = `
    <input type="number" step="0.1" class="ed-start" value="${lastEnd}" />
    <input type="number" step="0.1" class="ed-end" value="${(lastEnd + 4).toFixed(1)}" />
    <input type="text" class="ed-text" value="" placeholder="Nội dung gốc" />
    <input type="text" class="ed-trans" value="" placeholder="Bản dịch tiếng Việt" />
    <button class="icon-mini-btn ed-del" title="Xóa câu">×</button>
  `;
  container.appendChild(div);
  div.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function saveTranscriptEditor() {
  if (!state.lesson) return;
  const rows = $$("#editor-rows .editor-row");
  const sentences = rows
    .map((row) => ({
      start: parseFloat(row.querySelector(".ed-start").value) || 0,
      end: parseFloat(row.querySelector(".ed-end").value) || 1,
      text: row.querySelector(".ed-text").value.trim(),
      translation: row.querySelector(".ed-trans").value.trim(),
    }))
    .filter((s) => s.text);

  const btn = $("#btn-editor-save");
  btn.disabled = true;
  try {
    const res = await apiJson("/api/tools/retokenize", {
      method: "POST",
      body: JSON.stringify({ language: state.lesson.language || "ja", sentences }),
    });
    state.lesson.sentences = res.sentences;
    upsertLocalLesson(state.lesson);
    // Best-effort sync to backend disk when running locally/Railway
    apiJson(`/api/lessons/${encodeURIComponent(state.lesson.id)}`, {
      method: "PUT",
      body: JSON.stringify({ sentences: res.sentences, retokenize: false }),
    }).catch(() => {});

    renderTranscriptList();
    renderFocusCard();
    renderTimelineTicks();
    closeModal("modal-editor");
    showToast("Đã lưu bản chép và cập nhật Furigana!");
  } catch (err) {
    showToast(`Lỗi lưu bản chép: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

async function retranslateCurrentLesson() {
  if (!state.lesson) return;
  const btn = $("#btn-editor-retranslate");
  btn.disabled = true;
  btn.textContent = "Đang dịch sang tiếng Việt...";
  try {
    const texts = getSentences().map((s) => s.text);
    const res = await apiJson("/api/tools/translate", {
      method: "POST",
      body: JSON.stringify({ language: state.lesson.language || "auto", texts }),
    });
    (res.translations || []).forEach((tr, i) => {
      if (tr && state.lesson.sentences[i]) {
        state.lesson.sentences[i].translation = tr;
      }
    });
    upsertLocalLesson(state.lesson);
    apiJson(`/api/lessons/${encodeURIComponent(state.lesson.id)}`, {
      method: "PUT",
      body: JSON.stringify({ sentences: state.lesson.sentences, retokenize: false }),
    }).catch(() => {});

    openTranscriptEditor();
    renderTranscriptList();
    renderFocusCard();
    showToast("Đã cập nhật bản dịch tiếng Việt!");
  } catch (err) {
    showToast(`Lỗi dịch: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = "🌐 Dịch lại toàn bộ sang tiếng Việt";
  }
}

function exportSrt() {
  if (!state.lesson) return;
  const lines = getSentences().map((s, idx) => {
    const body = s.translation ? `${s.text}\n${s.translation}` : s.text;
    return `${idx + 1}\n${formatSrtTime(s.start)} --> ${formatSrtTime(s.end)}\n${body}\n`;
  });
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(state.lesson.title || "shadowing").replace(/[\\/:*?"<>|]+/g, "_")}.srt`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("Đã tải xuống file .SRT!");
}

// ===================== PRONUNCIATION CHECKER =====================
function getPronTier(score) {
  if (score >= 85) return "good";
  if (score >= 65) return "mid";
  if (score >= 45) return "warn";
  return "bad";
}

function updatePronunciationButtonUI(isListening, isEvaluating = false) {
  const btn = $("#btn-check-pron");
  const label = $("#btn-check-pron-label");
  const liveBar = $("#pron-live-bar");
  if (!btn || !label) return;

  btn.classList.toggle("listening", isListening);
  btn.disabled = isEvaluating;
  if (isEvaluating) {
    label.textContent = "Đang chấm điểm...";
  } else if (isListening) {
    label.textContent = "Dừng & Chấm điểm";
  } else {
    label.textContent = "Check phát âm";
  }
  liveBar?.classList.toggle("hidden", !isListening && !isEvaluating);
}

function clearSpeakModeTimers() {
  clearTimeout(speakAutoMicTimer);
  clearTimeout(speakAutoNextTimer);
  speakAutoMicTimer = null;
  speakAutoNextTimer = null;
}

function updateSpeakModeBanner(customMsg = "") {
  const banner = $("#speak-mode-banner");
  if (!banner) return;
  const isSpeaking = state.mode === "speaking";
  banner.classList.toggle("hidden", !isSpeaking);
  if (!isSpeaking) return;

  const s = getActiveSentence();
  const num = s ? s.index : state.activeIdx + 1;
  const phase = state.speakPhase || "idle";
  banner.dataset.phase = phase;

  const stepListen = banner.querySelector('[data-step="listen"]');
  const stepSpeak = banner.querySelector('[data-step="speak"]');
  const stepPass = banner.querySelector('[data-step="pass"]');

  stepListen?.classList.toggle("active", phase === "playing");
  stepListen?.classList.toggle("done", ["ready", "listening", "evaluating", "passed", "retry"].includes(phase));
  stepSpeak?.classList.toggle("active", ["ready", "listening", "evaluating", "retry"].includes(phase));
  stepSpeak?.classList.toggle("done", phase === "passed");
  stepPass?.classList.toggle("active", phase === "passed");
  stepPass?.classList.toggle("done", phase === "passed");

  const msgEl = $("#speak-status-msg");
  const btnReplayAndSay = $("#btn-speak-replay-and-say");
  const btnCancelNext = $("#btn-speak-cancel-next");
  const btnSkip = $("#btn-speak-skip");

  if (msgEl) {
    if (customMsg) {
      msgEl.textContent = customMsg;
    } else if (phase === "playing") {
      msgEl.textContent = `🔊 Đang phát câu #${num}... nghe xong sẽ tự dừng để bạn đọc (mốc ≥ ${state.speakPassThreshold}%).`;
    } else if (phase === "ready") {
      msgEl.textContent = `🎤 Đến lượt bạn đọc câu #${num}! Đạt ≥ ${state.speakPassThreshold}% sẽ tự động sang câu tiếp theo.`;
    } else if (phase === "listening") {
      msgEl.textContent = `🔴 Đang ghi nhận giọng đọc câu #${num}... nói xong ngừng 2 giây để tự chấm.`;
    } else if (phase === "evaluating") {
      msgEl.textContent = `⏳ Đang chấm điểm phát âm câu #${num}...`;
    } else if (phase === "passed") {
      msgEl.textContent = `✅ Xuất sắc! Đã qua câu #${num}, chuẩn bị chuyển sang câu tiếp theo...`;
    } else if (phase === "retry") {
      msgEl.textContent = `🔒 Chưa đạt mốc ${state.speakPassThreshold}% ở câu #${num} — Hãy đọc lại để mở khóa câu tiếp theo!`;
    } else {
      msgEl.textContent = `🗣️ Nhấn ▶ để nghe câu #${num} rồi đọc lại (đạt ≥ ${state.speakPassThreshold}% mới sang câu tiếp).`;
    }
  }

  btnReplayAndSay?.classList.toggle("hidden", phase !== "retry" && phase !== "ready");
  btnCancelNext?.classList.toggle("hidden", phase !== "passed" || !speakAutoNextTimer);
  const isLast = state.activeIdx >= getSentences().length - 1;
  btnSkip?.classList.toggle("hidden", isLast || phase === "passed");
}

function onSpeakSentenceAudioEnded(idx) {
  if (state.mode !== "speaking" || state.activeIdx !== idx) return;
  clearSpeakModeTimers();
  state.speakPhase = "ready";
  updateSpeakModeBanner();

  if (state.speakAutoMic && PronunciationChecker.isSupported() && window.isSecureContext) {
    speakAutoMicTimer = setTimeout(() => {
      speakAutoMicTimer = null;
      if (state.mode === "speaking" && state.activeIdx === idx && !pronChecker.isListening) {
        handleTogglePronunciationCheck(true);
      }
    }, 280);
  }
}

function stopPronunciationIfListening() {
  clearSpeakModeTimers();
  if (pronChecker.isListening) {
    pronChecker.cancel();
    updatePronunciationButtonUI(false, false);
  }
}

function renderPronunciationSummary() {
  const sumEl = $("#pron-lesson-summary");
  if (!sumEl || !state.lesson) return;
  const stats = pronChecker.getLessonStats(state.lesson.id, getSentences().length);
  if (!stats.checked) {
    sumEl.innerHTML = `<span class="pron-sum-muted">Chưa check câu nào · 0/${stats.total}</span>`;
    return;
  }
  const tier = getPronTier(stats.avg);
  sumEl.innerHTML = `
    <span class="pron-sum-pill ${tier}">
      Đã check <strong>${stats.checked}/${stats.total}</strong> câu · TB <strong>${stats.avg}%</strong>
    </span>
  `;
}

function renderPronunciationUI(result) {
  renderPronunciationSummary();
  const card = $("#pron-result-card");
  if (!card) return;
  if (!result || typeof result.score !== "number") {
    card.classList.add("hidden");
    return;
  }

  const score = Math.max(0, Math.min(100, Math.round(result.score)));
  const tier = getPronTier(score);
  const circumference = 2 * Math.PI * 28; // r=28 => 175.93
  const offset = circumference * (1 - score / 100);

  card.classList.remove("hidden");
  card.dataset.tier = tier;

  const ringWrap = $("#pron-ring-wrap");
  if (ringWrap) ringWrap.dataset.tier = tier;
  const arc = $("#pron-ring-arc");
  if (arc) {
    arc.style.strokeDasharray = circumference.toFixed(2);
    arc.style.strokeDashoffset = offset.toFixed(2);
  }
  $("#pron-score-pct").textContent = `${score}%`;
  $("#pron-verdict").textContent = result.verdict || "";
  $("#pron-tip").textContent = result.tip || "";

  const bestBadge = $("#pron-best-badge");
  if (result.bestScore && result.bestScore > score) {
    bestBadge.textContent = `Cao nhất: ${result.bestScore}%`;
    bestBadge.classList.remove("hidden");
  } else if (result.attempts > 1) {
    bestBadge.textContent = `Lần thử #${result.attempts}`;
    bestBadge.classList.remove("hidden");
  } else {
    bestBadge.classList.add("hidden");
  }

  $("#pron-spoken-text").textContent = result.spoken_best || "(không rõ)";

  const phonRow = $("#pron-phonetic-row");
  if (result.language === "ja" && result.expected_reading && result.spoken_reading && score < 100) {
    $("#pron-exp-reading").textContent = result.expected_reading;
    $("#pron-spk-reading").textContent = result.spoken_reading;
    phonRow.classList.remove("hidden");
  } else {
    phonRow.classList.add("hidden");
  }

  const chunksEl = $("#pron-chunks-breakdown");
  const chunkList = Array.isArray(result.chunks) ? result.chunks : [];
  chunksEl.innerHTML = chunkList
    .map(
      (c) => `
      <span class="pron-chunk-pill ${c.status || "good"}" title="Độ khớp cụm này: ${c.score ?? 100}%">
        <span class="pcp-text">${escapeHtml(c.text)}</span>
        <span class="pcp-pct">${c.score ?? 100}%</span>
      </span>
    `
    )
    .join("");
}

function handleTogglePronunciationCheck(isAutoTriggered = false) {
  if (state.mode === "dictation") {
    switchMode("shadowing");
  }
  const s = getActiveSentence();
  if (!s || !state.lesson) return;

  if (pronChecker.isListening) {
    pronChecker.stopAndEvaluate();
    return;
  }

  clearSpeakModeTimers();

  // Stop voice recorder if active and pause video so YouTube audio doesn't leak into the mic
  if (recorder.isRecording) {
    recorder.stop();
  }
  player?.pause();
  hideWordPopover();

  const targetIdx = state.activeIdx;
  const lessonId = state.lesson.id;

  const started = pronChecker.start({
    lessonId,
    sentenceIdx: targetIdx,
    sentence: s,
    language: state.lesson.language || "ja",
    onStart: () => {
      updatePronunciationButtonUI(true, false);
      if (state.mode === "speaking") {
        state.speakPhase = "listening";
        updateSpeakModeBanner();
      }
      const liveText = $("#pron-live-text");
      if (liveText) liveText.textContent = `Đang lắng nghe câu #${s.index}... Hãy đọc to rõ (tự chấm sau khi ngừng nói)`;
    },
    onInterim: (preview) => {
      const liveText = $("#pron-live-text");
      if (liveText) {
        liveText.textContent = preview ? `Đang nghe: “${preview}”` : "Đang lắng nghe...";
      }
    },
    onEvaluating: (spoken) => {
      updatePronunciationButtonUI(false, true);
      if (state.mode === "speaking") {
        state.speakPhase = "evaluating";
        updateSpeakModeBanner();
      }
      const liveText = $("#pron-live-text");
      if (liveText) liveText.textContent = `Đang chấm điểm ngữ âm: “${spoken}”...`;
    },
    onResult: (saved) => {
      updatePronunciationButtonUI(false, false);
      const stillHere = state.lesson?.id === lessonId && state.activeIdx === targetIdx;
      if (stillHere) {
        renderFocusCard();
      }
      renderTranscriptList();

      if (state.mode === "speaking" && stillHere) {
        const threshold = state.speakPassThreshold;
        const sentences = getSentences();
        if (saved.score >= threshold) {
          state.speakSessionPassed.add(targetIdx);
          state.speakPhase = "passed";
          if (targetIdx < sentences.length - 1) {
            speakAutoNextTimer = setTimeout(() => {
              speakAutoNextTimer = null;
              if (state.mode === "speaking" && state.activeIdx === targetIdx) {
                selectSentence(targetIdx + 1, true);
              }
            }, 1350);
            updateSpeakModeBanner(`✅ Đạt ${saved.score}% (≥ ${threshold}%)! Đang chuyển sang câu #${targetIdx + 2}...`);
            showToast(`🎉 Đạt ${saved.score}% — Tự động sang câu #${targetIdx + 2}!`, 1800);
          } else {
            const stats = pronChecker.getLessonStats(lessonId, sentences.length);
            updateSpeakModeBanner(`🏆 Chúc mừng! Bạn đã nói xong toàn bộ ${sentences.length} câu (TB ${stats.avg}%).`);
            showToast(`🏆 Hoàn thành bài Nói từng câu! Điểm TB: ${stats.avg}%`, 3200);
          }
        } else {
          state.speakPhase = "retry";
          updateSpeakModeBanner(`🔒 Đạt ${saved.score}% (cần ≥ ${threshold}%) — Đọc lại câu #${s.index} để qua câu tiếp!`);
          showToast(`🔒 Đạt ${saved.score}% (chưa đạt mốc ${threshold}%) — Thử đọc lại câu #${s.index} nhé!`, 2400);
        }
      } else {
        showToast(`🎤 Kết quả câu #${s.index}: ${saved.score}%`, 2200);
      }
    },
    onError: (msg) => {
      updatePronunciationButtonUI(false, false);
      if (state.mode === "speaking") {
        state.speakPhase = "ready";
        if (isAutoTriggered) {
          updateSpeakModeBanner(`🎤 Bấm nút "Check phát âm" (hoặc nhấn phím R) để bắt đầu đọc câu #${s.index} (mốc ≥ ${state.speakPassThreshold}%).`);
          return;
        }
        updateSpeakModeBanner(`⚠️ ${msg}`);
      }
      showToast(msg, 3800);
    },
  });

  if (!started && isAutoTriggered && state.mode === "speaking") {
    state.speakPhase = "ready";
    updateSpeakModeBanner(`🎤 Bấm nút "Check phát âm" (hoặc nhấn phím R) để bắt đầu đọc câu #${s.index} (mốc ≥ ${state.speakPassThreshold}%).`);
  }
}

// ===================== VOICE RECORDING =====================
async function handleToggleRecording() {
  const btn = $("#btn-record-voice");
  try {
    await recorder.toggle(state.activeIdx, ({ recording, sentenceIndex, url }) => {
      btn.classList.toggle("recording", recording);
      if (recording) {
        player.pause();
        showToast(`🎙️ Đang thu âm câu #${sentenceIndex + 1}... Nhấn lại để dừng`, 2500);
      } else if (url) {
        renderFocusCard();
        showToast("Đã lưu bản thu shadowing! Nhấn ▶ ở thanh bên dưới để nghe đối chiếu.");
      }
    });
  } catch (err) {
    showToast(err.message || "Không thể truy cập micro.");
  }
}

// ===================== MODALS =====================
function openModal(id) {
  $(`#${id}`).classList.remove("hidden");
}

function closeModal(id) {
  $(`#${id}`).classList.add("hidden");
}

// ===================== EVENT WIRING =====================
function bindEvents() {
  // Mode tabs
  $$(".mode-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchMode(tab.dataset.mode));
  });

  // Global App Taskbar navigation
  $("#btn-brand-home").addEventListener("click", () => {
    showView(state.lesson ? "studio" : "library");
  });
  $$(".taskbar-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.nav;
      if (target === "studio" && !state.lesson) {
        if (state.lessons.length) {
          openLessonById(state.lessons[0].id);
        } else {
          showView("library");
        }
        return;
      }
      showView(target);
    });
  });

  // Topbar actions
  $("#btn-open-embed-studio").addEventListener("click", () => {
    setBanner($("#modal-embed-status"), "", "");
    $("#modal-inspect-preview").classList.add("hidden");
    $("#modal-quick-paste").classList.add("hidden");
    $("#modal-srt-text").value = "";
    openModal("modal-embed");
    setTimeout(() => $("#modal-yt-url").focus(), 50);
  });
  $("#btn-ipad-connect").addEventListener("click", openIpadModal);
  $("#btn-toggle-theme").addEventListener("click", toggleTheme);
  $("#btn-copy-lan-url").addEventListener("click", async () => {
    const val = $("#ipad-lan-url").value;
    try {
      await navigator.clipboard.writeText(val);
      showToast("Đã sao chép đường dẫn mở trên iPad!");
    } catch {
      $("#ipad-lan-url").select();
      document.execCommand("copy");
      showToast("Đã sao chép đường dẫn!");
    }
  });
  $("#btn-shortcuts").addEventListener("click", () => openModal("modal-shortcuts"));
  $("#btn-toggle-video").addEventListener("click", toggleHideVideo);
  $("#btn-unhide-video").addEventListener("click", toggleHideVideo);
  $("#btn-back-library").addEventListener("click", () => showView("library"));
  $("#btn-return-studio").addEventListener("click", () => showView("studio"));

  // Playback controls
  const triggerPlayPause = () => {
    const wasPlaying = state.isPlaying;
    if (state.mode === "speaking" && !wasPlaying) {
      // In Guided Speaking Mode, pressing Play while paused at sentence end replays the CURRENT sentence (never skips!)
      if (state.speakPausedForIdx === state.activeIdx) {
        replayCurrentSentence();
        return;
      }
      state.speakPhase = "playing";
      updateSpeakModeBanner();
    }
    if (state.autoPausedForIdx === state.activeIdx) {
      state.autoPausedForIdx = -1;
      // If user hit play after auto-pause at sentence end, advance smoothly to next sentence
      const next = getSentences()[state.activeIdx + 1];
      if (next && state.currentTime >= getActiveSentence().end - 0.2) {
        selectSentence(state.activeIdx + 1, true);
        return;
      }
    }
    player.togglePlay();

    // iPadOS/iOS Safari sometimes requires 1 direct tap inside the iframe to unlock audio playback
    if (IS_IOS_OR_IPAD && !wasPlaying) {
      clearTimeout(ipadUnlockTimer);
      ipadUnlockTimer = setTimeout(() => {
        if (!state.isPlaying) {
          $("#video-stage").classList.add("touch-unlock");
          showToast("Chạm thêm 1 lần vào video để iPad kích hoạt âm thanh", 2600);
        }
      }, 1100);
    }
  };
  $("#btn-play-pause").addEventListener("click", triggerPlayPause);

  // Custom Web Video Overlay: click to Play/Pause, double-click for Fullscreen
  $("#player-web-overlay").addEventListener("click", (e) => {
    if (e.target.closest("#btn-video-fullscreen")) return;
    triggerPlayPause();
  });
  $("#player-web-overlay").addEventListener("dblclick", (e) => {
    if (e.target.closest("#btn-video-fullscreen")) return;
    toggleVideoFullscreen();
  });
  $("#btn-video-fullscreen").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleVideoFullscreen();
  });
  $("#btn-prev").addEventListener("click", prevSentence);
  $("#btn-next").addEventListener("click", nextSentence);
  $("#btn-loop-sentence").addEventListener("click", toggleLoopSentence);
  $("#btn-record-voice").addEventListener("click", handleToggleRecording);
  $("#btn-check-pron").addEventListener("click", () => handleTogglePronunciationCheck(false));
  $("#btn-pron-listen").addEventListener("click", () => {
    stopPronunciationIfListening();
    replayCurrentSentence();
  });
  $("#btn-toggle-speak-mode").addEventListener("click", () => {
    switchMode(state.mode === "speaking" ? "shadowing" : "speaking");
  });
  $("#speak-threshold-select")?.addEventListener("change", (e) => {
    state.speakPassThreshold = Number(e.target.value) || 70;
    try {
      localStorage.setItem("shadowtube_speak_threshold_v1", String(state.speakPassThreshold));
    } catch {
      // Ignore
    }
    updateSpeakModeBanner();
    showToast(`Mốc qua câu đặt thành ≥ ${state.speakPassThreshold}%`, 1400);
  });
  $("#chk-speak-automic")?.addEventListener("change", (e) => {
    state.speakAutoMic = e.target.checked;
    try {
      localStorage.setItem("shadowtube_speak_automic_v1", state.speakAutoMic ? "1" : "0");
    } catch {
      // Ignore
    }
  });
  $("#btn-speak-replay-and-say")?.addEventListener("click", () => {
    replayCurrentSentence();
  });
  $("#btn-speak-cancel-next")?.addEventListener("click", () => {
    clearSpeakModeTimers();
    state.speakPhase = "ready";
    updateSpeakModeBanner(`⏸ Đã ở lại câu #${getActiveSentence()?.index || state.activeIdx + 1}. Bấm Check phát âm để đọc thêm hoặc bấm ▶ để nghe lại.`);
  });
  $("#btn-speak-skip")?.addEventListener("click", () => {
    clearSpeakModeTimers();
    stopPronunciationIfListening();
    state.speakSessionPassed.add(state.activeIdx);
    selectSentence(state.activeIdx + 1, true);
  });
  $("#btn-pron-retry").addEventListener("click", () => handleTogglePronunciationCheck(false));
  $("#btn-pron-clear").addEventListener("click", () => {
    if (!state.lesson) return;
    pronChecker.clearResult(state.lesson.id, state.activeIdx);
    renderFocusCard();
    renderTranscriptList();
  });
  $("#btn-rec-delete").addEventListener("click", () => {
    recorder.deleteRecording(state.activeIdx);
    renderFocusCard();
  });
  $("#btn-theater").addEventListener("click", () => {
    state.theaterMode = !state.theaterMode;
    $("#studio-grid").classList.toggle("theater-mode", state.theaterMode);
    $("#btn-theater").classList.toggle("active", state.theaterMode);
  });

  // Right control pills
  $("#btn-auto-pause").addEventListener("click", toggleAutoPause);
  $("#btn-toggle-trans").addEventListener("click", toggleMainTranslation);
  $("#btn-toggle-furigana").addEventListener("click", toggleMainFurigana);
  $("#btn-tr-furigana").addEventListener("click", toggleTranscriptFurigana);
  $("#btn-tr-trans").addEventListener("click", toggleTranscriptTranslation);
  $("#btn-tr-autoscroll").addEventListener("click", () => {
    state.autoScroll = !state.autoScroll;
    $("#btn-tr-autoscroll").classList.toggle("active", state.autoScroll);
    showToast(state.autoScroll ? "Bật tự động cuộn bản chép" : "Tắt tự động cuộn bản chép", 1400);
  });
  $("#btn-filter-flagged").addEventListener("click", () => {
    state.filterFlaggedOnly = !state.filterFlaggedOnly;
    $("#btn-filter-flagged").classList.toggle("active", state.filterFlaggedOnly);
    renderTranscriptList();
  });

  // Speed dropdown
  $("#btn-speed").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#speed-menu").classList.toggle("hidden");
  });
  $$("#speed-menu button").forEach((btn) => {
    btn.addEventListener("click", () => setSpeed(btn.dataset.speed));
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".speed-dropdown-wrap")) {
      $("#speed-menu").classList.add("hidden");
    }
    if (!e.target.closest("#word-popover") && !e.target.closest(".focus-chunk") && !e.target.closest(".sentence-card.active .phrase-chip")) {
      hideWordPopover();
    }
  });

  // Timeline scrubbing
  const track = $("#timeline-track");
  let scrubbing = false;
  const seekFromPointer = (clientX) => {
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const target = ratio * (state.duration || 0);
    state.seekGuardUntil = Date.now() + 500;
    state.autoPausedForIdx = -1;
    state.speakPausedForIdx = -1;
    // If user manually scrubs while loop is on, turn loop off so scrubbing feels natural
    if (state.loopSentence) {
      state.loopSentence = false;
      $("#btn-loop-sentence").classList.remove("active");
    }
    player.seekTo(target, false);
    updateTimelineUI(target, state.duration);
  };
  track.addEventListener("pointerdown", (e) => {
    scrubbing = true;
    track.setPointerCapture(e.pointerId);
    seekFromPointer(e.clientX);
  });
  track.addEventListener("pointermove", (e) => {
    if (scrubbing) seekFromPointer(e.clientX);
  });
  track.addEventListener("pointerup", () => {
    scrubbing = false;
  });

  // Volume
  $("#btn-mute").addEventListener("click", () => {
    const muted = player.toggleMute();
    $("#btn-mute").style.opacity = muted ? "0.5" : "1";
  });
  $("#volume-slider").addEventListener("input", (e) => {
    player.setVolume(e.target.value);
    $("#btn-mute").style.opacity = Number(e.target.value) === 0 ? "0.5" : "1";
  });

  // Focus chunk click -> Instant Vietnamese translation popover
  $("#focus-sentence-chunks").addEventListener("click", (e) => {
    const chip = e.target.closest(".focus-chunk");
    if (!chip) return;
    showWordPopover(chip.dataset.text, chip.dataset.reading, chip);
  });
  $("#wp-speak").addEventListener("click", () => {
    speakWord(currentPopoverWord, state.lesson?.language || "ja");
  });
  $("#wp-save-vocab")?.addEventListener("click", () => {
    if (!currentPopoverWord || !vocabStudio) return;
    const rawRead = ($("#wp-reading")?.textContent || "").split("·")[0]?.trim() || "";
    const meaning = ($("#wp-meaning")?.textContent || "").trim();
    const s = getActiveSentence();
    const added = vocabStudio.addCustomWord({
      word: currentPopoverWord,
      reading: rawRead,
      meaning: meaning && !meaning.startsWith("Đang dịch") ? meaning : "",
      example: s?.text || "",
      exampleVi: s?.translation || "",
    });
    showToast(
      added
        ? `⭐ Đã lưu "${currentPopoverWord}" vào Sổ tay Từ vựng!`
        : `"${currentPopoverWord}" đã có sẵn trong Sổ tay của bạn.`,
      2000
    );
  });
  $("#wp-close").addEventListener("click", hideWordPopover);

  // Transcript card clicks & flags
  $("#transcript-list").addEventListener("click", (e) => {
    const flagBtn = e.target.closest(".flag-btn");
    if (flagBtn) {
      e.stopPropagation();
      toggleSentenceFlag(Number(flagBtn.dataset.flagIdx));
      return;
    }
    const card = e.target.closest(".sentence-card");
    if (!card) return;
    const idx = Number(card.dataset.idx);
    // If clicking a word chip inside the already-active sentence, translate it immediately!
    const phraseChip = e.target.closest(".phrase-chip");
    if (phraseChip && idx === state.activeIdx && (state.mode === "shadowing" || state.mode === "speaking")) {
      e.stopPropagation();
      showWordPopover(phraseChip.dataset.text, phraseChip.dataset.reading);
      return;
    }
    selectSentence(idx, true);
  });

  // Dictation actions
  $("#btn-dict-replay").addEventListener("click", replayCurrentSentence);
  $("#btn-dict-hint").addEventListener("click", giveDictationHint);
  $("#btn-dict-reveal").addEventListener("click", revealDictationAnswer);
  $("#btn-dict-check").addEventListener("click", checkDictation);
  $("#dictation-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      checkDictation();
    } else if ((e.ctrlKey || e.altKey) && e.key.toLowerCase() === "r") {
      e.preventDefault();
      replayCurrentSentence();
    }
  });

  // Editor & SRT export
  $("#btn-edit-transcript").addEventListener("click", openTranscriptEditor);
  $("#btn-export-srt").addEventListener("click", exportSrt);
  $("#btn-editor-add-row").addEventListener("click", addEditorRow);
  $("#btn-editor-save").addEventListener("click", saveTranscriptEditor);
  $("#btn-editor-retranslate").addEventListener("click", retranslateCurrentLesson);
  $("#editor-rows").addEventListener("click", (e) => {
    if (e.target.closest(".ed-del")) {
      e.target.closest(".editor-row")?.remove();
    }
  });

  // Library embed tabs
  $$(".embed-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".embed-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const mode = tab.dataset.embedTab;
      $("#lib-embed-auto").classList.toggle("hidden", mode !== "auto");
      $("#lib-embed-manual").classList.toggle("hidden", mode !== "manual");
    });
  });

  const openManualTabWithUrl = (rawUrl) => {
    $$(".embed-tab").forEach((t) => t.classList.toggle("active", t.dataset.embedTab === "manual"));
    $("#lib-embed-auto").classList.add("hidden");
    $("#lib-embed-manual").classList.remove("hidden");
    if (rawUrl) $("#manual-yt-url").value = rawUrl;
    setTimeout(() => $("#manual-srt-text").focus(), 40);
  };

  // Library auto inspect & import
  $("#btn-lib-inspect").addEventListener("click", () =>
    inspectYouTubeUrl($("#lib-yt-url").value, {
      preview: $("#lib-inspect-preview"),
      thumb: $("#lib-preview-thumb"),
      title: $("#lib-preview-title"),
      channel: $("#lib-preview-channel"),
      select: $("#lib-track-select"),
      warning: $("#lib-track-warning"),
      status: $("#lib-embed-status"),
    })
  );
  $("#btn-lib-import").addEventListener("click", () =>
    importYouTubeLesson({
      url: $("#lib-yt-url").value,
      langCode: $("#lib-track-select").value || null,
      autoTranslate: $("#lib-opt-translate").checked,
      mergeSentences: $("#lib-opt-merge").checked,
      statusEl: $("#lib-embed-status"),
      buttonEl: $("#btn-lib-import"),
      onBlocked: (rawUrl) => {
        // Pre-fill manual tab URL so user can switch & paste right away
        if (rawUrl) $("#manual-yt-url").value = rawUrl;
      },
    })
  );

  // Manual SRT upload & import
  $("#manual-srt-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("#manual-srt-text").value = await file.text();
    showToast(`Đã nạp file ${file.name}`);
  });
  $("#btn-manual-import").addEventListener("click", importManualLesson);

  // Studio Modal embed (supports auto-fetch + automatic inline quick-paste fallback when cloud IP is blocked)
  const revealModalQuickPaste = (rawUrl) => {
    const box = $("#modal-quick-paste");
    box.classList.remove("hidden");
    const linkEl = $("#modal-open-yt-copy");
    const u = (rawUrl || $("#modal-yt-url").value || "").trim();
    linkEl.href = u.startsWith("http") ? u : `https://www.youtube.com/watch?v=${encodeURIComponent(u)}`;
    setTimeout(() => $("#modal-srt-text").focus(), 40);
  };

  $("#btn-modal-inspect").addEventListener("click", () =>
    inspectYouTubeUrl($("#modal-yt-url").value, {
      preview: $("#modal-inspect-preview"),
      thumb: $("#modal-preview-thumb"),
      title: $("#modal-preview-title"),
      channel: $("#modal-preview-channel"),
      select: $("#modal-track-select"),
      warning: $("#modal-track-warning"),
      status: $("#modal-embed-status"),
      onBlocked: () => revealModalQuickPaste($("#modal-yt-url").value),
    })
  );
  $("#btn-modal-import").addEventListener("click", async () => {
    const pastedSrt = $("#modal-srt-text").value.trim();
    const url = $("#modal-yt-url").value.trim();
    const statusEl = $("#modal-embed-status");
    const btn = $("#btn-modal-import");

    // If user pasted transcript/SRT inline inside the modal, import directly via /api/lessons/import-manual
    if (pastedSrt) {
      if (!url) {
        setBanner(statusEl, "error", "Vui lòng dán link YouTube trước.");
        return;
      }
      btn.disabled = true;
      setBanner(statusEl, "loading", "Đang phân tích bản chép, tách Furigana & dịch tiếng Việt...");
      try {
        const lesson = await apiJson("/api/lessons/import-manual", {
          method: "POST",
          body: JSON.stringify({
            url,
            srt_content: pastedSrt,
            lang_code: $("#modal-manual-lang").value || "ja",
            auto_translate: $("#modal-opt-translate").checked,
          }),
        });
        upsertLocalLesson(lesson);
        closeModal("modal-embed");
        await refreshLibraryList();
        openLesson(lesson);
        showToast(`Đã tạo bài học: ${lesson.title}`);
      } catch (err) {
        setBanner(statusEl, "error", err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    importYouTubeLesson({
      url,
      langCode: $("#modal-track-select").value || null,
      autoTranslate: $("#modal-opt-translate").checked,
      mergeSentences: $("#modal-opt-merge").checked,
      statusEl,
      buttonEl: btn,
      closeModalId: "modal-embed",
      onBlocked: () => revealModalQuickPaste(url),
    });
  });
  $("#btn-modal-open-manual").addEventListener("click", () => {
    const box = $("#modal-quick-paste");
    if (box.classList.contains("hidden")) {
      revealModalQuickPaste($("#modal-yt-url").value);
    } else {
      const url = $("#modal-yt-url").value.trim();
      closeModal("modal-embed");
      showView("library");
      openManualTabWithUrl(url);
    }
  });

  // Library grid click / delete
  $("#lessons-grid").addEventListener("click", async (e) => {
    const delBtn = e.target.closest("[data-delete-lesson]");
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.deleteLesson;
      if (!confirm("Bạn có chắc muốn xóa bài học này khỏi thư viện?")) return;
      removeLocalLesson(id);
      if (state.lesson?.id === id) state.lesson = null;
      apiJson(`/api/lessons/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
      await refreshLibraryList();
      showToast("Đã xóa bài học.");
      return;
    }
    const card = e.target.closest("[data-open-lesson]");
    if (card) {
      openLessonById(card.dataset.openLesson);
    }
  });

  // Library backup / restore (.json)
  $("#btn-export-backup").addEventListener("click", () => {
    const data = readLocalLessons();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `shadowtube-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Đã xuất sao lưu ${data.length} bài học!`);
  });
  $("#input-import-backup").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("Định dạng file sao lưu không hợp lệ.");
      let count = 0;
      for (const item of parsed) {
        if (item?.id && item?.video_id && Array.isArray(item?.sentences)) {
          upsertLocalLesson(item);
          count++;
        }
      }
      await refreshLibraryList();
      showToast(`Đã khôi phục ${count} bài học vào thư viện!`);
    } catch (err) {
      showToast(`Lỗi khôi phục: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  });

  // Modal close buttons & backdrop click
  $$("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  $$(".modal-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.classList.add("hidden");
    });
  });

  // Global keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      $$(".modal-backdrop").forEach((m) => m.classList.add("hidden"));
      hideWordPopover();
      return;
    }

    // Ignore when typing in inputs or when modal is open
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if ($$(".modal-backdrop:not(.hidden)").length > 0) return;

    const k = e.key.toLowerCase();
    if (k === "n") {
      e.preventDefault();
      toggleTheme();
      return;
    }
    if (state.view !== "studio") return;
    if (e.code === "Space") {
      e.preventDefault();
      $("#btn-play-pause").click();
    } else if (e.key === "ArrowLeft" || k === "a") {
      e.preventDefault();
      prevSentence();
    } else if (e.key === "ArrowRight" || k === "d") {
      e.preventDefault();
      nextSentence();
    } else if (k === "r") {
      e.preventDefault();
      if (state.mode === "dictation") {
        replayCurrentSentence();
      } else {
        handleTogglePronunciationCheck(false);
      }
    } else if (k === "e") {
      e.preventDefault();
      replayCurrentSentence();
    } else if (k === "l") {
      e.preventDefault();
      toggleLoopSentence();
    } else if (k === "p") {
      e.preventDefault();
      toggleAutoPause();
    } else if (k === "f") {
      e.preventDefault();
      toggleMainFurigana();
    } else if (k === "t") {
      e.preventDefault();
      toggleMainTranslation();
    } else if (k === "v") {
      e.preventDefault();
      toggleHideVideo();
    } else if (k === "s") {
      e.preventDefault();
      handleTogglePronunciationCheck(false);
    } else if (k === "g") {
      e.preventDefault();
      handleToggleRecording();
    } else if (k === "m") {
      e.preventDefault();
      $("#btn-mute").click();
    } else if (k === "n") {
      e.preventDefault();
      toggleTheme();
    } else if (e.key === "[") {
      const idx = SPEEDS.indexOf(state.speed);
      if (idx > 0) setSpeed(SPEEDS[idx - 1]);
    } else if (e.key === "]") {
      const idx = SPEEDS.indexOf(state.speed);
      if (idx >= 0 && idx < SPEEDS.length - 1) setSpeed(SPEEDS[idx + 1]);
    } else if (e.key === "?") {
      openModal("modal-shortcuts");
    }
  });
}

// ===================== BOOTSTRAP =====================
async function init() {
  player = new YouTubePlayerController("yt-player", {
    onReady: () => {
      player.setPlaybackRate(state.speed);
    },
    onStateChange: (_stateCode, isPlaying, isBuffering, isEnded) => {
      updatePlayButtonUI(isPlaying, isBuffering, isEnded);
    },
    onTick: onPlayerTick,
    onError: (errCode) => {
      showToast(`Video YouTube gặp lỗi phát (#${errCode}). Một số video có thể bị chủ kênh tắt nhúng ngoài YouTube.`, 4500);
    },
  });

  kanjiStudio = new KanjiStudio($("#kanji-view"), showToast);
  vocabStudio = new VocabStudio($("#vocab-view"), showToast);
  grammarStudio = new GrammarStudio($("#grammar-view"), showToast);
  courseStudio = new LocalCourseStudio($("#course-view"), showToast);
  bindEvents();
  const thrSel = $("#speak-threshold-select");
  if (thrSel) thrSel.value = String(state.speakPassThreshold);
  const autoMicChk = $("#chk-speak-automic");
  if (autoMicChk) autoMicChk.checked = state.speakAutoMic;
  try {
    applyTheme(localStorage.getItem("shadowtube_theme") === "dark", false);
  } catch {
    applyTheme(false, false);
  }
  await refreshLibraryList();

  if (state.lessons.length > 0) {
    await openLessonById(state.lessons[0].id);
  } else {
    showView("library");
  }
}

init();
