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

