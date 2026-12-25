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


# ===================== SENTENCE ANALYZER (NHAI BUNPO STYLE) =====================

POS_KEY_MAP = {
    "名詞": "noun",
    "動詞": "verb",
    "形容詞": "adj",
    "形容動詞": "adj",
    "副詞": "adv",
    "連体詞": "adj",
    "接続詞": "conj",
    "感動詞": "other",
    "助詞": "particle",
    "助動詞": "aux",
    "接頭詞": "other",
    "記号": "punct",
    "フィラー": "other",
}

PARTICLE_ROLE_VI = {
    "は": "Chủ đề (は)",
    "が": "Chủ ngữ (が)",
    "を": "Tân ngữ (を)",
    "に": "Đích / Thời điểm (に)",
    "で": "Địa điểm / Phương tiện (で)",
    "へ": "Phương hướng (へ)",
    "と": "Cùng / Liệt kê / Trích dẫn (と)",
    "の": "Sở hữu / Bổ nghĩa (の)",
    "も": "Cũng (も)",
    "から": "Từ / Vì (から)",
    "まで": "Đến (まで)",
    "より": "So sánh hơn (より)",
    "や": "Liệt kê mẫu (や)",
    "か": "Nghi vấn / Hoặc (か)",
    "ね": "Xác nhận cảm thán (ね)",
    "よ": "Nhấn mạnh thông tin (よ)",
    "けど": "Nhưng (けど)",
    "けれど": "Nhưng (けれど)",
    "ので": "Vì (ので)",
    "のに": "Mặc dù (のに)",
    "て": "Nối hành động (て)",
}


def analyze_japanese_sentence(sentence: str) -> dict[str, Any]:
    """
    Deep morphological & grammatical analysis of any Japanese sentence using
    Janome + Pykakasi + Vietnamese translation (100% free, no AI credit needed).
    """
    cleaned = (sentence or "").strip()
    if not cleaned:
        return {
            "sentence": "",
            "translation": "",
            "reading": "",
            "romaji": "",
            "tokens": [],
            "chunks": [],
            "kanji_list": [],
        }

    raw_tokens = list(get_janome().tokenize(cleaned))
    tokens_out: list[dict[str, Any]] = []
    hira_parts: list[str] = []

    for tok in raw_tokens:
        surf = tok.surface
        if not surf.strip():
            continue
        pos_parts = tok.part_of_speech.split(",")
        main_pos = pos_parts[0]
        sub_pos = pos_parts[1] if len(pos_parts) > 1 else ""
        pos_key = POS_KEY_MAP.get(main_pos, "other")
        pos_vi = POS_VI_MAP.get(main_pos, "Ký hiệu" if main_pos == "記号" else main_pos)
        if main_pos == "名詞" and sub_pos == "代名詞":
            pos_vi = "Đại từ"
        elif main_pos == "名詞" and sub_pos == "数":
            pos_vi = "Số từ"

        raw_read = tok.reading
        if raw_read and raw_read != "*":
            hira = katakana_to_hiragana(raw_read)
        elif contains_kanji(surf):
            kp = get_kakasi().convert(surf)
            hira = "".join(p.get("hira", p.get("orig", "")) for p in kp)
        else:
            hira = katakana_to_hiragana(surf)
        hira_parts.append(hira)

        k_rom = get_kakasi().convert(surf)
        rom = "".join(p.get("hepburn", "") for p in k_rom).strip()

        base_form = tok.base_form if tok.base_form and tok.base_form != "*" else surf
        role = ""
        if main_pos == "助詞":
            role = PARTICLE_ROLE_VI.get(surf, "Trợ từ")
        elif main_pos == "動詞":
            role = "Vị ngữ / Động từ"
        elif main_pos in ("形容詞", "形容動詞"):
            role = "Bổ ngữ / Tính từ"

        tokens_out.append({
            "surface": surf,
            "reading": hira if hira != surf else "",
            "romaji": rom,
            "pos_jp": main_pos,
            "pos_sub": sub_pos if sub_pos != "*" else "",
            "pos_vi": pos_vi,
            "pos_key": pos_key,
            "base_form": base_form if base_form != surf else "",
            "infl_form": tok.infl_form if tok.infl_form and tok.infl_form != "*" else "",
            "role": role,
        })

    # Tag the token immediately preceding は / が / を with Subject/Topic/Object grammatical role
    for i in range(1, len(tokens_out)):
        t_cur = tokens_out[i]
        t_prev = tokens_out[i - 1]
        if t_cur["pos_jp"] == "助詞" and t_prev["pos_key"] == "noun":
            if t_cur["surface"] == "は":
                t_prev["role"] = "Chủ đề câu"
            elif t_cur["surface"] == "が":
                t_prev["role"] = "Chủ ngữ"
            elif t_cur["surface"] == "を":
                t_prev["role"] = "Tân ngữ trực tiếp"

    chunks = tokenize_japanese_bunsetsu(cleaned)
    full_reading = "".join(hira_parts)
    k_full_rom = get_kakasi().convert(cleaned)
    full_romaji = " ".join(p.get("hepburn", "") for p in k_full_rom if p.get("hepburn", "").strip()).strip()

    # Translate full sentence + each non-punctuation chunk in a single batch call
    chunk_texts = [c["text"] for c in chunks]
    batch_inputs = [cleaned] + chunk_texts
    batch_translated = translate_texts_to_vi(batch_inputs, source_lang="ja")
    full_translation = batch_translated[0] if batch_translated else ""
    for i, ch in enumerate(chunks):
        ch["meaning"] = batch_translated[i + 1] if (i + 1) < len(batch_translated) else ""

    # Collect unique Kanji characters appearing in the sentence
    seen_k: set[str] = set()
    kanji_list: list[str] = []
    for ch in cleaned:
        if contains_kanji(ch) and ch not in seen_k:
            seen_k.add(ch)
            kanji_list.append(ch)

    return {
        "sentence": cleaned,
        "translation": full_translation,
        "reading": full_reading,
        "romaji": full_romaji,
        "tokens": tokens_out,
        "chunks": chunks,
        "kanji_list": kanji_list,
    }


# ===================== PITCH ACCENT DICTIONARY (NHAI ACCENT STYLE) =====================

_SMALL_YOON = set("ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ")

# Curated high-frequency Tokyo Standard pitch accent database:
# key (surface or reading) -> list of (reading_hira, [downstep_positions], note)
_BUILTIN_PITCH_DB: dict[str, list[tuple[str, list[int], str]]] = {
    "日本": [("にほん", [2], "Nhật Bản (Nakadaka)"), ("にっぽん", [3], "Nhật Bản (trang trọng)")],
    "にほん": [("にほん", [2], "Nhật Bản")],
    "日本語": [("にほんご", [0], "Tiếng Nhật (Heiban)")],
    "にほんご": [("にほんご", [0], "Tiếng Nhật")],
    "橋": [("はし", [2], "Cây cầu — Odaka (trợ từ はし↓が)")],
    "箸": [("はし", [1], "Đôi đũa — Atamadaka (は↓しが)")],
    "端": [("はし", [0], "Mép, rìa — Heiban (はし が)")],
    "はし": [("はし", [2, 1, 0], "2: 橋 (cầu) · 1: 箸 (đũa) · 0: 端 (mép)")],
    "雨": [("あめ", [1], "Mưa — Atamadaka (あ↓めが)")],
    "飴": [("あめ", [0], "Kẹo — Heiban (あめ が)")],
    "あめ": [("あめ", [1, 0], "1: 雨 (mưa) · 0: 飴 (kẹo)")],
    "花": [("はな", [2], "Bông hoa — Odaka (はな↓が)")],
    "鼻": [("はな", [0], "Cái mũi — Heiban (はな が)")],
    "はな": [("はな", [2, 0], "2: 花 (hoa) · 0: 鼻 (mũi)")],
    "雲": [("くも", [1], "Đám mây — Atamadaka")],
    "蜘蛛": [("くも", [1, 0], "Con nhện")],
    "神": [("かみ", [1], "Thần linh — Atamadaka")],
    "紙": [("かみ", [2], "Giấy — Odaka")],
    "髪": [("かみ", [2], "Tóc — Odaka")],
    "鮭": [("さけ", [1], "Cá hồi — Atamadaka")],
    "酒": [("さけ", [0], "Rượu — Heiban")],
    "今": [("いま", [1], "Bây giờ")],
    "居間": [("いま", [2], "Phòng khách")],
    "暑い": [("あつい", [2], "Nóng (thời tiết)")],
    "熱い": [("あつい", [2], "Nóng (vật)")],
    "厚い": [("あつい", [0], "Dày — Heiban")],
    "食べる": [("たべる", [2], "Ăn — Nakadaka")],
    "飲む": [("のむ", [1], "Uống — Atamadaka")],
    "見る": [("みる", [1], "Xem, nhìn — Atamadaka")],
    "行く": [("いく", [0], "Đi — Heiban")],
    "来る": [("くる", [1], "Đến — Atamadaka")],
    "帰る": [("かえる", [1], "Về nhà — Atamadaka")],
    "書く": [("かく", [1], "Viết — Atamadaka")],
    "読む": [("よむ", [1], "Đọc — Atamadaka")],
    "聞く": [("きく", [0], "Nghe / Hỏi — Heiban")],
    "話す": [("はなす", [2], "Nói chuyện — Nakadaka")],
    "買う": [("かう", [0], "Mua — Heiban")],
    "寝る": [("ねる", [0], "Ngủ — Heiban")],
    "起きる": [("おきる", [2], "Thức dậy — Nakadaka")],
    "勉強": [("べんきょう", [0], "Học tập — Heiban")],
    "仕事": [("しごと", [0], "Công việc — Heiban")],
    "学校": [("がっこう", [0], "Trường học — Heiban")],
    "先生": [("せんせい", [3], "Giáo viên — Nakadaka")],
    "学生": [("がくせい", [0], "Học sinh / Sinh viên — Heiban")],
    "会社": [("かいしゃ", [0], "Công ty — Heiban")],
    "友達": [("ともだち", [0], "Bạn bè — Heiban")],
    "家族": [("かぞく", [1], "Gia đình — Atamadaka")],
    "時間": [("じかん", [0], "Thời gian — Heiban")],
    "毎日": [("まいにち", [1], "Mỗi ngày — Atamadaka")],
    "今日": [("きょう", [1], "Hôm nay — Atamadaka")],
    "昨日": [("きのう", [2], "Hôm qua — Odaka")],
    "明日": [("あした", [3, 0], "Ngày mai — Odaka / Heiban")],
    "朝": [("あさ", [1], "Buổi sáng — Atamadaka")],
    "昼": [("ひる", [2], "Buổi trưa — Odaka")],
    "夜": [("よる", [1], "Buổi tối / đêm — Atamadaka")],
    "天気": [("てんき", [1], "Thời tiết — Atamadaka")],
    "電車": [("でんしゃ", [0, 1], "Tàu điện — Heiban / Atamadaka")],
    "図書館": [("としょかん", [2], "Thư viện — Nakadaka")],
    "病院": [("びょういん", [0], "Bệnh viện — Heiban")],
    "銀行": [("ぎんこう", [0], "Ngân hàng — Heiban")],
    "部屋": [("へや", [2], "Căn phòng — Odaka")],
    "映画": [("えいが", [1, 0], "Phim ảnh — Atamadaka / Heiban")],
    "音楽": [("おんがく", [1], "Âm nhạc — Atamadaka")],
    "料理": [("りょうり", [1], "Nấu ăn / Món ăn — Atamadaka")],
    "水": [("みず", [0], "Nước — Heiban")],
    "お茶": [("おちゃ", [0], "Trà — Heiban")],
    "コーヒー": [("こーひー", [3], "Cà phê — Nakadaka")],
    "ご飯": [("ごはん", [1], "Cơm / Bữa ăn — Atamadaka")],
    "猫": [("ねこ", [1], "Con mèo — Atamadaka")],
    "犬": [("いぬ", [2], "Con chó — Odaka")],
    "山": [("やま", [2], "Ngọn núi — Odaka")],
    "川": [("かわ", [2], "Con sông — Odaka")],
    "海": [("うみ", [1], "Biển — Atamadaka")],
    "空": [("そら", [1], "Bầu trời — Atamadaka")],
    "好き": [("すき", [2], "Thích — Odaka")],
    "嫌い": [("きらい", [0], "Ghét — Heiban")],
    "美味しい": [("おいしい", [3, 0], "Ngon — Nakadaka / Heiban")],
    "楽しい": [("たのしい", [3], "Vui vẻ — Nakadaka")],
    "難しい": [("むずかしい", [4, 0], "Khó — Nakadaka / Heiban")],
    "簡単": [("かんたん", [0], "Đơn giản — Heiban")],
    "大丈夫": [("だいじょうぶ", [3], "Không sao / Ổn — Nakadaka")],
    "ありがとう": [("ありがとう", [2], "Cảm ơn — Nakadaka")],
    "おはよう": [("おはよう", [0], "Chào buổi sáng — Heiban")],
    "こんにちは": [("こんにちは", [5], "Xin chào — Odaka")],
    "こんばんは": [("こんばんは", [5], "Chào buổi tối — Odaka")],
    "さようなら": [("さようなら", [4], "Tạm biệt — Nakadaka")],
    "すみません": [("すみません", [4], "Xin lỗi / Làm phiền — Nakadaka")],
    "私": [("わたし", [0], "Tôi — Heiban")],
    "あなた": [("あなた", [2], "Bạn — Nakadaka")],
    "名前": [("なまえ", [0], "Tên — Heiban")],
    "お金": [("おかね", [0], "Tiền — Heiban")],
    "携帯": [("けいたい", [0], "Điện thoại di động — Heiban")],
    "パソコン": [("ぱそこん", [0], "Máy tính cá nhân — Heiban")],
    "日本語能力試験": [("にほんごのうりょくしけん", [9], "Kỳ thi JLPT")],
}


def split_japanese_morae(hira: str) -> list[str]:
    morae: list[str] = []
    for ch in hira:
        if ch in _SMALL_YOON and morae:
            morae[-1] += ch
        elif not _STRIP_PHON_PUNCT_RE.match(ch):
            morae.append(ch)
    return morae


def build_pitch_pattern(morae: list[str], downstep: int) -> dict[str, Any]:
    """
    Build H/L pitch array for morae + following particle (が) according to
    Standard Tokyo Japanese Pitch Accent rules.
    """
    n = len(morae)
    if n == 0:
        return {"downstep": 0, "type_jp": "平板", "type_vi": "Heiban (Ngang)", "levels": [], "particle_level": "H"}

    d = max(0, min(n, int(downstep)))
    levels: list[str] = []
    if d == 0:
        # Heiban: L H H ... H (+ particle H)
        for i in range(n):
            levels.append("L" if i == 0 else "H")
        p_lvl = "H"
        t_jp, t_vi = "平板 (0)", "Heiban — Ngang (thấp âm đầu, cao đều không xuống)"
    elif d == 1:
        # Atamadaka: H L L ... L (+ particle L)
        for i in range(n):
            levels.append("H" if i == 0 else "L")
        p_lvl = "L"
        t_jp, t_vi = "頭高 (1)", "Atamadaka — Cao đầu (cao âm đầu rồi hạ thấp)"
    elif d == n:
        # Odaka: L H H ... H (+ particle L)
        for i in range(n):
            levels.append("L" if i == 0 else "H")
        p_lvl = "L"
        t_jp, t_vi = f"尾高 ({d})", "Odaka — Cao đuôi (hạ xuống ở trợ từ phía sau)"
    else:
        # Nakadaka: L H ... H (at index d-1) L ... L (+ particle L)
        for i in range(n):
            if i == 0:
                levels.append("L")
            elif i < d:
                levels.append("H")
            else:
                levels.append("L")
        p_lvl = "L"
        t_jp, t_vi = f"中高 ({d})", f"Nakadaka — Cao giữa (xuống giọng sau mora thứ {d})"

    return {
        "downstep": d,
        "type_jp": t_jp,
        "type_vi": t_vi,
        "levels": levels,
        "particle_level": p_lvl,
    }


@lru_cache(maxsize=256)
def _fetch_wiktionary_pitch(word: str) -> list[int]:
    """Query English Wiktionary wikitext for {{ja-pron|...|acc=N}} Tokyo pitch accent numbers."""
    try:
        resp = httpx.get(
            "https://en.wiktionary.org/w/api.php",
            params={
                "action": "parse",
                "page": word,
                "prop": "wikitext",
                "format": "json",
            },
            headers={"User-Agent": "ShadowTube/1.0 (Japanese Learner App)"},
            timeout=4.5,
        )
        if resp.status_code != 200:
            return []
        wt = resp.json().get("parse", {}).get("wikitext", {}).get("*", "")
        if not wt:
            return []
        accs: list[int] = []
        for m in re.finditer(r"\{\{ja-pron[^}]*\}\}", wt):
            tpl = m.group(0)
            for am in re.finditer(r"\|acc\d*=(\d+)", tpl):
                val = int(am.group(1))
                if val not in accs:
                    accs.append(val)
        return accs[:3]
    except Exception:
        return []


def lookup_pitch_accent(word: str) -> dict[str, Any]:
    """Look up Tokyo Standard Japanese pitch accent with visual H/L mora pattern."""
    cleaned = (word or "").strip()
    if not cleaned:
        return {"word": "", "found": False, "entries": []}

    # Determine reading via Janome/Pykakasi
    tokens = list(get_janome().tokenize(cleaned))
    hira_parts: list[str] = []
    for tok in tokens:
        if tok.reading and tok.reading != "*":
            hira_parts.append(katakana_to_hiragana(tok.reading))
        elif contains_kanji(tok.surface):
            kp = get_kakasi().convert(tok.surface)
            hira_parts.append("".join(p.get("hira", p.get("orig", "")) for p in kp))
        else:
            hira_parts.append(katakana_to_hiragana(tok.surface))
    reading = "".join(hira_parts)
    romaji = " ".join(p.get("hepburn", "") for p in get_kakasi().convert(cleaned) if p.get("hepburn", "").strip()).strip()
    meaning, _ = _single_translate_vi(cleaned, "ja")

    entries: list[dict[str, Any]] = []
    source = "Từ điển chuẩn Tokyo (ShadowTube)"

    db_hits = _BUILTIN_PITCH_DB.get(cleaned) or _BUILTIN_PITCH_DB.get(reading)
    if db_hits:
        for rd, downsteps, note in db_hits:
            morae = split_japanese_morae(rd)
            patterns = [build_pitch_pattern(morae, d) for d in downsteps]
            entries.append({
                "reading": rd,
                "morae": morae,
                "patterns": patterns,
                "note": note,
            })
    else:
        wiki_accs = _fetch_wiktionary_pitch(cleaned)
        if not wiki_accs and reading and reading != cleaned:
            wiki_accs = _fetch_wiktionary_pitch(reading)
        morae = split_japanese_morae(reading)
        if wiki_accs:
            source = "Wiktionary (Tokyo Standard)"
            entries.append({
                "reading": reading,
                "morae": morae,
                "patterns": [build_pitch_pattern(morae, d) for d in wiki_accs],
                "note": meaning or "Dữ liệu trọng âm từ Wiktionary",
            })
        else:
            source = "Ước tính tham khảo (chưa có dữ liệu Wiktionary)"
            # Provide Heiban (0) reference + links to OJAD/Wiktionary so learner always sees mora breakdown
            entries.append({
                "reading": reading,
                "morae": morae,
                "patterns": [build_pitch_pattern(morae, 0)],
                "note": "Chưa có dữ liệu trọng âm chính xác cho từ này — hiển thị tách mora mẫu & liên kết OJAD bên dưới.",
                "estimated": True,
            })

    return {
        "word": cleaned,
        "reading": reading,
        "romaji": romaji,
        "meaning": meaning,
        "source": source,
        "found": bool(db_hits) or (source.startswith("Wiktionary")),
        "entries": entries,
    }



