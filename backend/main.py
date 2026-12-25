import io
import socket
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import qrcode
import qrcode.image.svg

from backend.local_course import build_course_tree, stream_local_course_blob, stream_local_course_file
from backend.nlp_service import (
    analyze_japanese_sentence,
    detect_language,
    evaluate_pronunciation,
    lookup_pitch_accent,
    lookup_word_vi,
    tokenize_sentence,
    translate_texts_to_vi,
)
from backend.storage import (
    delete_lesson,
    get_lesson,
    lesson_summary,
    load_all_lessons,
    load_seed_lessons,
    upsert_lesson,
)
from backend.youtube_service import (
    extract_video_id,
    fetch_raw_transcript,
    fetch_video_metadata,
    list_caption_tracks,
    merge_snippets_to_sentences,
    parse_srt_or_vtt,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"

app = FastAPI(title="ShadowTube - YouTube Shadowing Studio", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class InspectRequest(BaseModel):
    url: str


class ImportYouTubeRequest(BaseModel):
    url: str
    lang_code: str | None = None
    auto_translate: bool = True
    merge_sentences: bool = True
    custom_title: str | None = None


class ImportManualRequest(BaseModel):
    url: str
    srt_content: str
    lang_code: str = "ja"
    auto_translate: bool = True
    custom_title: str | None = None


class SentenceEditItem(BaseModel):
    index: int | None = None
    start: float
    end: float
    text: str
    translation: str = ""
    flagged: bool = False


class UpdateLessonRequest(BaseModel):
    title: str | None = None
    channel: str | None = None
    language: str | None = None
    sentences: list[dict[str, Any]] | None = None
    retokenize: bool = False


class ToggleFlagRequest(BaseModel):
    sentence_index: int
    flagged: bool


class LookupRequest(BaseModel):
    word: str
    lang: str = "ja"


class StatelessRetokenizeRequest(BaseModel):
    language: str = "ja"
    sentences: list[dict[str, Any]]


class StatelessTranslateRequest(BaseModel):
    language: str = "auto"
    texts: list[str]


class PronunciationCheckRequest(BaseModel):
    expected_text: str
    expected_chunks: list[dict[str, Any]] | None = None
    spoken_text: str = ""
    alternatives: list[str] = []
    language: str = "ja"


class AnalyzeSentenceRequest(BaseModel):
    sentence: str


def _build_sentences_payload(
    raw_sentences: list[dict[str, Any]],
    lang_code: str,
    auto_translate: bool,
) -> list[dict[str, Any]]:
    texts = [s["text"] for s in raw_sentences]
    sample_text = " ".join(texts[:8])
    detected_lang = detect_language(sample_text, lang_code)

    translations: list[str] = [s.get("translation", "") for s in raw_sentences]
    if auto_translate:
        missing_indices = [i for i, tr in enumerate(translations) if not tr.strip()]
        if missing_indices:
            to_translate = [texts[i] for i in missing_indices]
            translated = translate_texts_to_vi(to_translate, source_lang=detected_lang)
            for idx_pos, orig_idx in enumerate(missing_indices):
                translations[orig_idx] = translated[idx_pos]

    built: list[dict[str, Any]] = []
    for i, item in enumerate(raw_sentences):
        txt = item["text"].strip()
        built.append(
            {
                "index": i + 1,
                "start": round(float(item["start"]), 3),
                "end": round(float(item["end"]), 3),
                "text": txt,
                "translation": translations[i],
                "chunks": tokenize_sentence(txt, detected_lang),
                "flagged": bool(item.get("flagged", False)),
            }
        )
    return built


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except Exception:
        pass
    return "127.0.0.1"


def _resolve_public_url(request: Request) -> tuple[str, int, str]:
    host_header = request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme or "http"
    hostname_only = host_header.split(":")[0].lower()
    if hostname_only and hostname_only not in ("127.0.0.1", "localhost", "0.0.0.0"):
        return hostname_only, request.url.port or (443 if proto == "https" else 80), f"{proto}://{host_header}"
    lan_ip = _get_lan_ip()
    port = request.url.port or 8765
    return lan_ip, port, f"http://{lan_ip}:{port}"


@app.get("/api/network-info")
def api_network_info(request: Request) -> dict[str, Any]:
    host, port, url = _resolve_public_url(request)
    return {"lan_ip": host, "port": port, "url": url}


@app.get("/api/network-qr.svg")
def api_network_qr(request: Request) -> Response:
    _, _, url = _resolve_public_url(request)
    qr = qrcode.QRCode(border=2, box_size=8)
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    return Response(content=buf.getvalue(), media_type="image/svg+xml")


@app.post("/api/lookup")
def api_lookup_word(req: LookupRequest) -> dict[str, Any]:
    if not (req.word or "").strip():
        raise HTTPException(status_code=400, detail="Từ cần tra không được để trống.")
    return lookup_word_vi(req.word, req.lang)


@app.get("/api/seed-lessons")
def api_seed_lessons() -> list[dict[str, Any]]:
    """Return full lessons from storage/seed so stateless cloud clients can hydrate localStorage."""
    all_items = load_all_lessons()
    return all_items if all_items else load_seed_lessons()


@app.post("/api/tools/retokenize")
def api_stateless_retokenize(req: StatelessRetokenizeRequest) -> dict[str, Any]:
    lang = req.language or "ja"
    out = []
    for idx, item in enumerate(req.sentences):
        txt = str(item.get("text", "")).strip()
        if not txt:
            continue
        out.append(
            {
                "index": idx + 1,
                "start": round(float(item.get("start", 0)), 3),
                "end": round(float(item.get("end", 0)), 3),
                "text": txt,
                "translation": str(item.get("translation", "")).strip(),
                "chunks": tokenize_sentence(txt, lang),
                "flagged": bool(item.get("flagged", False)),
            }
        )
    return {"sentences": out}


@app.post("/api/tools/translate")
def api_stateless_translate(req: StatelessTranslateRequest) -> dict[str, Any]:
    return {"translations": translate_texts_to_vi(req.texts, source_lang=req.language or "auto")}


@app.post("/api/tools/check-pronunciation")
def api_check_pronunciation(req: PronunciationCheckRequest) -> dict[str, Any]:
    return evaluate_pronunciation(
        expected_text=req.expected_text,
        expected_chunks=req.expected_chunks,
        spoken_text=req.spoken_text,
        alternatives=req.alternatives,
        language=req.language or "ja",
    )


@app.post("/api/tools/analyze-sentence")
def api_analyze_sentence(req: AnalyzeSentenceRequest) -> dict[str, Any]:
    if not (req.sentence or "").strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập câu tiếng Nhật cần phân tích.")
    return analyze_japanese_sentence(req.sentence)


@app.get("/api/tools/accent")
def api_lookup_accent(word: str) -> dict[str, Any]:
    if not (word or "").strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập từ tiếng Nhật cần tra trọng âm.")
    return lookup_pitch_accent(word)


@app.get("/api/local-course/tree")
def api_local_course_tree() -> dict[str, Any]:
    return build_course_tree()


@app.get("/api/local-course/stream")
def api_local_course_stream(path: str, request: Request, download: bool = False):
    return stream_local_course_file(path, request, download=download)


@app.get("/api/local-course/blob")
def api_local_course_blob(k: str):
    return stream_local_course_blob(k)


@app.get("/api/lessons")
def api_list_lessons() -> list[dict[str, Any]]:
    return [lesson_summary(item) for item in load_all_lessons()]


@app.get("/api/lessons/{lesson_id}")
def api_get_lesson(lesson_id: str) -> dict[str, Any]:
    lesson = get_lesson(lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")
    return lesson


@app.post("/api/youtube/inspect")
def api_inspect_youtube(req: InspectRequest) -> dict[str, Any]:
    video_id = extract_video_id(req.url)
    if not video_id:
        raise HTTPException(status_code=400, detail="Link hoặc ID YouTube không hợp lệ.")

    meta = fetch_video_metadata(video_id)
    tracks: list[dict[str, Any]] = []
    track_error: str | None = None
    try:
        tracks = list_caption_tracks(video_id)
    except Exception as e:
        track_error = str(e)

    return {
        **meta,
        "tracks": tracks,
        "track_error": track_error,
    }


@app.post("/api/lessons/import-youtube")
def api_import_youtube(req: ImportYouTubeRequest) -> dict[str, Any]:
    video_id = extract_video_id(req.url)
    if not video_id:
        raise HTTPException(status_code=400, detail="Link hoặc ID YouTube không hợp lệ.")

    meta = fetch_video_metadata(video_id)
    try:
        selected_lang, snippets = fetch_raw_transcript(video_id, req.lang_code)
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e)) from e

    merged = merge_snippets_to_sentences(snippets, lang_code=selected_lang, merge=req.merge_sentences)
    if not merged:
        raise HTTPException(status_code=422, detail="Phụ đề của video trống.")

    base_lang = detect_language(" ".join(s["text"] for s in merged[:8]), selected_lang)
    sentences = _build_sentences_payload(merged, base_lang, req.auto_translate)

    lesson = {
        "video_id": video_id,
        "title": (req.custom_title or "").strip() or meta["title"],
        "channel": meta["channel"],
        "thumbnail": meta["thumbnail"],
        "language": base_lang,
        "source_lang_code": selected_lang,
        "sentences": sentences,
    }
    saved = upsert_lesson(lesson)
    return saved


@app.post("/api/lessons/import-manual")
def api_import_manual(req: ImportManualRequest) -> dict[str, Any]:
    video_id = extract_video_id(req.url)
    if not video_id:
        raise HTTPException(status_code=400, detail="Link hoặc ID YouTube không hợp lệ.")

    meta = fetch_video_metadata(video_id)
    parsed = parse_srt_or_vtt(req.srt_content)
    if not parsed:
        raise HTTPException(
            status_code=400,
            detail="Không đọc được định dạng phụ đề. Hỗ trợ file .SRT, .VTT hoặc dạng '[00:12] Nội dung câu'.",
        )

    base_lang = detect_language(" ".join(s["text"] for s in parsed[:8]), req.lang_code)
    sentences = _build_sentences_payload(parsed, base_lang, req.auto_translate)

    lesson = {
        "video_id": video_id,
        "title": (req.custom_title or "").strip() or meta["title"],
        "channel": meta["channel"],
        "thumbnail": meta["thumbnail"],
        "language": base_lang,
        "source_lang_code": base_lang,
        "sentences": sentences,
    }
    saved = upsert_lesson(lesson)
    return saved


@app.put("/api/lessons/{lesson_id}")
def api_update_lesson(lesson_id: str, req: UpdateLessonRequest) -> dict[str, Any]:
    lesson = get_lesson(lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")

    if req.title is not None:
        lesson["title"] = req.title.strip() or lesson["title"]
    if req.channel is not None:
        lesson["channel"] = req.channel.strip() or lesson["channel"]
    if req.language is not None:
        lesson["language"] = req.language

    lang = lesson.get("language", "ja")
    if req.sentences is not None:
        updated_sentences = []
        for idx, item in enumerate(req.sentences):
            txt = str(item.get("text", "")).strip()
            chunks = item.get("chunks")
            if req.retokenize or not chunks:
                chunks = tokenize_sentence(txt, lang)
            updated_sentences.append(
                {
                    "index": idx + 1,
                    "start": round(float(item.get("start", 0)), 3),
                    "end": round(float(item.get("end", 0)), 3),
                    "text": txt,
                    "translation": str(item.get("translation", "")).strip(),
                    "chunks": chunks,
                    "flagged": bool(item.get("flagged", False)),
                }
            )
        lesson["sentences"] = updated_sentences

    return upsert_lesson(lesson)


@app.post("/api/lessons/{lesson_id}/flag")
def api_toggle_flag(lesson_id: str, req: ToggleFlagRequest) -> dict[str, Any]:
    lesson = get_lesson(lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")

    for s in lesson.get("sentences", []):
        if s.get("index") == req.sentence_index:
            s["flagged"] = req.flagged
            break
    return upsert_lesson(lesson)


@app.post("/api/lessons/{lesson_id}/translate")
def api_translate_lesson(lesson_id: str) -> dict[str, Any]:
    lesson = get_lesson(lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")

    sentences = lesson.get("sentences", [])
    texts = [s["text"] for s in sentences]
    lang = lesson.get("language", "auto")
    translated = translate_texts_to_vi(texts, source_lang=lang)
    for i, tr in enumerate(translated):
        if tr:
            sentences[i]["translation"] = tr
    lesson["sentences"] = sentences
    return upsert_lesson(lesson)


@app.delete("/api/lessons/{lesson_id}")
def api_delete_lesson(lesson_id: str) -> dict[str, bool]:
    ok = delete_lesson(lesson_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")
    return {"deleted": True}


# Serve static frontend
if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(str(FRONTEND_DIR / "index.html"))
