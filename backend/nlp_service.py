from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import html
import re
import unicodedata
import urllib.parse
from typing import Any

import httpx
import pykakasi
from janome.tokenizer import Tokenizer

_JANOME: Tokenizer | None = None
_KAKASI: pykakasi.kakasi | None = None

KANJI_RE = re.compile(r"[\u4e00-\u9faf\u3400-\u4dbf\u3005々ヶ]")
JP_RE = re.compile(r"[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9faf]")
KATAKANA_RE = re.compile(r"[\u30a1-\u30f6]")


def get_janome() -> Tokenizer:
    global _JANOME
    if _JANOME is None:
        _JANOME = Tokenizer()
    return _JANOME


def get_kakasi() -> pykakasi.kakasi:
    global _KAKASI
    if _KAKASI is None:
        _KAKASI = pykakasi.kakasi()
    return _KAKASI


def katakana_to_hiragana(text: str) -> str:
    return KATAKANA_RE.sub(lambda m: chr(ord(m.group(0)) - 0x60), text)


def contains_kanji(text: str) -> bool:
    return bool(KANJI_RE.search(text))


def detect_language(text: str, hint: str = "") -> str:
    if hint:
        code = hint.lower().split("-")[0]
        if code in ("ja", "en", "ko", "zh", "vi", "fr", "de", "es"):
            return code
    if JP_RE.search(text):
        return "ja"
    if re.search(r"[\uac00-\ud7af]", text):
        return "ko"
    if re.search(r"[\u4e00-\u9fff]", text):
        return "zh"
    return "en"


def align_kanji_furigana(surface: str, reading_hira: str) -> list[dict[str, str]]:
    """
    Split a Japanese word surface + hiragana reading into ruby segments
    so furigana only appears over Kanji runs (preserving okurigana).
    Example: surface='見つけました', reading='みつけました' ->
             [{'t': '見', 'r': 'み'}, {'t': 'つけました'}]
    """
    if not surface or not contains_kanji(surface):
        return [{"t": surface}] if surface else []

    if not reading_hira or reading_hira == "*" or reading_hira == surface:
        # Fallback to pykakasi
        parts = get_kakasi().convert(surface)
        reading_hira = "".join(p.get("hira", p.get("orig", "")) for p in parts)

    if not reading_hira or reading_hira == surface:
        return [{"t": surface}]

    # Match kana runs around kanji runs using regex anchoring
    # Partition surface into alternating [non-kanji, kanji, non-kanji, ...]
    tokens = re.findall(r"[\u4e00-\u9faf\u3400-\u4dbf\u3005々ヶ]+|[^\u4e00-\u9faf\u3400-\u4dbf\u3005々ヶ]+", surface)
    if len(tokens) == 1:
        # Pure kanji
        return [{"t": surface, "r": reading_hira}]

    pattern_parts: list[str] = []
    for tok in tokens:
        if contains_kanji(tok):
            pattern_parts.append(r"(.+?)")
        else:
            pattern_parts.append(re.escape(katakana_to_hiragana(tok)))

    regex = "^" + "".join(pattern_parts) + "$"
    match = re.match(regex, reading_hira)
    if not match:
        return [{"t": surface, "r": reading_hira}]

    segments: list[dict[str, str]] = []
    group_idx = 1
    for tok in tokens:
        if contains_kanji(tok):
            r = match.group(group_idx)
            group_idx += 1
            segments.append({"t": tok, "r": r})
        else:
            segments.append({"t": tok})
    return segments


def _merge_plain_segments(segments: list[dict[str, str]]) -> list[dict[str, str]]:
    merged: list[dict[str, str]] = []
    for seg in segments:
        if "r" not in seg and merged and "r" not in merged[-1]:
            merged[-1]["t"] += seg["t"]
        else:
            merged.append(dict(seg))
    return merged


def tokenize_japanese_bunsetsu(text: str) -> list[dict[str, Any]]:
    """
    Tokenize Japanese text into natural bunsetsu (phrase chunks) with
    accurate Kanji furigana segments, matching native Japanese study apps.
    Each chunk: {"text": str, "reading": str, "segments": [{"t": ..., "r"?: ...}]}
    """
    cleaned = text.strip()
    if not cleaned:
        return []

    tokenizer = get_janome()
    raw_tokens = list(tokenizer.tokenize(cleaned))

    chunks: list[dict[str, Any]] = []
    current_tokens: list[Any] = []

    def should_start_new_chunk(prev_tok: Any, tok: Any, cur_len: int) -> bool:
        pos = tok.part_of_speech.split(",")
        main_pos = pos[0]
        sub_pos = pos[1] if len(pos) > 1 else ""

        prev_pos = prev_tok.part_of_speech.split(",")
        prev_main = prev_pos[0]
        prev_sub = prev_pos[1] if len(prev_pos) > 1 else ""

        # Always attach punctuation, symbols, particles, auxiliaries to current chunk
        if main_pos in ("助詞", "助動詞", "記号", "フィラー"):
            return False
        # After a particle (の, は, が, を, に, で...), start a new bunsetsu for content/formal nouns (e.g. 田中さんの | ために)
        if prev_main == "助詞":
            return True
        # Attach suffixes and dependent words (さん, たち, て/いる, しまう, etc.)
        if sub_pos in ("接尾", "非自立", "代名詞") and main_pos != "名詞":
            return False
        if main_pos == "名詞" and sub_pos in ("接尾", "非自立"):
            return False
        # Previous token is a prefix (お, ご, 第, etc.) -> attach next word
        if prev_main == "接頭詞":
            return False
        # Opening quotes/brackets stay attached to following word
        if prev_main == "記号" and prev_sub in ("括弧開",):
            return False
        # After closing punctuation/comma/period, always start a new chunk
        if prev_main == "記号" and prev_sub in ("句点", "読点", "括弧閉"):
            return True
        # Numbers + counters/nouns (e.g., 1時間, 3人) stay together
        if prev_main == "名詞" and prev_sub == "数" and main_pos == "名詞":
            return False
        # Compound nouns / Sahen verb + する stay together when short
        if prev_main == "名詞" and main_pos == "名詞" and cur_len <= 5:
            return False
        if prev_main == "名詞" and prev_sub == "サ変接続" and main_pos == "動詞" and tok.base_form == "する":
            return False
        # Consecutive verb + auxiliary-like verb (e.g., 食べて + みる/いる)
        if prev_main == "動詞" and main_pos == "動詞" and sub_pos == "非自立":
            return False
        # Otherwise content words start a new bunsetsu chunk
        return True

    for tok in raw_tokens:
        if not tok.surface.strip():
            # Whitespace forces a chunk boundary
            if current_tokens:
                chunks.append(_build_jp_chunk(current_tokens))
                current_tokens = []
            continue

        if not current_tokens:
            current_tokens.append(tok)
        else:
            cur_text_len = sum(len(t.surface) for t in current_tokens)
            if should_start_new_chunk(current_tokens[-1], tok, cur_text_len):
                chunks.append(_build_jp_chunk(current_tokens))
                current_tokens = [tok]
            else:
                current_tokens.append(tok)

    if current_tokens:
        chunks.append(_build_jp_chunk(current_tokens))

    return chunks


def _build_jp_chunk(tokens: list[Any]) -> dict[str, Any]:
    text = "".join(t.surface for t in tokens)
    segments: list[dict[str, str]] = []
    reading_parts: list[str] = []

    for tok in tokens:
        surf = tok.surface
        raw_read = tok.reading
        if raw_read and raw_read != "*":
            hira = katakana_to_hiragana(raw_read)
        elif contains_kanji(surf):
            k_parts = get_kakasi().convert(surf)
            hira = "".join(p.get("hira", p.get("orig", "")) for p in k_parts)
        else:
            hira = katakana_to_hiragana(surf)

        reading_parts.append(hira)
        segments.extend(align_kanji_furigana(surf, hira))

    return {
        "text": text,
        "reading": "".join(reading_parts),
        "segments": _merge_plain_segments(segments),
    }


def tokenize_general(text: str) -> list[dict[str, Any]]:
    """
    Tokenize English / space-delimited languages into clean readable chunks
    (1-2 word natural chunks or single words with punctuation attached).
    """
    words = [w for w in text.strip().split() if w]
    return [{"text": w, "reading": "", "segments": [{"t": w}]} for w in words]


def tokenize_sentence(text: str, lang: str = "ja") -> list[dict[str, Any]]:
    detected = detect_language(text, lang)
    if detected == "ja":
        return tokenize_japanese_bunsetsu(text)
    return tokenize_general(text)


def translate_texts_to_vi(texts: list[str], source_lang: str = "auto") -> list[str]:
    """
    Batch-translate sentences into Vietnamese using Google Translate public web API.
    Returns a list of same length as `texts` (empty strings on failure).
    """
    if not texts:
        return []

    sl = source_lang.split("-")[0] if source_lang else "auto"
    if sl == "vi":
        return list(texts)

    results = [""] * len(texts)
    sep = "\n"
    batch_size = 20

    def _translate_batch(start_idx: int) -> tuple[int, list[str]]:
        batch = texts[start_idx : start_idx + batch_size]
        clean_batch = [t.replace("\n", " ").strip() for t in batch]
        joined = sep.join(clean_batch)
        out = [""] * len(batch)
        if not joined.strip():
            return start_idx, out
        try:
            with httpx.Client(timeout=10.0, headers={"User-Agent": "Mozilla/5.0"}) as client:
                url = (
                    "https://translate.googleapis.com/translate_a/single"
                    f"?client=gtx&sl={urllib.parse.quote(sl)}&tl=vi&dt=t"
                )
                resp = client.post(url, data={"q": joined})
                if resp.status_code == 200:
                    data = resp.json()
                    translated_full = "".join(part[0] for part in data[0] if part and part[0])
                    lines = translated_full.split("\n")
                    if len(lines) == len(batch):
                        for idx, line in enumerate(lines):
                            out[idx] = html.unescape(line.strip())
                    else:
                        for idx, item in enumerate(clean_batch):
                            try:
                                r2 = client.get(
                                    "https://translate.googleapis.com/translate_a/single",
                                    params={"client": "gtx", "sl": sl, "tl": "vi", "dt": "t", "q": item},
                                )
                                if r2.status_code == 200:
                                    d2 = r2.json()
                                    out[idx] = html.unescape(
                                        "".join(p[0] for p in d2[0] if p and p[0]).strip()
                                    )
                            except Exception:
                                pass
        except Exception:
            pass
        return start_idx, out

    starts = list(range(0, len(texts), batch_size))
    if len(starts) <= 1:
        for st in starts:
            s_idx, chunk_res = _translate_batch(st)
            for i, val in enumerate(chunk_res):
                results[s_idx + i] = val
    else:
        with ThreadPoolExecutor(max_workers=4) as pool:
            for s_idx, chunk_res in pool.map(_translate_batch, starts):
                for i, val in enumerate(chunk_res):
                    results[s_idx + i] = val

    return results


POS_VI_MAP = {
    "名詞": "Danh từ",
    "動詞": "Động từ",
    "形容詞": "Tính từ đuôi い",
    "形容動詞": "Tính từ đuôi な",
    "副詞": "Phó từ",
    "連体詞": "Liên thể từ",
    "接続詞": "Liên từ",
    "感動詞": "Thán từ",
    "助詞": "Trợ từ",
    "助動詞": "Trợ động từ",
    "接頭詞": "Tiền tố",
}


def _single_translate_vi(text: str, sl: str) -> tuple[str, list[str]]:
    if not text.strip():
        return "", []
    if sl == "vi":
        return text, []
    try:
        resp = httpx.get(
            "https://translate.googleapis.com/translate_a/single",
            params=[
                ("client", "gtx"),
                ("sl", sl or "auto"),
                ("tl", "vi"),
                ("dt", "t"),
                ("dt", "bd"),
                ("q", text),
            ],
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=8.0,
        )
        if resp.status_code != 200:
            return "", []
        data = resp.json()
        main_tr = "".join(part[0] for part in (data[0] or []) if part and part[0])
        main_tr = unicodedata.normalize("NFC", html.unescape(main_tr).strip())

        alts: list[str] = []
        if len(data) > 1 and isinstance(data[1], list):
            for grp in data[1][:2]:
                if isinstance(grp, list) and len(grp) > 1 and isinstance(grp[1], list):
                    for candidate in grp[1][:3]:
                        c = unicodedata.normalize("NFC", str(candidate).strip())
                        if c and c.lower() != main_tr.lower() and c not in alts:
                            alts.append(c)
        return main_tr, alts[:4]
    except Exception:
        return "", []


@lru_cache(maxsize=512)
def lookup_word_vi(word: str, lang: str = "ja") -> dict[str, Any]:
    """
    Instant word/phrase lookup returning Vietnamese translation, reading/romaji,
    part-of-speech, and dictionary/base form (especially helpful for conjugated Japanese).
    """
    cleaned = re.sub(r"^[。、！？!?.,「」『』（）()\[\]\"'\s]+|[。、！？!?.,「」『』（）()\[\]\"'\s]+$", "", (word or "").strip())
    if not cleaned:
        cleaned = (word or "").strip()

    detected = detect_language(cleaned, lang)
    reading = ""
    romaji = ""
    pos_vi = ""
    base_form = ""
    base_reading = ""

    if detected == "ja" and cleaned:
        tokens = list(get_janome().tokenize(cleaned))
        hira_parts: list[str] = []
        primary_tok = None
        for tok in tokens:
            surf = tok.surface
            if tok.reading and tok.reading != "*":
                hira_parts.append(katakana_to_hiragana(tok.reading))
            else:
                k_parts = get_kakasi().convert(surf)
                hira_parts.append("".join(p.get("hira", p.get("orig", "")) for p in k_parts))

            main_pos = tok.part_of_speech.split(",")[0]
            if primary_tok is None and main_pos in ("動詞", "形容詞", "名詞", "副詞", "接続詞", "感動詞", "連体詞"):
                primary_tok = tok

        reading = "".join(hira_parts)
        k_romaji = get_kakasi().convert(cleaned)
        romaji = " ".join(p.get("hepburn", "") for p in k_romaji if p.get("hepburn", "").strip()).strip()

        if primary_tok is not None:
            main_pos = primary_tok.part_of_speech.split(",")[0]
            pos_vi = POS_VI_MAP.get(main_pos, "")
            bf = primary_tok.base_form
            if bf and bf != "*" and bf != cleaned:
                base_form = bf
                bf_parts = get_kakasi().convert(bf)
                base_reading = "".join(p.get("hira", p.get("orig", "")) for p in bf_parts)

    translation, alternatives = _single_translate_vi(cleaned, detected)

    base_translation = ""
    if base_form:
        base_translation, _ = _single_translate_vi(base_form, detected)
        if base_translation.lower() == translation.lower():
            base_translation = ""

    return {
        "word": cleaned,
        "language": detected,
        "reading": reading if reading != cleaned else "",
        "romaji": romaji,
        "pos": pos_vi,
        "translation": translation,
        "alternatives": alternatives,
        "base_form": base_form,
        "base_reading": base_reading if base_reading != base_form else "",
        "base_translation": base_translation,
    }


# ===================== PRONUNCIATION CHECKER (PHONETIC SCORING) =====================

_STRIP_PHON_PUNCT_RE = re.compile(r"[。、！？!?,.\-—–「」『』（）()\[\]\"'’‘“”・…\s〜~♪♫]+")

_VOWEL_FOR_KANA = {
    "あ": "あ", "か": "あ", "が": "あ", "さ": "あ", "ざ": "あ", "た": "あ", "だ": "あ", "な": "あ", "は": "あ", "ば": "あ", "ぱ": "あ", "ま": "あ", "や": "あ", "ら": "あ", "わ": "あ", "ぁ": "あ", "ゃ": "あ",
    "い": "い", "き": "い", "ぎ": "い", "し": "い", "じ": "い", "ち": "い", "ぢ": "い", "に": "い", "ひ": "い", "び": "い", "ぴ": "い", "み": "い", "り": "い", "ぃ": "い",
    "う": "う", "く": "う", "ぐ": "う", "す": "う", "ず": "う", "つ": "う", "づ": "う", "ぬ": "う", "ふ": "う", "ぶ": "う", "ぷ": "う", "む": "う", "ゆ": "う", "る": "う", "ぅ": "う", "ゅ": "う",
    "え": "え", "け": "え", "げ": "え", "せ": "え", "ぜ": "え", "て": "え", "で": "え", "ね": "え", "へ": "え", "べ": "え", "ぺ": "え", "め": "え", "れ": "え", "ぇ": "え",
    "お": "お", "こ": "お", "ご": "お", "そ": "お", "ぞ": "お", "と": "お", "ど": "お", "の": "お", "ほ": "お", "ぼ": "お", "ぽ": "お", "も": "お", "よ": "お", "ろ": "お", "を": "お", "ぉ": "お", "ょ": "お",
}

_KANJI_DIGITS = "〇一二三四五六七八九"


def _int_to_jp_kanji(n: int) -> str:
    if n == 0:
        return "ゼロ"
    if n >= 10000:
        return str(n)
    parts: list[str] = []
    thousands, rem = divmod(n, 1000)
    hundreds, rem = divmod(rem, 100)
    tens, ones = divmod(rem, 10)
    if thousands:
        parts.append(("" if thousands == 1 else _KANJI_DIGITS[thousands]) + "千")
    if hundreds:
        parts.append(("" if hundreds == 1 else _KANJI_DIGITS[hundreds]) + "百")
    if tens:
        parts.append(("" if tens == 1 else _KANJI_DIGITS[tens]) + "十")
    if ones:
        parts.append(_KANJI_DIGITS[ones])
    return "".join(parts)


def _normalize_jp_numbers(text: str) -> str:
    return re.sub(r"\d+", lambda m: _int_to_jp_kanji(int(m.group(0))) if len(m.group(0)) <= 4 else m.group(0), text)


def _expand_chouon(hira: str) -> str:
    out: list[str] = []
    for ch in hira:
        if ch == "ー" and out:
            out.append(_VOWEL_FOR_KANA.get(out[-1], "ー"))
        else:
            out.append(ch)
    return "".join(out)


def to_japanese_phonetic(text: str) -> str:
    """
    Convert any Japanese text (Kanji/Katakana/Hiragana/digits) into normalized
    spoken phonetic Hiragana so homophones and orthography differences never
    unfairly penalize pronunciation accuracy.
    """
    cleaned = unicodedata.normalize("NFKC", (text or "").strip())
    cleaned = _STRIP_PHON_PUNCT_RE.sub("", cleaned)
    if not cleaned:
        return ""
    cleaned = _normalize_jp_numbers(cleaned)

    tokens = list(get_janome().tokenize(cleaned))
    parts: list[str] = []
    for tok in tokens:
        surf = tok.surface
        main_pos = tok.part_of_speech.split(",")[0]
        if main_pos == "助詞" and surf == "は":
            parts.append("わ")
            continue
        if main_pos == "助詞" and surf == "へ":
            parts.append("え")
            continue
        if main_pos == "助詞" and surf == "を":
            parts.append("お")
            continue

        raw_read = tok.reading
        if raw_read and raw_read != "*":
            hira = katakana_to_hiragana(raw_read)
        elif contains_kanji(surf):
            k_parts = get_kakasi().convert(surf)
            hira = "".join(p.get("hira", p.get("orig", "")) for p in k_parts)
        else:
            hira = katakana_to_hiragana(surf)
        parts.append(hira)

    phon = "".join(parts)
    phon = _STRIP_PHON_PUNCT_RE.sub("", phon)
    phon = _expand_chouon(phon)
    # Spoken phonetic equivalences in modern Japanese
    phon = phon.replace("を", "お").replace("ぢ", "じ").replace("づ", "ず")
    phon = phon.replace("こんにちは", "こんにちわ").replace("こんばんは", "こんばんわ")
    return phon.lower()


_EN_CONTRACTIONS = {
    "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are",
    "he's": "he is", "she's": "she is", "it's": "it is", "that's": "that is",
    "there's": "there is", "what's": "what is", "who's": "who is", "let's": "let us",
    "don't": "do not", "doesn't": "does not", "didn't": "did not",
    "can't": "can not", "cannot": "can not", "won't": "will not", "wouldn't": "would not",
    "shouldn't": "should not", "couldn't": "could not", "isn't": "is not",
    "aren't": "are not", "wasn't": "was not", "weren't": "were not",
    "haven't": "have not", "hasn't": "has not", "hadn't": "had not",
    "i've": "i have", "you've": "you have", "we've": "we have", "they've": "they have",
    "i'll": "i will", "you'll": "you will", "he'll": "he will", "she'll": "she will",
    "we'll": "we will", "they'll": "they will", "i'd": "i would", "you'd": "you would",
}


def _normalize_latin_words(text: str) -> list[str]:
    s = unicodedata.normalize("NFKC", (text or "").lower().strip())
    s = s.replace("’", "'").replace("‘", "'")
    s = re.sub(r"[^a-z0-9'\s]+", " ", s)
    words: list[str] = []
    for raw in s.split():
        expanded = _EN_CONTRACTIONS.get(raw, raw)
        for part in expanded.split():
            cleaned = part.strip("'")
            if cleaned:
                words.append(cleaned)
    return words


def _levenshtein_align(seq_a: list[str], seq_b: list[str]) -> tuple[int, list[str]]:
    """
    Return (edit_distance, ops_for_a) where ops_for_a has length len(seq_a)
    and each item is 'match', 'sub', or 'del'.
    """
    m, n = len(seq_a), len(seq_b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i
    for j in range(n + 1):
        dp[0][j] = j

    for i in range(1, m + 1):
        ai = seq_a[i - 1]
        row = dp[i]
        prev_row = dp[i - 1]
        for j in range(1, n + 1):
            cost = 0 if ai == seq_b[j - 1] else 1
            sub_c = prev_row[j - 1] + cost
            del_c = prev_row[j] + 1
            ins_c = row[j - 1] + 1
            row[j] = sub_c if sub_c <= del_c and sub_c <= ins_c else (del_c if del_c <= ins_c else ins_c)

    ops_a = ["del"] * m
    i, j = m, n
    while i > 0 or j > 0:
        if i > 0 and j > 0 and seq_a[i - 1] == seq_b[j - 1] and dp[i][j] == dp[i - 1][j - 1]:
            ops_a[i - 1] = "match"
            i -= 1
            j -= 1
        elif i > 0 and j > 0 and dp[i][j] == dp[i - 1][j - 1] + 1:
            ops_a[i - 1] = "sub"
            i -= 1
            j -= 1
        elif i > 0 and dp[i][j] == dp[i - 1][j] + 1:
            ops_a[i - 1] = "del"
            i -= 1
        else:
            j -= 1

    return dp[m][n], ops_a


def _verdict_for_score(score: int) -> tuple[str, str]:
    if score >= 90:
        return "🌟 Xuất sắc! Phát âm rất chuẩn", "Bạn nói rất tự nhiên và rõ ràng. Có thể chuyển sang câu tiếp theo!"
    if score >= 75:
        return "👍 Khá chuẩn!", "Hầu hết các cụm đã đúng, thử luyện lại vài cụm màu cam/đỏ nhé."
    if score >= 50:
        return "🎯 Gần được rồi!", "Nghe lại câu mẫu (E) rồi nhấn R đọc chậm, rõ từng cụm một."
    return "🔁 Cần luyện thêm", "Hãy bấm Nghe mẫu (hoặc giảm tốc độ 0.75x) và thử đọc lại từng phần."


def evaluate_pronunciation(
    expected_text: str,
    expected_chunks: list[dict[str, Any]] | None,
    spoken_text: str,
    alternatives: list[str] | None = None,
    language: str = "ja",
) -> dict[str, Any]:
    """
    Evaluate learner speech recognition output against expected shadowing sentence
    using phonetic (mora-level Hiragana for Japanese, word-level for Latin languages)
    alignment. Returns overall % accuracy and per-chunk status ('good'|'warn'|'bad').
    """
    detected = detect_language(expected_text, language)
    candidates: list[str] = []
    for cand in [spoken_text] + list(alternatives or []):
        c = (cand or "").strip()
        if c and c not in candidates:
            candidates.append(c)

    raw_chunks = expected_chunks if expected_chunks else [{"text": expected_text, "reading": ""}]

    if not candidates:
        verdict, tip = _verdict_for_score(0)
        return {
            "score": 0,
            "verdict": verdict,
            "tip": "Không nhận diện được giọng nói. Hãy kiểm tra micro và đọc to rõ hơn nhé.",
            "language": detected,
            "spoken_best": "",
            "expected_reading": to_japanese_phonetic(expected_text) if detected == "ja" else expected_text,
            "spoken_reading": "",
            "chunks": [{"text": str(c.get("text", "")), "score": 0, "status": "bad"} for c in raw_chunks],
        }

    if detected == "ja":
        chunk_phons: list[str] = []
        chunk_spans: list[tuple[int, int]] = []
        cursor = 0
        for ch in raw_chunks:
            ch_txt = str(ch.get("text", ""))
            ch_read = str(ch.get("reading", ""))
            # Prefer full phonetic conversion of surface text (properly resolves particles は/へ/を & numbers),
            # falling back to chunk reading if needed
            ph = to_japanese_phonetic(ch_txt) or to_japanese_phonetic(ch_read)
            chunk_phons.append(ph)
            chunk_spans.append((cursor, cursor + len(ph)))
            cursor += len(ph)

        exp_seq = list("".join(chunk_phons))
        exp_phon_str = "".join(exp_seq)

        best_res: dict[str, Any] | None = None
        for cand in candidates:
            spk_phon = to_japanese_phonetic(cand)
            spk_seq = list(spk_phon)
            m, n = len(exp_seq), len(spk_seq)
            if m == 0:
                score = 100
                ops_a: list[str] = []
            elif n == 0:
                score = 0
                ops_a = ["del"] * m
            else:
                dist, ops_a = _levenshtein_align(exp_seq, spk_seq)
                score = max(0, min(100, round((1.0 - dist / max(m, n)) * 100)))

            if best_res is None or score > best_res["score"]:
                chunk_results = []
                for idx, ch in enumerate(raw_chunks):
                    s_i, e_i = chunk_spans[idx]
                    c_len = e_i - s_i
                    if c_len <= 0:
                        c_score = 100
                    else:
                        matched = sum(1 for k in range(s_i, e_i) if k < len(ops_a) and ops_a[k] == "match")
                        c_score = round((matched / c_len) * 100)
                    status = "good" if c_score >= 80 else ("warn" if c_score >= 45 else "bad")
                    chunk_results.append({
                        "text": str(ch.get("text", "")),
                        "reading": chunk_phons[idx],
                        "score": c_score,
                        "status": status,
                    })
                best_res = {
                    "score": score,
                    "spoken_best": cand,
                    "expected_reading": exp_phon_str,
                    "spoken_reading": spk_phon,
                    "chunks": chunk_results,
                }
    else:
        chunk_word_lists: list[list[str]] = []
        chunk_spans = []
        cursor = 0
        for ch in raw_chunks:
            wlist = _normalize_latin_words(str(ch.get("text", "")))
            chunk_word_lists.append(wlist)
            chunk_spans.append((cursor, cursor + len(wlist)))
            cursor += len(wlist)

        exp_seq = [w for wl in chunk_word_lists for w in wl]
        best_res = None
        for cand in candidates:
            spk_seq = _normalize_latin_words(cand)
            m, n = len(exp_seq), len(spk_seq)
            if m == 0:
                score = 100
                ops_a = []
            elif n == 0:
                score = 0
                ops_a = ["del"] * m
            else:
                dist, ops_a = _levenshtein_align(exp_seq, spk_seq)
                score = max(0, min(100, round((1.0 - dist / max(m, n)) * 100)))

            if best_res is None or score > best_res["score"]:
                chunk_results = []
                for idx, ch in enumerate(raw_chunks):
                    s_i, e_i = chunk_spans[idx]
                    c_len = e_i - s_i
                    if c_len <= 0:
                        c_score = 100
                    else:
                        matched = sum(1 for k in range(s_i, e_i) if k < len(ops_a) and ops_a[k] == "match")
                        c_score = round((matched / c_len) * 100)
                    status = "good" if c_score >= 80 else ("warn" if c_score >= 45 else "bad")
                    chunk_results.append({
                        "text": str(ch.get("text", "")),
                        "reading": " ".join(chunk_word_lists[idx]),
                        "score": c_score,
                        "status": status,
                    })
                best_res = {
                    "score": score,
                    "spoken_best": cand,
                    "expected_reading": " ".join(exp_seq),
                    "spoken_reading": " ".join(spk_seq),
                    "chunks": chunk_results,
                }

    assert best_res is not None
    verdict, tip = _verdict_for_score(best_res["score"])
    return {
        "score": best_res["score"],
        "verdict": verdict,
        "tip": tip,
        "language": detected,
        "spoken_best": best_res["spoken_best"],
        "expected_reading": best_res["expected_reading"],
        "spoken_reading": best_res["spoken_reading"],
        "chunks": best_res["chunks"],
    }


