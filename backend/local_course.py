import base64
import mimetypes
import os
import re
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import quote

from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse

DEFAULT_COURSE_DIR = r"D:\JapaneseVideos\N5 - Dung Mori 2025 328"
ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".m4v", ".mov"}
ALLOWED_DOC_EXTS = {".pdf"}
ALLOWED_EXTS = ALLOWED_VIDEO_EXTS | ALLOWED_DOC_EXTS

KANJI_ONLY_RE = re.compile(r"^[\u4e00-\u9faf\u3005々\s、・,/\-]+$")
HAS_KANJI_RE = re.compile(r"[\u4e00-\u9faf]")


def is_kanji_video(stem: str) -> bool:
    s = re.sub(r"\s*-\s*dungmori.*$", "", stem, flags=re.IGNORECASE).strip()
    body = re.sub(r"^\d+(?:[\.\s]+\d+)?\s*", "", s).strip()
    if body and HAS_KANJI_RE.search(body) and KANJI_ONLY_RE.match(body):
        return True
    low = s.lower()
    if ("chữ hán" in low or "chu han" in low or "kanji" in low) and "từ vựng" not in low and "tu vung" not in low:
        return True
    return False


def get_course_root() -> Path | None:
    if os.environ.get("VERCEL"):
        return None
    raw = (os.environ.get("LOCAL_COURSES_DIR") or DEFAULT_COURSE_DIR).strip()
    if not raw:
        return None
    p = Path(raw)
    if p.exists() and p.is_dir():
        return p.resolve()
    return None


def _natural_key(text: str) -> list[Any]:
    parts = re.split(r"(\d+)", text.lower())
    return [int(x) if x.isdigit() else x for x in parts]


def _chapter_sort_key(name: str) -> tuple[int, list[Any]]:
    low = name.strip().lower()
    if low.startswith("mở đầu") or low.startswith("mo dau"):
        return (0, _natural_key(name))
    if low.startswith("chương") or low.startswith("chuong") or low.startswith("bài") or low.startswith("bai"):
        return (1, _natural_key(name))
    if "tài liệu" in low or "tai lieu" in low:
        return (3, _natural_key(name))
    return (2, _natural_key(name))


def _section_sort_key(name: str) -> tuple[int, list[Any]]:
    low = name.strip().lower()
    if "chữ hán" in low or "chu han" in low or low.startswith("漢"):
        return (0, _natural_key(name))
    if not low or low == "chung":
        return (1, _natural_key(name))
    if low.startswith("phần") or low.startswith("phan"):
        return (2, _natural_key(name))
    if "giới thiệu" in low or "gioi thieu" in low:
        return (3, _natural_key(name))
    if "luyện" in low or "luyen" in low or "nghe" in low or "đọc" in low:
        return (4, _natural_key(name))
    return (3, _natural_key(name))


def build_course_tree() -> dict[str, Any]:
    root = get_course_root()
    if root is None:
        return {
            "available": False,
            "root_name": "N5 - Dung Mori 2025 328",
            "total_files": 0,
            "total_videos": 0,
            "total_pdfs": 0,
            "chapters": [],
        }

    chapter_map: dict[str, dict[str, list[dict[str, Any]]]] = {}
    total_videos = 0
    total_pdfs = 0

    for dirpath, _dirnames, filenames in os.walk(root):
        for fname in filenames:
            ext = Path(fname).suffix.lower()
            if ext not in ALLOWED_EXTS:
                continue
            full_path = Path(dirpath) / fname
            try:
                rel = full_path.relative_to(root)
                size_bytes = full_path.stat().st_size
            except OSError:
                continue

            parts = rel.parts
            if len(parts) == 1:
                chapter_name = "Tài liệu chung"
                section_name = "Chung"
            elif len(parts) == 2:
                chapter_name = parts[0]
                section_name = "Chung"
            else:
                chapter_name = parts[0]
                section_name = " / ".join(parts[1:-1])

            file_type = "video" if ext in ALLOWED_VIDEO_EXTS else "pdf"
            stem_name = Path(fname).stem
            kanji_flag = file_type == "video" and is_kanji_video(stem_name)
            if kanji_flag:
                section_name = "漢 Chữ Hán"

            if file_type == "video":
                total_videos += 1
            else:
                total_pdfs += 1

            rel_posix = rel.as_posix()
            item = {
                "path": rel_posix,
                "name": stem_name,
                "filename": fname,
                "ext": ext,
                "type": file_type,
                "is_kanji": kanji_flag,
                "size_mb": round(size_bytes / (1024 * 1024), 1),
                "chapter": chapter_name,
                "section": section_name,
            }
            chapter_map.setdefault(chapter_name, {}).setdefault(section_name, []).append(item)

    chapters: list[dict[str, Any]] = []
    for ch_name in sorted(chapter_map.keys(), key=_chapter_sort_key):
        sec_map = chapter_map[ch_name]
        sections: list[dict[str, Any]] = []
        ch_count = 0
        for sec_name in sorted(sec_map.keys(), key=_section_sort_key):
            items = sorted(sec_map[sec_name], key=lambda x: _natural_key(x["name"]))
            ch_count += len(items)
            sections.append({"name": sec_name, "items": items})
        chapters.append({"name": ch_name, "count": ch_count, "sections": sections})

    return {
        "available": True,
        "root_name": root.name,
        "total_files": total_videos + total_pdfs,
        "total_videos": total_videos,
        "total_pdfs": total_pdfs,
        "chapters": chapters,
    }


def _resolve_safe_file(rel_path: str) -> Path:
    root = get_course_root()
    if root is None:
        raise HTTPException(status_code=404, detail="Thư mục video cục bộ không khả dụng trên môi trường này.")

    cleaned = (rel_path or "").strip().lstrip("/\\")
    if not cleaned:
        raise HTTPException(status_code=400, detail="Thiếu đường dẫn tệp.")

    candidate = (root / cleaned).resolve()
    try:
        candidate.relative_to(root)
    except ValueError as e:
        raise HTTPException(status_code=403, detail="Đường dẫn không hợp lệ.") from e

    if not candidate.exists() or not candidate.is_file():
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp video/tài liệu.")

    if candidate.suffix.lower() not in ALLOWED_EXTS:
        raise HTTPException(status_code=403, detail="Định dạng tệp không được hỗ trợ.")

    return candidate


def stream_local_course_file(rel_path: str, request: Request, download: bool = False) -> StreamingResponse:
    file_path = _resolve_safe_file(rel_path)
    file_size = file_path.stat().st_size
    ext = file_path.suffix.lower()
    content_type = "video/mp4" if ext == ".mp4" else (
        "application/pdf" if ext == ".pdf" else (mimetypes.guess_type(str(file_path))[0] or "application/octet-stream")
    )

    range_header = request.headers.get("range")
    start = 0
    end = file_size - 1
    status_code = 200

    if range_header:
        m = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
        if m:
            if m.group(1):
                start = int(m.group(1))
            if m.group(2):
                end = int(m.group(2))
            elif not m.group(1) and m.group(2):
                # Suffix range bytes=-N
                suffix_len = int(m.group(2))
                start = max(0, file_size - suffix_len)
                end = file_size - 1
            if start >= file_size or start > end:
                raise HTTPException(status_code=416, detail="Requested Range Not Satisfiable")
            end = min(end, file_size - 1)
            status_code = 206

    chunk_size = 512 * 1024  # 512 KB chunks for fast scrubbing and low RAM
    content_length = end - start + 1

    def file_iterator() -> Iterator[bytes]:
        with open(file_path, "rb") as f:
            f.seek(start)
            remaining = content_length
            while remaining > 0:
                chunk = f.read(min(chunk_size, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    disp = (
        f"attachment; filename*=UTF-8''{quote(file_path.name)}"
        if download
        else "inline"
    )
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(content_length),
        "Content-Disposition": disp,
        "Cache-Control": "private, max-age=3600",
    }
    if status_code == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

    return StreamingResponse(file_iterator(), status_code=status_code, media_type=content_type, headers=headers)


def stream_local_course_blob(encoded_key: str) -> StreamingResponse:
    """Serve raw file bytes via opaque base64url key + octet-stream so IDM/browsers never hijack PDF inline viewing."""
    raw_k = (encoded_key or "").strip()
    if not raw_k:
        raise HTTPException(status_code=400, detail="Thiếu khóa tệp.")
    try:
        padded = raw_k + "=" * (-len(raw_k) % 4)
        rel_path = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
    except Exception as e:
        raise HTTPException(status_code=400, detail="Khóa tệp không hợp lệ.") from e

    file_path = _resolve_safe_file(rel_path)
    file_size = file_path.stat().st_size
    chunk_size = 512 * 1024

    def file_iterator() -> Iterator[bytes]:
        with open(file_path, "rb") as f:
            while True:
                chunk = f.read(chunk_size)
                if not chunk:
                    break
                yield chunk

    headers = {
        "Content-Length": str(file_size),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
    }
    return StreamingResponse(file_iterator(), status_code=200, media_type="application/octet-stream", headers=headers)
