/**
 * Sentence-by-sentence Pronunciation Checker for ShadowTube.
 * Uses browser Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 * + backend phonetic evaluation (/api/tools/check-pronunciation with Janome/Pykakasi)
 * + automatic offline client-side fallback & localStorage score persistence.
 */

const LS_PRON_SCORES = "shadowtube_pron_scores_v1";

const LANG_BCP47 = {
  ja: "ja-JP",
  en: "en-US",
  ko: "ko-KR",
  zh: "zh-CN",
  fr: "fr-FR",
  de: "de-DE",
  es: "es-ES",
  vi: "vi-VN",
};

const STRIP_PUNCT_RE = /[。、！？!?,.\-—–「」『』（）()\[\]"'’‘“”・…\s〜~]+/g;

function kataToHira(str) {
  return String(str || "").replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

function normalizeLocal(text, isJa) {
  let s = String(text || "").normalize("NFKC").trim();
  if (isJa) {
    s = kataToHira(s).replace(STRIP_PUNCT_RE, "");
    return s.replace(/を/g, "お").replace(/ぢ/g, "じ").replace(/づ/g, "ず");
  }
  return s
    .toLowerCase()
    .replace(/[^a-z0-9'\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinAlign(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j - 1] + cost, dp[i - 1][j] + 1, dp[i][j - 1] + 1);
    }
  }

  const opsA = new Array(m).fill("del");
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      opsA[i - 1] = "match";
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      opsA[i - 1] = "sub";
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      opsA[i - 1] = "del";
      i--;
    } else {
      j--;
    }
  }
  return { dist: dp[m][n], opsA };
}

function verdictForScore(score) {
  if (score >= 90) {
    return {
      verdict: "🌟 Xuất sắc! Phát âm rất chuẩn",
      tip: "Bạn nói rất tự nhiên và rõ ràng. Có thể chuyển sang câu tiếp theo!",
    };
  }
  if (score >= 75) {
    return {
      verdict: "👍 Khá chuẩn!",
      tip: "Hầu hết các cụm đã đúng, thử luyện lại vài cụm màu cam/đỏ nhé.",
    };
  }
  if (score >= 50) {
    return {
      verdict: "🎯 Gần được rồi!",
      tip: "Nghe lại câu mẫu (E) rồi bấm R để đọc lại từng cụm rõ hơn.",
    };
  }
  return {
    verdict: "🔁 Cần luyện thêm",
    tip: "Hãy bấm Nghe mẫu (hoặc giảm tốc độ 0.75x) và thử đọc lại từng phần.",
  };
}

function fallbackEvaluate(sentence, spokenText, alternatives, lang) {
  const isJa = (lang || "ja").startsWith("ja") || /[\u3040-\u30ff\u4e00-\u9faf]/.test(sentence.text || "");
  const rawChunks = sentence.chunks?.length ? sentence.chunks : [{ text: sentence.text || "", reading: "" }];
  const cands = [spokenText, ...(alternatives || [])].filter((s) => s && s.trim());

  if (!cands.length) {
    const v = verdictForScore(0);
    return {
      score: 0,
      ...v,
      tip: "Không nhận diện được giọng nói. Kiểm tra micro rồi thử lại nhé.",
      language: isJa ? "ja" : lang || "en",
      spoken_best: "",
      expected_reading: "",
      spoken_reading: "",
      chunks: rawChunks.map((c) => ({ text: c.text || "", score: 0, status: "bad" })),
    };
  }

  const spans = [];
  const expTokens = [];
  for (const ch of rawChunks) {
    const start = expTokens.length;
    const base = isJa ? normalizeLocal(ch.reading || ch.text, true) : normalizeLocal(ch.text, false);
    const toks = isJa ? Array.from(base) : base.split(" ").filter(Boolean);
    expTokens.push(...toks);
    spans.push([start, expTokens.length]);
  }

  let best = null;
  for (const cand of cands) {
    const spkNorm = normalizeLocal(cand, isJa);
    const spkTokens = isJa ? Array.from(spkNorm) : spkNorm.split(" ").filter(Boolean);
    const m = expTokens.length;
    const n = spkTokens.length;
    const { dist, opsA } = levenshteinAlign(expTokens, spkTokens);
    const score = m === 0 ? 100 : n === 0 ? 0 : Math.max(0, Math.min(100, Math.round((1 - dist / Math.max(m, n)) * 100)));

    if (!best || score > best.score) {
      const chunks = rawChunks.map((ch, idx) => {
        const [s, e] = spans[idx];
        const len = e - s;
        if (len <= 0) return { text: ch.text || "", score: 100, status: "good" };
        let matched = 0;
        for (let k = s; k < e; k++) {
          if (opsA[k] === "match") matched++;
        }
        const cScore = Math.round((matched / len) * 100);
        const status = cScore >= 80 ? "good" : cScore >= 45 ? "warn" : "bad";
        return { text: ch.text || "", score: cScore, status };
      });
      best = {
        score,
        spoken_best: cand,
        expected_reading: isJa ? expTokens.join("") : expTokens.join(" "),
        spoken_reading: spkNorm,
        chunks,
      };
    }
  }

  const v = verdictForScore(best.score);
  return {
    ...best,
    ...v,
    language: isJa ? "ja" : lang || "en",
  };
}

function readAllScores() {
  try {
    const raw = localStorage.getItem(LS_PRON_SCORES);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllScores(map) {
  try {
    localStorage.setItem(LS_PRON_SCORES, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export class PronunciationChecker {
  constructor() {
    this.recognition = null;
    this.isListening = false;
    this.sessionToken = 0;
    this.silenceTimer = null;
    this.noSpeechTimer = null;
    this.scoresByLesson = readAllScores();
    this._finalSegments = [];
    this._altBuckets = [];
    this._latestInterim = "";
    this._hasSpoken = false;
    this._activeContext = null;
  }

  static getSpeechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  static isSupported() {
    return Boolean(PronunciationChecker.getSpeechRecognitionCtor());
  }

  static getUnsupportedReason() {
    if (!window.isSecureContext) {
      return "Trình duyệt yêu cầu kết nối bảo mật (HTTPS hoặc localhost) để dùng micro. Trên iPad, hãy mở link Vercel (https://shadowtube-plum.vercel.app) để bật Check phát âm!";
    }
    if (!PronunciationChecker.isSupported()) {
      return "Trình duyệt này chưa hỗ trợ nhận diện giọng nói (Web Speech API). Hãy dùng Chrome, Edge hoặc Safari mới nhất.";
    }
    return "";
  }

  getLessonScores(lessonId) {
    if (!lessonId) return {};
    return this.scoresByLesson[lessonId] || {};
  }

  getResult(lessonId, sentenceIdx) {
    const map = this.getLessonScores(lessonId);
    return map[String(sentenceIdx)] || null;
  }

  clearResult(lessonId, sentenceIdx) {
    if (!lessonId || !this.scoresByLesson[lessonId]) return;
    delete this.scoresByLesson[lessonId][String(sentenceIdx)];
    writeAllScores(this.scoresByLesson);
  }

  getLessonStats(lessonId, totalSentences) {
    const map = this.getLessonScores(lessonId);
    const entries = Object.values(map).filter((r) => typeof r?.bestScore === "number");
    const checked = entries.length;
    const avg = checked ? Math.round(entries.reduce((acc, r) => acc + r.bestScore, 0) / checked) : 0;
    return { checked, total: totalSentences || 0, avg };
  }

  saveResult(lessonId, sentenceIdx, result) {
    if (!lessonId) return result;
    if (!this.scoresByLesson[lessonId]) {
      this.scoresByLesson[lessonId] = {};
    }
    const prev = this.scoresByLesson[lessonId][String(sentenceIdx)];
    const bestScore = Math.max(result.score || 0, prev?.bestScore || 0);
    const enriched = {
      ...result,
      bestScore,
      attempts: (prev?.attempts || 0) + 1,
      checkedAt: Date.now(),
    };
    this.scoresByLesson[lessonId][String(sentenceIdx)] = enriched;
    writeAllScores(this.scoresByLesson);
    return enriched;
  }

  _clearTimers() {
    clearTimeout(this.silenceTimer);
    clearTimeout(this.noSpeechTimer);
    this.silenceTimer = null;
    this.noSpeechTimer = null;
  }

  start({ lessonId, sentenceIdx, sentence, language = "ja", onStart, onInterim, onEvaluating, onResult, onError }) {
    const reason = PronunciationChecker.getUnsupportedReason();
    if (reason) {
      onError?.(reason);
      return false;
    }

    this.cancel();
    const SpeechRec = PronunciationChecker.getSpeechRecognitionCtor();
    const rec = new SpeechRec();
    const token = ++this.sessionToken;

    const langKey = (language || "ja").toLowerCase().split("-")[0];
    const isIOS =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    rec.lang = LANG_BCP47[langKey] || "ja-JP";
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    // Desktop supports continuous cleanly for long shadowing sentences; iOS Safari handles single-utterance mode more reliably
    rec.continuous = !isIOS;

    this.recognition = rec;
    this.isListening = true;
    this._finalSegments = [];
    this._altBuckets = [];
    this._latestInterim = "";
    this._hasSpoken = false;
    this._activeContext = { lessonId, sentenceIdx, sentence, language: langKey, onEvaluating, onResult, onError, token };

    onStart?.();

    // Auto-cancel if completely silent for 10s
    this.noSpeechTimer = setTimeout(() => {
      if (this.isListening && token === this.sessionToken && !this._hasSpoken) {
        this.stopAndEvaluate();
      }
    }, 10000);

    rec.onresult = (event) => {
      if (token !== this.sessionToken) return;
      this._hasSpoken = true;
      clearTimeout(this.noSpeechTimer);

      const sep = langKey === "ja" ? "" : " ";
      const finals = [];
      const altBuckets = [];
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const primary = (res[0]?.transcript || "").trim();
        if (res.isFinal) {
          if (primary) {
            finals.push(primary);
            const alts = [];
            for (let a = 0; a < res.length; a++) {
              const t = (res[a]?.transcript || "").trim();
              if (t && !alts.includes(t)) alts.push(t);
            }
            altBuckets.push(alts);
          }
        } else if (primary) {
          interim += (interim ? sep : "") + primary;
        }
      }

      this._finalSegments = finals;
      this._altBuckets = altBuckets;
      this._latestInterim = interim;
      const preview = [...this._finalSegments, interim].filter(Boolean).join(sep).trim();
      onInterim?.(preview);

      // Reset 2.2s post-speech silence timer so learner doesn't have to manually click Stop
      clearTimeout(this.silenceTimer);
      this.silenceTimer = setTimeout(() => {
        if (this.isListening && token === this.sessionToken) {
          this.stopAndEvaluate();
        }
      }, 2200);
    };

    rec.onerror = (event) => {
      if (token !== this.sessionToken) return;
      this._clearTimers();
      this.isListening = false;
      this.recognition = null;

      const errCode = event?.error || "";
      if (errCode === "aborted") return;
      if (errCode === "not-allowed" || errCode === "service-not-allowed") {
        onError?.("Bạn chưa cấp quyền Micro cho trình duyệt. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép Micro.");
      } else if (errCode === "no-speech") {
        onError?.("Không nghe thấy giọng nói nào. Hãy đọc to rõ gần micro và thử lại nhé!");
      } else if (errCode === "audio-capture") {
        onError?.("Không tìm thấy thiết bị Micro trên máy.");
      } else if (errCode === "network") {
        onError?.("Lỗi kết nối mạng tới dịch vụ nhận diện giọng nói của trình duyệt.");
      } else {
        onError?.(`Lỗi nhận diện giọng nói (${errCode || "không xác định"}).`);
      }
    };

    rec.onend = () => {
      if (token !== this.sessionToken) return;
      this._clearTimers();
      if (!this.isListening) return;
      this.isListening = false;
      this.recognition = null;
      this._finalizeEvaluation();
    };

    try {
      rec.start();
      return true;
    } catch (err) {
      this._clearTimers();
      this.isListening = false;
      this.recognition = null;
      onError?.(err?.message || "Không thể khởi động micro.");
      return false;
    }
  }

  stopAndEvaluate() {
    if (!this.isListening) return;
    this._clearTimers();
    const rec = this.recognition;
    if (rec) {
      try {
        rec.stop();
        return;
      } catch {
        // Fall through to manual finalization
      }
    }
    this.isListening = false;
    this.recognition = null;
    this._finalizeEvaluation();
  }

  cancel() {
    this.sessionToken += 1;
    this._clearTimers();
    this.isListening = false;
    this._activeContext = null;
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
  }

  async _finalizeEvaluation() {
    const ctx = this._activeContext;
    if (!ctx || ctx.token !== this.sessionToken) return;

    const sep = ctx.language === "ja" ? "" : " ";
    const spokenPrimary = [...this._finalSegments, this._latestInterim].filter(Boolean).join(sep).trim();

    if (!spokenPrimary) {
      ctx.onError?.("Chưa ghi nhận được câu đọc nào. Hãy nhấn Check phát âm và đọc to câu nhé!");
      return;
    }

    // Build up to 3 alternative full-sentence transcriptions
    const alternatives = [spokenPrimary];
    if (this._altBuckets.length) {
      for (let altIdx = 1; altIdx <= 2; altIdx++) {
        const joined = this._altBuckets
          .map((bucket) => bucket[Math.min(altIdx, bucket.length - 1)] || bucket[0] || "")
          .filter(Boolean)
          .join(sep)
          .trim();
        if (joined && !alternatives.includes(joined)) {
          alternatives.push(joined);
        }
      }
    }

    ctx.onEvaluating?.(spokenPrimary);

    const payload = {
      expected_text: ctx.sentence?.text || "",
      expected_chunks: (ctx.sentence?.chunks || []).map((c) => ({
        text: c.text || "",
        reading: c.reading || "",
      })),
      spoken_text: spokenPrimary,
      alternatives,
      language: ctx.language || "ja",
    };

    let evaluated = null;
    try {
      const res = await fetch("/api/tools/check-pronunciation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        evaluated = await res.json();
      }
    } catch {
      // Fallback to client-side scoring below
    }

    if (ctx.token !== this.sessionToken) return;

    if (!evaluated || typeof evaluated.score !== "number") {
      evaluated = fallbackEvaluate(ctx.sentence, spokenPrimary, alternatives, ctx.language);
    }

    const saved = this.saveResult(ctx.lessonId, ctx.sentenceIdx, evaluated);
    ctx.onResult?.(saved);
  }
}
