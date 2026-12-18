import json
import os
import shutil
import threading
import time
import uuid
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
_DEFAULT_DATA = "/tmp/shadowtube_data" if os.environ.get("VERCEL") else str(ROOT_DIR / "data")
DATA_DIR = Path(os.environ.get("DATA_DIR", _DEFAULT_DATA))
LESSONS_FILE = DATA_DIR / "lessons.json"
SEED_FILE = ROOT_DIR / "backend" / "seed_lessons.json"

_LOCK = threading.Lock()


def load_seed_lessons() -> list[dict[str, Any]]:
    if SEED_FILE.exists():
        try:
            data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []
    return []


def _ensure_storage() -> None:
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        if not LESSONS_FILE.exists():
            if SEED_FILE.exists():
                shutil.copyfile(SEED_FILE, LESSONS_FILE)
            else:
                LESSONS_FILE.write_text("[]", encoding="utf-8")
    except OSError:
        pass


def load_all_lessons() -> list[dict[str, Any]]:
    _ensure_storage()
    with _LOCK:
        try:
            raw = LESSONS_FILE.read_text(encoding="utf-8")
            data = json.loads(raw)
            return data if isinstance(data, list) else load_seed_lessons()
        except Exception:
            return load_seed_lessons()


def save_all_lessons(lessons: list[dict[str, Any]]) -> None:
    _ensure_storage()
    with _LOCK:
        try:
            tmp = LESSONS_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(lessons, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(LESSONS_FILE)
        except OSError:
            # Read-only serverless fallback: frontend persists full state in localStorage
            pass


def get_lesson(lesson_id: str) -> dict[str, Any] | None:
    for item in load_all_lessons():
        if item.get("id") == lesson_id:
            return item
    return None


def upsert_lesson(lesson: dict[str, Any]) -> dict[str, Any]:
    lessons = load_all_lessons()
    if not lesson.get("id"):
        lesson["id"] = f"lsn_{uuid.uuid4().hex[:10]}"
    now = int(time.time())
    lesson.setdefault("created_at", now)
    lesson["updated_at"] = now

    for idx, existing in enumerate(lessons):
        if existing.get("id") == lesson["id"]:
            lessons[idx] = lesson
            save_all_lessons(lessons)
            return lesson

    lessons.insert(0, lesson)
    save_all_lessons(lessons)
    return lesson


def delete_lesson(lesson_id: str) -> bool:
    lessons = load_all_lessons()
    filtered = [l for l in lessons if l.get("id") != lesson_id]
    if len(filtered) == len(lessons):
        return False
    save_all_lessons(filtered)
    return True


def lesson_summary(lesson: dict[str, Any]) -> dict[str, Any]:
    sentences = lesson.get("sentences", [])
    flagged_count = sum(1 for s in sentences if s.get("flagged"))
    duration = 0.0
    if sentences:
        duration = max(float(s.get("end", 0)) for s in sentences)
    return {
        "id": lesson.get("id"),
        "video_id": lesson.get("video_id"),
        "title": lesson.get("title"),
        "channel": lesson.get("channel"),
        "thumbnail": lesson.get("thumbnail"),
        "language": lesson.get("language", "ja"),
        "sentence_count": len(sentences),
        "flagged_count": flagged_count,
        "duration": round(duration, 1),
        "created_at": lesson.get("created_at", 0),
        "updated_at": lesson.get("updated_at", 0),
    }
