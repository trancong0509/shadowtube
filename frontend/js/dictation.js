/**
 * Dictation comparison & hint utilities supporting both CJK (Japanese/Chinese)
 * character-level matching and Latin (English/etc.) word-level matching.
 */

const STRIP_PUNCT_RE = /[。、！？!?,.\-—–「」『』（）()\[\]'"’‘“”・…\s]+/g;

function isCJK(text) {
  return /[\u3040-\u30ff\u4e00-\u9faf]/.test(text);
}

function normalizeForComparison(text, cjkMode) {
  let s = (text || "").normalize("NFKC").trim();
  if (cjkMode) {
    // Remove punctuation & spaces so minor punctuation differences don't break flow
    s = s.replace(STRIP_PUNCT_RE, "");
    return s;
  }
  s = s.toLowerCase().replace(/[.,!?;:'"()\[\]—–-]/g, " ");
  return s.replace(/\s+/g, " ").trim();
}

function lcsDiff(expectedTokens, actualTokens) {
  const m = expectedTokens.length;
  const n = actualTokens.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (expectedTokens[i] === actualTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  let matched = 0;
  while (i < m && j < n) {
    if (expectedTokens[i] === actualTokens[j]) {
      ops.push({ type: "ok", value: expectedTokens[i] });
      matched++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "miss", value: expectedTokens[i] });
      i++;
    } else {
      ops.push({ type: "extra", value: actualTokens[j] });
      j++;
    }
  }
  while (i < m) {
    ops.push({ type: "miss", value: expectedTokens[i++] });
  }
  while (j < n) {
    ops.push({ type: "extra", value: actualTokens[j++] });
  }

  const score = m === 0 ? 100 : Math.round((matched / m) * 100);
  const perfect = matched === m && n === m;
  return { ops, score, perfect };
}

export function evaluateDictation(expectedText, userInput, readingText = "") {
  const cjk = isCJK(expectedText);
  const normExpected = normalizeForComparison(expectedText, cjk);
  const normUser = normalizeForComparison(userInput, cjk);

  // For Japanese, also accept pure Hiragana reading if user typed in Hiragana accurately!
  let targetNorm = normExpected;
  if (cjk && readingText) {
    const normReading = normalizeForComparison(readingText, true);
    if (normUser && normUser === normReading) {
      targetNorm = normReading;
    }
  }

  const expectedTokens = cjk ? Array.from(targetNorm) : targetNorm.split(" ").filter(Boolean);
  const actualTokens = cjk ? Array.from(normUser) : normUser.split(" ").filter(Boolean);

  const result = lcsDiff(expectedTokens, actualTokens);
  return {
    ...result,
    cjk,
    expectedText,
  };
}

export function generateNextHint(expectedText, currentInput) {
  const cjk = isCJK(expectedText);
  if (cjk) {
    const cleanExp = expectedText.replace(/\s+/g, "");
    const cleanCur = (currentInput || "").replace(/\s+/g, "");
    let prefixLen = 0;
    while (prefixLen < cleanExp.length && prefixLen < cleanCur.length && cleanExp[prefixLen] === cleanCur[prefixLen]) {
      prefixLen++;
    }
    const nextLen = Math.min(cleanExp.length, prefixLen + 2);
    return cleanExp.slice(0, nextLen);
  }

  const expWords = expectedText.trim().split(/\s+/);
  const curWords = (currentInput || "").trim().split(/\s+/).filter(Boolean);
  let prefixCount = 0;
  while (
    prefixCount < expWords.length &&
    prefixCount < curWords.length &&
    expWords[prefixCount].toLowerCase().replace(/[.,!?]/g, "") ===
      curWords[prefixCount].toLowerCase().replace(/[.,!?]/g, "")
  ) {
    prefixCount++;
  }
  const nextCount = Math.min(expWords.length, prefixCount + 1);
  return expWords.slice(0, nextCount).join(" ");
}
