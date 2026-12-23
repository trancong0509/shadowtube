/**
 * Local Course Video & PDF Studio (Khóa học N5 - Dung Mori / Any Local Folder).
 * Supports TWO zero-upload modes:
 *  1) Local FastAPI Server stream (/api/local-course/tree + HTTP 206 Range /stream)
 *     -> Works automatically on PC (localhost:8765) AND iPad over home Wi-Fi!
 *  2) Browser File System Access API (showDirectoryPicker + IndexedDB handle + webkitdirectory fallback)
 *     -> Works directly even when opened on Vercel (https://shadowtube-plum.vercel.app) on PC Chrome/Edge!
 */

import { InlinePdfViewer } from "./pdfViewer.js?v=17";

const LS_WATCHED = "shadowtube_course_watched_v1";
const LS_POSITIONS = "shadowtube_course_pos_v1";
const LS_NOTES = "shadowtube_course_notes_v1";
const LS_LAST_ITEM = "shadowtube_course_last_v1";
const LS_SPEED = "shadowtube_course_speed_v1";

const IDB_NAME = "shadowtube_course_handles_v1";
const IDB_STORE = "handles";
const IDB_KEY = "rootDir";

const VIDEO_EXTS = new Set([".mp4", ".webm", ".m4v", ".mov"]);
const DOC_EXTS = new Set([".pdf"]);
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

const KANJI_ONLY_RE = /^[\u4e00-\u9faf\u3005々\s、・,/\-]+$/;
const HAS_KANJI_RE = /[\u4e00-\u9faf]/;

function isKanjiVideo(stem) {
  const s = String(stem || "").replace(/\s*-\s*dungmori.*$/i, "").trim();
  const body = s.replace(/^\d+(?:[.\s]+\d+)?\s*/, "").trim();
  if (body && HAS_KANJI_RE.test(body) && KANJI_ONLY_RE.test(body)) {
    return true;
  }
  const low = stripAccents(s);
  if ((low.includes("chu han") || low.includes("kanji")) && !low.includes("tu vung")) {
    return true;
  }
  return false;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function encodePathBase64Url(str) {
  const bytes = new TextEncoder().encode(String(str || ""));
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function naturalCompare(a, b) {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

function chapterRank(name) {
  const low = stripAccents(name).trim();
  if (low.startsWith("mo dau")) return 0;
  if (low.startsWith("chuong") || low.startsWith("bai")) return 1;
  if (low.includes("tai lieu")) return 3;
  return 2;
}

function sectionRank(name) {
  const low = stripAccents(name).trim();
  if (low.includes("chu han") || String(name || "").trim().startsWith("漢")) return 0;
  if (!low || low === "chung") return 1;
  if (low.startsWith("phan")) return 2;
  if (low.includes("gioi thieu")) return 3;
  if (low.includes("luyen") || low.includes("nghe") || low.includes("doc")) return 4;
  return 3;
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

// IndexedDB helpers for persisting FileSystemDirectoryHandle across reloads
function openHandleDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("No IndexedDB"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSavedDirHandle(handle) {
  try {
    const db = await openHandleDb();
    await new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

async function getSavedDirHandle() {
  try {
    const db = await openHandleDb();
    return await new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  } catch {
    return null;
  }
}

function buildTreeFromRecords(rootName, records) {
  const chapterMap = new Map();
  let totalVideos = 0;
  let totalPdfs = 0;

  for (const rec of records) {
    const parts = rec.path.split("/").filter(Boolean);
    let chapterName = "Tài liệu chung";
    let sectionName = "Chung";
    if (parts.length === 2) {
      chapterName = parts[0];
    } else if (parts.length >= 3) {
      chapterName = parts[0];
      sectionName = parts.slice(1, -1).join(" / ");
    }

    if (rec.type === "video") totalVideos++;
    else totalPdfs++;

    const kanjiFlag = rec.type === "video" && isKanjiVideo(rec.name);
    if (kanjiFlag) sectionName = "漢 Chữ Hán";

    const item = { ...rec, is_kanji: kanjiFlag, chapter: chapterName, section: sectionName };
    if (!chapterMap.has(chapterName)) chapterMap.set(chapterName, new Map());
    const secMap = chapterMap.get(chapterName);
    if (!secMap.has(sectionName)) secMap.set(sectionName, []);
    secMap.get(sectionName).push(item);
  }

  const chapterNames = Array.from(chapterMap.keys()).sort((a, b) => {
    const ra = chapterRank(a);
    const rb = chapterRank(b);
    return ra !== rb ? ra - rb : naturalCompare(a, b);
  });

  const chapters = chapterNames.map((chName) => {
    const secMap = chapterMap.get(chName);
    const secNames = Array.from(secMap.keys()).sort((a, b) => {
      const ra = sectionRank(a);
      const rb = sectionRank(b);
      return ra !== rb ? ra - rb : naturalCompare(a, b);
    });
    let count = 0;
    const sections = secNames.map((secName) => {
      const items = secMap.get(secName).sort((a, b) => naturalCompare(a.name, b.name));
      count += items.length;
      return { name: secName, items };
    });
    return { name: chName, count, sections };
  });

  return {
    available: true,
    root_name: rootName,
    total_files: totalVideos + totalPdfs,
    total_videos: totalVideos,
    total_pdfs: totalPdfs,
    chapters,
  };
}

export class LocalCourseStudio {
  constructor(rootEl, showToast) {
    this.root = rootEl;
    this.showToast = showToast;

    this.source = "none"; // 'none' | 'server' | 'local-picker'
    this.tree = null;
    this.flatItems = [];
    this.localFileMap = new Map(); // relPath -> File | FileSystemFileHandle
    this.savedHandle = null;
    this.activeBlobUrl = null;
    this.pdfViewer = null;
    this.pdfAbort = null;

    this.watched = new Set(loadJson(LS_WATCHED, []));
    this.positions = loadJson(LS_POSITIONS, {});
    this.notes = loadJson(LS_NOTES, {});
    this.speed = Number(localStorage.getItem(LS_SPEED) || 1);
    this.autoNext = true;

    this.activePath = localStorage.getItem(LS_LAST_ITEM) || "";
    this.expandedChapters = new Set();
    this.expandedSections = new Set();
    this.searchQuery = "";
    this.typeFilter = "all"; // 'all' | 'video' | 'pdf' | 'unwatched'

    this.loading = false;
    this.initialized = false;
    this.lastPosSave = 0;
  }

  async init() {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    this.loading = true;
    this.render();

    // 1) Try local FastAPI server course stream first (works on PC localhost & iPad Wi-Fi!)
    try {
      const resp = await fetch("/api/local-course/tree");
      if (resp.ok) {
        const data = await resp.json();
        if (data?.available && Array.isArray(data.chapters) && data.chapters.length) {
          this.source = "server";
          this.applyTree(data);
          this.loading = false;
          this.render();
          this.loadActiveMedia();
          return;
        }
      }
    } catch {
      // Ignore network/server unavailability
    }

    // 2) On Vercel / cloud: check if user previously picked a local folder handle in IndexedDB
    this.savedHandle = await getSavedDirHandle();
    this.loading = false;
    this.render();
  }

  pauseMedia() {
    const vid = this.root.querySelector("#course-video-el");
    if (vid && !vid.paused) vid.pause();
  }

  applyTree(treeData) {
    this.tree = treeData;
    this.flatItems = [];
    for (const ch of treeData.chapters || []) {
      for (const sec of ch.sections || []) {
        for (const it of sec.items || []) {
          this.flatItems.push(it);
        }
      }
    }
    const existing = this.flatItems.find((i) => i.path === this.activePath);
    if (!existing && this.flatItems.length) {
      const firstVid = this.flatItems.find((i) => i.type === "video") || this.flatItems[0];
      this.activePath = firstVid.path;
    }
    const activeItem = this.getActiveItem();
    if (activeItem) {
      this.expandedChapters.add(activeItem.chapter);
      this.expandedSections.add(`${activeItem.chapter}::${activeItem.section}`);
    } else if (treeData.chapters?.length) {
      this.expandedChapters.add(treeData.chapters[0].name);
      const firstSec = treeData.chapters[0].sections?.[0];
      if (firstSec) this.expandedSections.add(`${treeData.chapters[0].name}::${firstSec.name}`);
    }
  }

  getActiveItem() {
    return this.flatItems.find((i) => i.path === this.activePath) || this.flatItems[0] || null;
  }

  async openViaDirectoryPicker(existingHandle = null) {
    if (!existingHandle && typeof window.showDirectoryPicker !== "function") {
      this.root.querySelector("#course-folder-input")?.click();
      return;
    }

    try {
      let dirHandle = existingHandle;
      if (dirHandle) {
        const perm = await dirHandle.requestPermission({ mode: "read" });
        if (perm !== "granted") {
          this.showToast("Bạn chưa cấp quyền đọc thư mục.", 2000);
          return;
        }
      } else {
        dirHandle = await window.showDirectoryPicker({ mode: "read" });
        await saveSavedDirHandle(dirHandle);
        this.savedHandle = dirHandle;
      }

      this.loading = true;
      this.render();
      this.localFileMap.clear();
      const records = [];

      const walk = async (handle, prefix) => {
        for await (const [name, entry] of handle.entries()) {
          const rel = prefix ? `${prefix}/${name}` : name;
          if (entry.kind === "directory") {
            await walk(entry, rel);
          } else if (entry.kind === "file") {
            const dot = name.lastIndexOf(".");
            const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
            if (!VIDEO_EXTS.has(ext) && !DOC_EXTS.has(ext)) continue;
            const file = await entry.getFile();
            this.localFileMap.set(rel, entry);
            records.push({
              path: rel,
              name: dot >= 0 ? name.slice(0, dot) : name,
              filename: name,
              ext,
              type: VIDEO_EXTS.has(ext) ? "video" : "pdf",
              size_mb: Math.round((file.size / (1024 * 1024)) * 10) / 10,
            });
          }
        }
      };

      await walk(dirHandle, "");
      if (!records.length) {
        this.loading = false;
        this.render();
        this.showToast("Không tìm thấy file .mp4 hoặc .pdf nào trong thư mục vừa chọn.", 2800);
        return;
      }

      this.source = "local-picker";
      this.applyTree(buildTreeFromRecords(dirHandle.name, records));
      this.loading = false;
      this.render();
      this.loadActiveMedia();
      this.showToast(`Đã kết nối trực tiếp ${records.length} tệp từ thư mục "${dirHandle.name}"!`, 2400);
    } catch (err) {
      this.loading = false;
      this.render();
      if (err?.name !== "AbortError") {
        this.showToast(`Không mở được thư mục: ${err.message}`, 2600);
      }
    }
  }

  openViaWebkitInput(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    this.localFileMap.clear();
    const records = [];
    let rootName = "Khóa học cục bộ";

    for (const f of files) {
      const rawRel = f.webkitRelativePath || f.name;
      const parts = rawRel.split("/");
      if (parts.length > 1) rootName = parts[0];
      const rel = parts.length > 1 ? parts.slice(1).join("/") : rawRel;
      const dot = f.name.lastIndexOf(".");
      const ext = dot >= 0 ? f.name.slice(dot).toLowerCase() : "";
      if (!VIDEO_EXTS.has(ext) && !DOC_EXTS.has(ext)) continue;
      this.localFileMap.set(rel, f);
      records.push({
        path: rel,
        name: dot >= 0 ? f.name.slice(0, dot) : f.name,
        filename: f.name,
        ext,
        type: VIDEO_EXTS.has(ext) ? "video" : "pdf",
        size_mb: Math.round((f.size / (1024 * 1024)) * 10) / 10,
      });
    }

    if (!records.length) {
      this.showToast("Không tìm thấy file .mp4 hoặc .pdf nào trong thư mục.", 2600);
      return;
    }

    this.source = "local-picker";
    this.applyTree(buildTreeFromRecords(rootName, records));
    this.render();
    this.loadActiveMedia();
    this.showToast(`Đã nạp trực tiếp ${records.length} tệp từ "${rootName}"!`, 2400);
  }

  destroyPdfViewer() {
    if (this.pdfAbort) {
      try {
        this.pdfAbort.abort();
      } catch {
        // Ignore
      }
      this.pdfAbort = null;
    }
    if (this.pdfViewer) {
      this.pdfViewer.destroy();
      this.pdfViewer = null;
    }
  }

  async resolveMediaUrl(item) {
    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
    if (this.source === "server") {
      return `/api/local-course/stream?path=${encodeURIComponent(item.path)}`;
    }
    const stored = this.localFileMap.get(item.path);
    if (!stored) return "";
    const file = typeof stored.getFile === "function" ? await stored.getFile() : stored;
    const blob = item.type === "pdf" ? new Blob([file], { type: "application/pdf" }) : file;
    this.activeBlobUrl = URL.createObjectURL(blob);
    return this.activeBlobUrl;
  }

  async resolvePdfBytes(item, signal) {
    if (this.source === "server") {
      const key = encodePathBase64Url(item.path);
      const res = await fetch(`/api/local-course/blob?k=${encodeURIComponent(key)}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }
    const stored = this.localFileMap.get(item.path);
    if (!stored) throw new Error("Không tìm thấy tệp PDF trong thư mục đã chọn.");
    const file = typeof stored.getFile === "function" ? await stored.getFile() : stored;
    return new Uint8Array(await file.arrayBuffer());
  }

  async triggerPdfDownload(item) {
    if (!item) return;
    if (this.source === "server") {
      const a = document.createElement("a");
      a.href = `/api/local-course/stream?path=${encodeURIComponent(item.path)}&download=1`;
      a.download = item.filename || `${item.name}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    const stored = this.localFileMap.get(item.path);
    if (!stored) return;
    const file = typeof stored.getFile === "function" ? await stored.getFile() : stored;
    const url = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = item.filename || `${item.name}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async loadActiveMedia(autoPlay = false) {
    const item = this.getActiveItem();
    if (!item) return;

    this.destroyPdfViewer();

    try {
      localStorage.setItem(LS_LAST_ITEM, item.path);
    } catch {
      // Ignore storage error
    }

    if (item.type === "video") {
      const url = await this.resolveMediaUrl(item);
      if (!url) return;
      const videoEl = this.root.querySelector("#course-video-el");
      if (!videoEl) return;
      videoEl.src = url;
      videoEl.playbackRate = this.speed;
      const savedTime = Number(this.positions[item.path] || 0);
      videoEl.onloadedmetadata = () => {
        videoEl.playbackRate = this.speed;
        if (savedTime > 3 && videoEl.duration && savedTime < videoEl.duration - 5) {
          videoEl.currentTime = savedTime;
        }
        if (autoPlay) videoEl.play().catch(() => {});
      };
    } else {
      const stageEl = this.root.querySelector("#course-pdf-stage");
      if (!stageEl) return;
      const viewer = new InlinePdfViewer(stageEl);
      this.pdfViewer = viewer;
      viewer.renderShell(item.name, "⏳ Đang tải nội dung PDF...");

      const controller = new AbortController();
      this.pdfAbort = controller;
      try {
        const bytes = await this.resolvePdfBytes(item, controller.signal);
        if (this.pdfViewer !== viewer) return;
        await viewer.load(bytes, item.name);
      } catch (err) {
        if (err?.name === "AbortError" || this.pdfViewer !== viewer) return;
        console.error("Failed to load PDF bytes:", err);
        viewer.showError(`Không thể đọc file PDF (${err?.message || "lỗi kết nối"}).`);
      }
    }
  }

  selectItem(path, autoPlay = true) {
    const item = this.flatItems.find((i) => i.path === path);
    if (!item) return;
    this.activePath = item.path;
    this.expandedChapters.add(item.chapter);
    this.expandedSections.add(`${item.chapter}::${item.section}`);
    this.render();
    this.loadActiveMedia(autoPlay);
  }

  toggleWatched(path) {
    if (this.watched.has(path)) {
      this.watched.delete(path);
    } else {
      this.watched.add(path);
    }
    saveJson(LS_WATCHED, Array.from(this.watched));
    this.render();
    this.loadActiveMedia(false);
  }

  renderEmptyPicker() {
    const hasSaved = Boolean(this.savedHandle);
    return `
      <div class="course-empty-card">
        <div class="course-empty-icon">🎬</div>
        <h2>Xem khóa học N5 trực tiếp từ ổ cứng máy tính (Không cần upload)</h2>
        <p class="course-empty-desc">
          Thư mục <code>D:\JapaneseVideos\N5 - Dung Mori 2025 328</code> nặng gần <strong>20 GB</strong> nên không tải lên máy chủ Vercel.
          Bạn có thể mở xem ngay bằng 1 trong 2 cách hoàn toàn miễn phí dưới đây:
        </p>

        <div class="course-connect-actions">
          ${
            hasSaved
              ? `<button id="btn-course-reconnect" class="btn-primary">🔓 Mở lại thư mục "${escapeHtml(
                  this.savedHandle.name
                )}"</button>`
              : ""
          }
          <button id="btn-course-pick-dir" class="${hasSaved ? "btn-secondary" : "btn-primary"}">
            📂 Chọn thư mục video trên máy tính
          </button>
          <input id="course-folder-input" type="file" webkitdirectory directory multiple hidden />
        </div>

        <div class="course-modes-info">
          <div class="course-info-box">
            <strong>💻 Trên máy tính (Chrome / Edge — kể cả trên link Vercel)</strong>
            <p>Bấm nút <strong>Chọn thư mục video trên máy tính</strong> phía trên rồi chọn <code>D:\JapaneseVideos\N5 - Dung Mori 2025 328</code>. Trình duyệt sẽ phát thẳng toàn bộ 372 video &amp; PDF từ ổ cứng — tốc độ tức thì, tốn 0 MB mạng.</p>
          </div>
          <div class="course-info-box">
            <strong>📱 Xem toàn bộ 20 GB video trên iPad (qua Wi-Fi nhà)</strong>
            <p>Nhấn đúp shortcut <strong>ShadowTube</strong> ngoài Desktop trên máy tính, sau đó mở link Wi-Fi nội bộ (bấm nút <strong>iPad</strong> ở góc trên phải để quét mã QR) → tab <strong>Khóa học N5</strong> sẽ tự động stream toàn bộ 14 chương thẳng từ ổ <code>D:\</code> sang iPad mà không tốn dung lượng iPad!</p>
          </div>
        </div>
      </div>
    `;
  }

  buildChaptersHtml() {
    const active = this.getActiveItem();
    const qNorm = stripAccents(this.searchQuery.trim());
    return this.tree.chapters
      .map((ch) => {
        const chItems = [];
        const filteredSections = [];

        for (const sec of ch.sections) {
          const matched = sec.items.filter((it) => {
            if (this.typeFilter === "video" && it.type !== "video") return false;
            if (this.typeFilter === "pdf" && it.type !== "pdf") return false;
            if (this.typeFilter === "kanji" && !it.is_kanji) return false;
            if (this.typeFilter === "unwatched" && this.watched.has(it.path)) return false;
            if (qNorm) {
              const hay = stripAccents(`${ch.name} ${sec.name} ${it.name}`);
              if (!hay.includes(qNorm)) return false;
            }
            return true;
          });
          if (matched.length) {
            filteredSections.push({ name: sec.name, items: matched });
            chItems.push(...matched);
          }
        }

        if (!chItems.length) return "";
        const chDone = chItems.filter((it) => this.watched.has(it.path)).length;
        const isOpen = Boolean(qNorm) || this.expandedChapters.has(ch.name);

        const sectionsHtml = isOpen
          ? filteredSections
              .map((sec) => {
                const secKey = `${ch.name}::${sec.name}`;
                const hasNamedSection = Boolean(sec.name && sec.name !== "Chung");
                const secOpen =
                  !hasNamedSection || Boolean(qNorm) || this.expandedSections.has(secKey);
                const secDone = sec.items.filter((it) => this.watched.has(it.path)).length;
                const itemsHtml = secOpen
                  ? sec.items
                      .map((it) => {
                        const isAct = active && it.path === active.path;
                        const done = this.watched.has(it.path);
                        const pos = Number(this.positions[it.path] || 0);
                        return `
                          <button class="course-item-row ${isAct ? "active" : ""} ${done ? "done" : ""}" data-course-path="${escapeHtml(
                          it.path
                        )}">
                            <span class="ci-icon">${done ? "✅" : it.is_kanji ? "漢" : it.type === "video" ? "🎬" : "📄"}</span>
                            <span class="ci-main">
                              <span class="ci-title">${escapeHtml(it.name)}</span>
                              <span class="ci-meta">${it.size_mb} MB${pos > 5 && !done ? ` · Đang xem ${formatClock(pos)}` : ""}</span>
                            </span>
                          </button>
                        `;
                      })
                      .join("")
                  : "";

                if (!hasNamedSection) return itemsHtml;
                return `
                  <div class="course-section-group">
                    <button class="course-section-label ${secOpen ? "open" : ""}" data-toggle-sec="${escapeHtml(secKey)}">
                      <span class="csl-arrow">${secOpen ? "▾" : "▸"}</span>
                      <span class="csl-name">${escapeHtml(sec.name)}</span>
                      <span class="csl-count">${secDone}/${sec.items.length}</span>
                    </button>
                    ${secOpen ? `<div class="course-section-items">${itemsHtml}</div>` : ""}
                  </div>
                `;
              })
              .join("")
          : "";

        return `
          <div class="course-chapter-block">
            <button class="course-chapter-head ${isOpen ? "open" : ""}" data-toggle-ch="${escapeHtml(ch.name)}">
              <span class="cch-arrow">${isOpen ? "▾" : "▸"}</span>
              <span class="cch-name">${escapeHtml(ch.name)}</span>
              <span class="cch-count">${chDone}/${chItems.length}</span>
            </button>
            ${isOpen ? `<div class="course-chapter-body">${sectionsHtml}</div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  refreshPlaylistDom() {
    const scrollEl = this.root.querySelector(".course-playlist-scroll");
    if (!scrollEl) return;
    scrollEl.innerHTML =
      this.buildChaptersHtml() || `<div class="transcript-empty">Không tìm thấy bài giảng nào khớp từ khóa.</div>`;
    this.bindPlaylistEvents();
  }

  bindPlaylistEvents() {
    this.root.querySelectorAll("[data-toggle-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ch = btn.dataset.toggleCh;
        if (this.expandedChapters.has(ch)) this.expandedChapters.delete(ch);
        else this.expandedChapters.add(ch);
        this.refreshPlaylistDom();
      });
    });
    this.root.querySelectorAll("[data-toggle-sec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.toggleSec;
        if (this.expandedSections.has(key)) this.expandedSections.delete(key);
        else this.expandedSections.add(key);
        this.refreshPlaylistDom();
      });
    });
    this.root.querySelectorAll("[data-course-path]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.selectItem(btn.dataset.coursePath, true);
      });
    });
  }

  render() {
    if (this.loading) {
      this.root.innerHTML = `<div class="course-empty-card"><p>⏳ Đang quét danh sách chương và bài giảng...</p></div>`;
      return;
    }

    if (!this.tree || !this.flatItems.length) {
      this.root.innerHTML = this.renderEmptyPicker();
      this.bindEmptyEvents();
      return;
    }

    const active = this.getActiveItem();
    const activeIdx = this.flatItems.findIndex((i) => i.path === active?.path);
    const total = this.flatItems.length;
    const watchedCount = this.flatItems.filter((i) => this.watched.has(i.path)).length;
    const pct = total ? Math.round((watchedCount / total) * 100) : 0;
    const isWatched = active ? this.watched.has(active.path) : false;
    const savedNote = active ? this.notes[active.path] || "" : "";

    const chaptersHtml = this.buildChaptersHtml();

    const speedBtnsHtml = SPEEDS.map(
      (spd) =>
        `<button class="mini-pill-btn course-spd-btn ${this.speed === spd ? "active" : ""}" data-c-speed="${spd}">${spd}x</button>`
    ).join("");

    const playerStageHtml =
      active?.type === "video"
        ? `
        <div class="course-video-stage">
          <video id="course-video-el" class="course-video-el" controls playsinline preload="metadata"></video>
        </div>
        <div class="course-player-toolbar">
          <div class="course-tb-group">
            <button id="btn-c-back5" class="mini-pill-btn">↺ -5s</button>
            <button id="btn-c-fwd10" class="mini-pill-btn">↻ +10s</button>
            <button id="btn-c-prev" class="mini-pill-btn" ${activeIdx <= 0 ? "disabled" : ""}>⏮ Bài trước</button>
            <button id="btn-c-next" class="mini-pill-btn" ${activeIdx >= total - 1 ? "disabled" : ""}>⏭ Bài sau</button>
          </div>
          <div class="course-tb-group">
            ${speedBtnsHtml}
          </div>
        </div>
      `
        : `
        <div id="course-pdf-stage" class="course-pdf-stage"></div>
        <div class="course-player-toolbar">
          <div class="course-tb-group">
            <button id="btn-c-prev" class="mini-pill-btn" ${activeIdx <= 0 ? "disabled" : ""}>⏮ Bài trước</button>
            <button id="btn-c-next" class="mini-pill-btn" ${activeIdx >= total - 1 ? "disabled" : ""}>⏭ Bài sau</button>
          </div>
          <div class="course-tb-group">
            <button id="btn-course-pdf-fs" type="button" class="mini-pill-btn">⛶ Đọc toàn màn hình</button>
            <button id="btn-course-download-pdf" type="button" class="mini-pill-btn">⬇ Tải PDF</button>
          </div>
        </div>
      `;

    this.root.innerHTML = `
      <div class="course-top-banner">
        <div>
          <h1 class="kanji-main-title">🎓 ${escapeHtml(this.tree.root_name)}</h1>
          <p class="kanji-main-sub">
            ${this.source === "server" ? "⚡ Stream trực tiếp từ ổ cứng PC (LAN/Local)" : "📂 Đọc trực tiếp từ máy tính (0 MB upload)"} ·
            <strong>${this.tree.total_videos}</strong> video · <strong>${this.tree.total_pdfs}</strong> PDF ·
            Đã học <strong>${watchedCount}/${total}</strong> (${pct}%)
          </p>
        </div>
        <div class="topbar-actions">
          <button id="btn-course-change-dir" class="pill-btn" title="Mở một thư mục khóa học khác trên máy tính">📂 Đổi thư mục</button>
          <input id="course-folder-input" type="file" webkitdirectory directory multiple hidden />
        </div>
      </div>

      <div class="kanji-progress-bar"><div class="kanji-progress-fill" style="width:${pct}%"></div></div>

      <div class="course-layout">
        <!-- Left: Video / PDF Player + Notes -->
        <section class="course-player-col">
          <div class="course-lesson-meta">
            <div>
              <span class="kanji-lesson-badge">${escapeHtml(active?.chapter || "")}${
      active?.section && active.section !== "Chung" ? ` · ${escapeHtml(active.section)}` : ""
    }</span>
              <h2 class="course-lesson-title">${escapeHtml(active?.name || "")}</h2>
            </div>
            <div class="course-meta-actions">
              <label class="checkbox-field" style="font-size:0.8rem;">
                <input id="chk-course-autonext" type="checkbox" ${this.autoNext ? "checked" : ""} />
                <span>Tự chuyển bài</span>
              </label>
              <button id="btn-c-toggle-watched" class="control-pill ${isWatched ? "active-green" : ""}">
                ${isWatched ? "✓ Đã học xong" : "○ Đánh dấu đã học"}
              </button>
            </div>
          </div>

          ${playerStageHtml}

          <div class="course-notes-card">
            <label for="course-note-textarea" class="course-notes-label">📝 Ghi chú riêng cho bài học này (tự động lưu)</label>
            <textarea id="course-note-textarea" class="srt-textarea" rows="3" placeholder="Ghi lại cấu trúc ngữ pháp, từ mới hoặc lưu ý của thầy Dũng trong video này...">${escapeHtml(
              savedNote
            )}</textarea>
          </div>
        </section>

        <!-- Right: Chapter & Lesson Playlist -->
        <aside class="course-sidebar">
          <div class="course-sidebar-head">
            <input id="course-search-input" type="search" class="kanji-search-input" placeholder="Tìm tên bài giảng, ngữ pháp, PDF..." value="${escapeHtml(
              this.searchQuery
            )}" />
            <div class="course-filter-pills">
              <button class="mini-pill-btn ${this.typeFilter === "all" ? "active" : ""}" data-c-filter="all">Tất cả</button>
              <button class="mini-pill-btn ${this.typeFilter === "kanji" ? "active" : ""}" data-c-filter="kanji">漢 Chữ Hán</button>
              <button class="mini-pill-btn ${this.typeFilter === "video" ? "active" : ""}" data-c-filter="video">🎬 Video</button>
              <button class="mini-pill-btn ${this.typeFilter === "pdf" ? "active" : ""}" data-c-filter="pdf">📄 PDF</button>
              <button class="mini-pill-btn ${this.typeFilter === "unwatched" ? "active" : ""}" data-c-filter="unwatched">○ Chưa xem</button>
            </div>
          </div>

          <div class="course-playlist-scroll">
            ${chaptersHtml || `<div class="transcript-empty">Không tìm thấy bài giảng nào khớp từ khóa.</div>`}
          </div>
        </aside>
      </div>
    `;

    this.bindStudioEvents(active, activeIdx);
  }

  bindEmptyEvents() {
    this.root.querySelector("#btn-course-reconnect")?.addEventListener("click", () => {
      this.openViaDirectoryPicker(this.savedHandle);
    });
    this.root.querySelector("#btn-course-pick-dir")?.addEventListener("click", () => {
      this.openViaDirectoryPicker(null);
    });
    this.root.querySelector("#course-folder-input")?.addEventListener("change", (e) => {
      this.openViaWebkitInput(e.target.files);
    });
  }

  bindStudioEvents(active, activeIdx) {
    this.root.querySelector("#btn-course-change-dir")?.addEventListener("click", () => {
      this.openViaDirectoryPicker(null);
    });
    this.root.querySelector("#course-folder-input")?.addEventListener("change", (e) => {
      this.openViaWebkitInput(e.target.files);
    });

    // Search & filter (updates ONLY playlist DOM so video playback never interrupts!)
    const searchInp = this.root.querySelector("#course-search-input");
    searchInp?.addEventListener("input", (e) => {
      this.searchQuery = e.target.value;
      this.refreshPlaylistDom();
    });

    this.root.querySelectorAll("[data-c-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.typeFilter = btn.dataset.cFilter;
        if (this.typeFilter === "kanji" || this.typeFilter === "pdf") {
          for (const ch of this.tree?.chapters || []) {
            for (const sec of ch.sections || []) {
              const hasMatch = sec.items.some((it) =>
                this.typeFilter === "kanji" ? it.is_kanji : it.type === "pdf"
              );
              if (hasMatch) this.expandedSections.add(`${ch.name}::${sec.name}`);
            }
          }
        }
        this.root.querySelectorAll("[data-c-filter]").forEach((b) => {
          b.classList.toggle("active", b.dataset.cFilter === this.typeFilter);
        });
        this.refreshPlaylistDom();
      });
    });

    this.bindPlaylistEvents();

    // Playback controls
    const videoEl = this.root.querySelector("#course-video-el");
    if (videoEl && active) {
      videoEl.addEventListener("timeupdate", () => {
        const now = Date.now();
        if (now - this.lastPosSave > 3000) {
          this.lastPosSave = now;
          this.positions[active.path] = Math.floor(videoEl.currentTime || 0);
          saveJson(LS_POSITIONS, this.positions);
        }
        if (videoEl.duration > 30 && videoEl.currentTime / videoEl.duration >= 0.9 && !this.watched.has(active.path)) {
          this.watched.add(active.path);
          saveJson(LS_WATCHED, Array.from(this.watched));
          const btnW = this.root.querySelector("#btn-c-toggle-watched");
          if (btnW) {
            btnW.classList.add("active-green");
            btnW.textContent = "✓ Đã học xong";
          }
        }
      });

      videoEl.addEventListener("ended", () => {
        if (!this.watched.has(active.path)) {
          this.watched.add(active.path);
          saveJson(LS_WATCHED, Array.from(this.watched));
        }
        delete this.positions[active.path];
        saveJson(LS_POSITIONS, this.positions);
        if (this.autoNext && activeIdx < this.flatItems.length - 1) {
          this.showToast("⏭ Đang chuyển sang bài tiếp theo...", 1500);
          this.selectItem(this.flatItems[activeIdx + 1].path, true);
        }
      });
    }

    this.root.querySelector("#btn-c-back5")?.addEventListener("click", () => {
      if (videoEl) videoEl.currentTime = Math.max(0, videoEl.currentTime - 5);
    });
    this.root.querySelector("#btn-c-fwd10")?.addEventListener("click", () => {
      if (videoEl) videoEl.currentTime = Math.min(videoEl.duration || videoEl.currentTime + 10, videoEl.currentTime + 10);
    });
    this.root.querySelector("#btn-c-prev")?.addEventListener("click", () => {
      if (activeIdx > 0) this.selectItem(this.flatItems[activeIdx - 1].path, true);
    });
    this.root.querySelector("#btn-c-next")?.addEventListener("click", () => {
      if (activeIdx < this.flatItems.length - 1) this.selectItem(this.flatItems[activeIdx + 1].path, true);
    });
    this.root.querySelector("#btn-course-pdf-fs")?.addEventListener("click", () => {
      this.pdfViewer?.toggleFullscreen();
    });
    this.root.querySelector("#btn-course-download-pdf")?.addEventListener("click", () => {
      this.triggerPdfDownload(active);
    });

    this.root.querySelectorAll("[data-c-speed]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.speed = Number(btn.dataset.cSpeed);
        try {
          localStorage.setItem(LS_SPEED, String(this.speed));
        } catch {
          // Ignore
        }
        if (videoEl) videoEl.playbackRate = this.speed;
        this.root.querySelectorAll("[data-c-speed]").forEach((b) => {
          b.classList.toggle("active", Number(b.dataset.cSpeed) === this.speed);
        });
      });
    });

    this.root.querySelector("#chk-course-autonext")?.addEventListener("change", (e) => {
      this.autoNext = e.target.checked;
    });

    this.root.querySelector("#btn-c-toggle-watched")?.addEventListener("click", () => {
      if (!active) return;
      if (this.watched.has(active.path)) this.watched.delete(active.path);
      else this.watched.add(active.path);
      saveJson(LS_WATCHED, Array.from(this.watched));
      const nowWatched = this.watched.has(active.path);
      const btnW = this.root.querySelector("#btn-c-toggle-watched");
      if (btnW) {
        btnW.classList.toggle("active-green", nowWatched);
        btnW.textContent = nowWatched ? "✓ Đã học xong" : "○ Đánh dấu đã học";
      }
      this.refreshPlaylistDom();
    });

    this.root.querySelector("#course-note-textarea")?.addEventListener("input", (e) => {
      if (!active) return;
      this.notes[active.path] = e.target.value;
      saveJson(LS_NOTES, this.notes);
    });
  }
}
