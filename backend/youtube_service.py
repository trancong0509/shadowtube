import html
import os
import re
from typing import Any

import httpx
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api.proxies import GenericProxyConfig

YOUTUBE_ID_PATTERNS = [
    re.compile(r"(?:youtube\.com/watch\?.*?v=)([a-zA-Z0-9_-]{11})"),
    re.compile(r"(?:youtu\.be/)([a-zA-Z0-9_-]{11})"),
    re.compile(r"(?:youtube\.com/embed/)([a-zA-Z0-9_-]{11})"),
    re.compile(r"(?:youtube\.com/shorts/)([a-zA-Z0-9_-]{11})"),
    re.compile(r"(?:youtube\.com/live/)([a-zA-Z0-9_-]{11})"),
    re.compile(r"^([a-zA-Z0-9_-]{11})$"),
]

SENTENCE_END_RE = re.compile(r"[。！？.!?…』」\"\']+$")
NON_SPEECH_RE = re.compile(r"^[\[\(（【♪♫\s]+.*[\]\)）】♪♫\s]+$")


def extract_video_id(url_or_id: str) -> str | None:
    s = (url_or_id or "").strip()
    if not s:
        return None
    for pat in YOUTUBE_ID_PATTERNS:
        m = pat.search(s)
        if m:
            return m.group(1)
    return None


def fetch_video_metadata(video_id: str) -> dict[str, Any]:
    """Fetch title, channel name, thumbnail via YouTube oEmbed (no API key needed)."""
    url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
    fallback = {
        "video_id": video_id,
        "title": f"YouTube Video ({video_id})",
        "channel": "YouTube",
        "thumbnail": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
    }
    try:
        resp = httpx.get(url, timeout=8.0, headers={"User-Agent": "Mozilla/5.0"})
        if resp.status_code == 200:
            data = resp.json()
            return {
                "video_id": video_id,
                "title": data.get("title") or fallback["title"],
                "channel": data.get("author_name") or fallback["channel"],
                "thumbnail": data.get("thumbnail_url") or fallback["thumbnail"],
            }
    except Exception:
        pass
    return fallback


def _make_transcript_api() -> YouTubeTranscriptApi:
    proxy_url = (os.environ.get("TRANSCRIPT_PROXY_URL") or "").strip()
    if proxy_url:
        return YouTubeTranscriptApi(
            proxy_config=GenericProxyConfig(http_url=proxy_url, https_url=proxy_url)
        )
    return YouTubeTranscriptApi()


def _format_transcript_error(err: Exception) -> str:
    msg = str(err)
    lower = msg.lower()
    if "blocking requests from your ip" in lower or "ipblocked" in lower or "requestblocked" in lower:
        return (
            "YouTube đang chặn tải phụ đề tự động từ IP máy chủ đám mây (Vercel/AWS). "
            "Hãy bấm 'Mở video trên YouTube' → chọn 'Hiện bản chép lời (Show transcript)' → Copy và dán vào ô bên dưới (web sẽ tự tạo Furigana & dịch tiếng Việt)."
        )
    if "transcriptsdisabled" in lower or "subtitles are disabled" in lower:
        return "Video này đã tắt phụ đề trên YouTube. Bạn có thể dán file .SRT/.VTT hoặc bản chép thủ công bên dưới."
    if "notranscriptfound" in lower:
        return "Không tìm thấy phụ đề phù hợp trên YouTube. Bạn có thể dán phụ đề thủ công bên dưới."
    return f"Không thể tự động tải phụ đề từ YouTube ({msg[:180]})."


def list_caption_tracks(video_id: str) -> list[dict[str, Any]]:
    """Return available subtitle tracks for a YouTube video."""
    api = _make_transcript_api()
    tracks: list[dict[str, Any]] = []
    try:
        tl = api.list(video_id)
        for t in tl:
            tracks.append(
                {
                    "language_code": t.language_code,
                    "language": t.language,
                    "is_generated": bool(t.is_generated),
                    "is_translatable": bool(t.is_translatable),
                }
            )
    except Exception as e:
        raise RuntimeError(_format_transcript_error(e)) from e
    # Sort manual captions before auto-generated captions
    tracks.sort(key=lambda x: (x["is_generated"], x["language_code"]))
    return tracks


def clean_caption_text(text: str) -> str:
    t = html.unescape(text or "")
    t = t.replace("\n", " ").replace("\r", " ")
    t = re.sub(r"\s+", " ", t).strip()
    return t


def fetch_raw_transcript(video_id: str, lang_code: str | None = None) -> tuple[str, list[dict[str, Any]]]:
    """
    Fetch raw timed snippets from YouTube.
    Returns (selected_language_code, [{"text", "start", "duration"}, ...]).
    """
    api = _make_transcript_api()
    try:
        tl = api.list(video_id)
        all_tracks = list(tl)
    except Exception as e:
        raise RuntimeError(_format_transcript_error(e)) from e
    if not all_tracks:
        raise RuntimeError("Video này không có phụ đề trên YouTube.")

    chosen = None
    if lang_code:
        # Prefer exact manual match, then exact auto, then prefix match
        for t in all_tracks:
            if t.language_code == lang_code and not t.is_generated:
                chosen = t
                break
        if chosen is None:
            for t in all_tracks:
                if t.language_code == lang_code:
                    chosen = t
                    break
        if chosen is None:
            base = lang_code.split("-")[0]
            for t in all_tracks:
                if t.language_code.split("-")[0] == base:
                    chosen = t
                    break

    if chosen is None:
        # Prefer manual tracks first, then ja/en, then first available
        manual = [t for t in all_tracks if not t.is_generated]
        pool = manual if manual else all_tracks
        for pref in ("ja", "en", "ko", "zh"):
            for t in pool:
                if t.language_code.split("-")[0] == pref:
                    chosen = t
                    break
            if chosen:
                break
        if chosen is None:
            chosen = pool[0]

    fetched = chosen.fetch()
    snippets: list[dict[str, Any]] = []
    for item in fetched:
        text = clean_caption_text(getattr(item, "text", "") if not isinstance(item, dict) else item.get("text", ""))
        start = float(getattr(item, "start", 0.0) if not isinstance(item, dict) else item.get("start", 0.0))
        dur = float(getattr(item, "duration", 0.0) if not isinstance(item, dict) else item.get("duration", 0.0))
        if not text:
            continue
        snippets.append({"text": text, "start": round(start, 3), "duration": round(max(dur, 0.3), 3)})

    return chosen.language_code, snippets


def merge_snippets_to_sentences(
    snippets: list[dict[str, Any]],
    lang_code: str = "ja",
    merge: bool = True,
) -> list[dict[str, Any]]:
    """
    Merge choppy YouTube caption snippets into shadowable sentence-level items:
    [{"start": float, "end": float, "text": str}]
    """
    if not snippets:
        return []

    is_cjk = lang_code.split("-")[0] in ("ja", "zh", "ko")
    joiner = "" if lang_code.split("-")[0] in ("ja", "zh") else " "
    max_chars = 46 if is_cjk else 115
    max_duration = 8.5

    if not merge:
        out = []
        for idx, s in enumerate(snippets):
            start = s["start"]
            end = round(start + s["duration"], 3)
            if idx + 1 < len(snippets) and snippets[idx + 1]["start"] > start:
                end = min(end, round(snippets[idx + 1]["start"] + 0.15, 3))
            out.append({"start": start, "end": max(end, round(start + 0.5, 3)), "text": s["text"]})
        return out

    sentences: list[dict[str, Any]] = []
    buf_text: list[str] = []
    buf_start: float | None = None
    buf_end: float = 0.0

    def flush():
        nonlocal buf_text, buf_start, buf_end
        if not buf_text or buf_start is None:
            buf_text = []
            buf_start = None
            return
        text = joiner.join(buf_text).strip()
        text = re.sub(r"\s+", " ", text)
        if text:
            sentences.append(
                {
                    "start": round(buf_start, 3),
                    "end": round(max(buf_end, buf_start + 0.6), 3),
                    "text": text,
                }
            )
        buf_text = []
        buf_start = None
        buf_end = 0.0

    for idx, s in enumerate(snippets):
        txt = s["text"]
        # Skip pure sound-effect markers like [Music] or ♪ if empty of speech
        if NON_SPEECH_RE.match(txt) and len(txt) <= 18:
            continue

        start = s["start"]
        raw_end = start + s["duration"]
        # Clamp raw_end if next snippet starts earlier (YouTube auto captions often overlap)
        if idx + 1 < len(snippets):
            next_start = snippets[idx + 1]["start"]
            if next_start > start and raw_end > next_start + 0.25:
                raw_end = next_start

        if buf_start is None:
            buf_start = start
            buf_end = raw_end
            buf_text = [txt]
        else:
            gap = start - buf_end
            projected_text = joiner.join(buf_text + [txt])
            projected_dur = raw_end - buf_start

            # Start a new sentence if there's a clear pause or length/duration limit reached
            if gap >= 1.15 or len(projected_text) > max_chars or projected_dur > max_duration:
                flush()
                buf_start = start
                buf_end = raw_end
                buf_text = [txt]
            else:
                buf_text.append(txt)
                buf_end = max(buf_end, raw_end)

        # If this snippet ends a sentence cleanly, flush now
        joined_now = joiner.join(buf_text)
        if SENTENCE_END_RE.search(txt) and len(joined_now) >= (6 if is_cjk else 18):
            flush()

    flush()
    return sentences


def _parse_timestamp(ts: str) -> float:
    ts = ts.strip().replace(",", ".")
    parts = ts.split(":")
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
    if len(parts) == 2:
        return int(parts[0]) * 60 + float(parts[1])
    return float(parts[0])


def parse_srt_or_vtt(content: str) -> list[dict[str, Any]]:
    """
    Parse .srt, .vtt, or simple '[mm:ss] text' lines into timed items:
    [{"start": float, "end": float, "text": str, "translation"?: str}]
    """
    text = (content or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        return []

    # Strip WEBVTT header if present
    text = re.sub(r"^WEBVTT[^\n]*\n+", "", text, flags=re.IGNORECASE)

    # Try SRT / VTT block format first
    time_line_re = re.compile(
        r"(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)"
    )
    if time_line_re.search(text):
        blocks = re.split(r"\n\s*\n", text)
        items: list[dict[str, Any]] = []
        for blk in blocks:
            lines = [ln.strip() for ln in blk.split("\n") if ln.strip()]
            time_idx = -1
            m = None
            for i, ln in enumerate(lines):
                m = time_line_re.search(ln)
                if m:
                    time_idx = i
                    break
            if time_idx == -1 or m is None:
                continue
            start = round(_parse_timestamp(m.group(1)), 3)
            end = round(_parse_timestamp(m.group(2)), 3)
            body_lines = [re.sub(r"<[^>]+>", "", ln).strip() for ln in lines[time_idx + 1 :]]
            body_lines = [ln for ln in body_lines if ln]
            if not body_lines:
                continue
            item: dict[str, Any] = {
                "start": start,
                "end": max(end, round(start + 0.6, 3)),
                "text": body_lines[0] if len(body_lines) == 1 else " ".join(body_lines),
            }
            items.append(item)
        return items

    # Try YouTube raw copy-paste format with screen-reader labels glued to timestamp:
    #   0:000 secondsはい、皆さん...
    #   1:061 minute, 6 seconds。それを...
    #   1:02:051 hour, 2 minutes, 5 seconds...
    #   (also Vietnamese: 0:055 giây..., 1:061 phút, 6 giây...)
    # Plus simple single-line `[00:12] Text` and 2-line `0:06\nText` formats.
    yt_a11y_re = re.compile(
        r"^(\d{1,2}:\d{2}(?::\d{2})?)\s*"
        r"(?:\d+\s*(?:hours?|minutes?|seconds?|giờ|phút|giây)"
        r"(?:[,\s]+\d+\s*(?:hours?|minutes?|seconds?|giờ|phút|giây))*)\s*(.*)$",
        re.IGNORECASE,
    )
    simple_re = re.compile(r"^\[?(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,2})?)\]?\s+(.+)$")
    standalone_ts_re = re.compile(r"^\[?(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,2})?)\]?$")
    jp_space_re = re.compile(r"(?<=[\u3040-\u30ff\u4e00-\u9faf。、！？])\s+(?=[\u3040-\u30ff\u4e00-\u9faf。、！？])")

    def _clean_line_body(raw_body: str) -> tuple[str, str]:
        body = raw_body.strip()
        translation = ""
        if "|" in body:
            parts = body.split("|", 1)
            body = parts[0].strip()
            translation = parts[1].strip()
        body = jp_space_re.sub("", body)
        return body, translation

    parsed: list[dict[str, Any]] = []
    raw_lines = [ln.strip() for ln in text.split("\n") if ln.strip()]
    i = 0
    while i < len(raw_lines):
        ln = raw_lines[i]

        m_a11y = yt_a11y_re.match(ln)
        if m_a11y:
            start = round(_parse_timestamp(m_a11y.group(1)), 3)
            body_parts = [m_a11y.group(2).strip()] if m_a11y.group(2).strip() else []
            i += 1
            while (
                i < len(raw_lines)
                and not yt_a11y_re.match(raw_lines[i])
                and not standalone_ts_re.match(raw_lines[i])
                and not simple_re.match(raw_lines[i])
            ):
                body_parts.append(raw_lines[i])
                i += 1
            body, translation = _clean_line_body(" ".join(body_parts))
            if body:
                parsed.append({"start": start, "end": start + 5.0, "text": body, "translation": translation})
            continue

        m = simple_re.match(ln)
        if m:
            start = round(_parse_timestamp(m.group(1)), 3)
            body, translation = _clean_line_body(m.group(2))
            if body:
                parsed.append({"start": start, "end": start + 5.0, "text": body, "translation": translation})
            i += 1
            continue

        mts = standalone_ts_re.match(ln)
        if mts:
            start = round(_parse_timestamp(mts.group(1)), 3)
            body_parts = []
            i += 1
            while (
                i < len(raw_lines)
                and not yt_a11y_re.match(raw_lines[i])
                and not standalone_ts_re.match(raw_lines[i])
                and not simple_re.match(raw_lines[i])
            ):
                body_parts.append(raw_lines[i])
                i += 1
            body, translation = _clean_line_body(" ".join(body_parts))
            if body:
                parsed.append({"start": start, "end": start + 5.0, "text": body, "translation": translation})
            continue
        i += 1

    # Fix end times based on next line's start time
    for idx in range(len(parsed) - 1):
        if parsed[idx + 1]["start"] > parsed[idx]["start"]:
            parsed[idx]["end"] = round(parsed[idx + 1]["start"], 3)

    return parsed
