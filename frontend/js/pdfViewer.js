// Inline multi-page PDF reader built on PDF.js (canvas rendering)
// Immune to IDM/browser PDF auto-downloads and supports smooth multi-page scroll on iPad Safari & PC.

const PDFJS_LOCAL_URL = "/static/vendor/pdfjs/pdf.min.js";
const PDFJS_WORKER_URL = "/static/vendor/pdfjs/pdf.worker.min.js";
const PDFJS_CDN_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69";
const MAX_RENDERED_CANVASES = 22;

let pdfjsPromise = null;

async function ensurePdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      try {
        const mod = await import(PDFJS_LOCAL_URL);
        mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        return mod;
      } catch (localErr) {
        console.warn("Falling back to CDN PDF.js:", localErr);
        const mod = await import(`${PDFJS_CDN_BASE}/legacy/build/pdf.min.mjs`);
        mod.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN_BASE}/legacy/build/pdf.worker.min.mjs`;
        return mod;
      }
    })();
  }
  return pdfjsPromise;
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class InlinePdfViewer {
  constructor(containerEl) {
    this.container = containerEl;
    this.pdfDoc = null;
    this.loadingTask = null;
    this.numPages = 0;
    this.currentPage = 1;
    this.fitWidth = true;
    this.scale = 1.0;
    this.rotation = 0;
    this.isFullscreen = false;
    this.basePageWidth = 595;
    this.basePageHeight = 842;

    this.destroyed = false;
    this.renderGeneration = 0;
    this.pageSlots = new Map(); // pageNum -> { slotEl, canvasWrap, renderedGen, lastUsed }
    this.activeRenderTasks = new Map(); // pageNum -> RenderTask
    this.observer = null;
    this.resizeObserver = null;
    this.resizeTimer = null;
    this.scrollRaf = null;
    this._onKeyDown = (e) => {
      if (e.key === "Escape" && this.isFullscreen) {
        this.setFullscreen(false);
      }
    };
  }

  renderShell(title = "Tài liệu PDF", statusText = "⏳ Đang mở tài liệu PDF...") {
    this.container.innerHTML = `
      <div class="pdf-viewer-toolbar">
        <div class="pdf-tb-group">
          <button type="button" class="pdf-tb-btn" data-pdf-act="prev" title="Trang trước">◀</button>
          <div class="pdf-page-jump">
            <input type="number" class="pdf-page-input" min="1" value="1" aria-label="Số trang" />
            <span class="pdf-page-total">/ --</span>
          </div>
          <button type="button" class="pdf-tb-btn" data-pdf-act="next" title="Trang sau">▶</button>
        </div>

        <div class="pdf-tb-group">
          <button type="button" class="pdf-tb-btn" data-pdf-act="zoom-out" title="Thu nhỏ">−</button>
          <span class="pdf-zoom-label">Vừa khung</span>
          <button type="button" class="pdf-tb-btn" data-pdf-act="zoom-in" title="Phóng to">+</button>
          <button type="button" class="pdf-tb-btn pdf-tb-text active" data-pdf-act="fit" title="Tự vừa chiều ngang">Vừa khung</button>
          <button type="button" class="pdf-tb-btn" data-pdf-act="rotate" title="Xoay trang 90°">↻</button>
          <button type="button" class="pdf-tb-btn pdf-tb-text" data-pdf-act="fullscreen" title="Đọc toàn màn hình">⛶ Toàn màn hình</button>
        </div>
      </div>

      <div class="pdf-pages-viewport" tabindex="0" aria-label="${escapeHtml(title)}">
        <div class="pdf-status-box">${escapeHtml(statusText)}</div>
      </div>
    `;

    this.toolbarEl = this.container.querySelector(".pdf-viewer-toolbar");
    this.viewportEl = this.container.querySelector(".pdf-pages-viewport");
    this.pageInputEl = this.container.querySelector(".pdf-page-input");
    this.pageTotalEl = this.container.querySelector(".pdf-page-total");
    this.zoomLabelEl = this.container.querySelector(".pdf-zoom-label");
    this.fitBtnEl = this.container.querySelector('[data-pdf-act="fit"]');
    this.fsBtnEl = this.container.querySelector('[data-pdf-act="fullscreen"]');

    this.bindToolbarEvents();
  }

  bindToolbarEvents() {
    this.toolbarEl?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pdf-act]");
      if (!btn) return;
      const act = btn.dataset.pdfAct;
      if (act === "prev") this.goToPage(this.currentPage - 1);
      else if (act === "next") this.goToPage(this.currentPage + 1);
      else if (act === "zoom-in") this.adjustZoom(0.2);
      else if (act === "zoom-out") this.adjustZoom(-0.2);
      else if (act === "fit") {
        this.fitWidth = true;
        this.rebuildLayout(true);
      } else if (act === "rotate") {
        this.rotation = (this.rotation + 90) % 360;
        this.rebuildLayout(true);
      } else if (act === "fullscreen") {
        this.toggleFullscreen();
      }
    });

    this.pageInputEl?.addEventListener("change", () => {
      const n = parseInt(this.pageInputEl.value, 10);
      if (!Number.isNaN(n)) this.goToPage(n);
      else this.pageInputEl.value = String(this.currentPage);
    });

    this.pageInputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const n = parseInt(this.pageInputEl.value, 10);
        if (!Number.isNaN(n)) this.goToPage(n);
      }
    });

    this.viewportEl?.addEventListener("scroll", () => {
      if (this.scrollRaf) return;
      this.scrollRaf = requestAnimationFrame(() => {
        this.scrollRaf = null;
        this.syncCurrentPageFromScroll();
      });
    });

    window.addEventListener("keydown", this._onKeyDown);
  }

  async load(uint8Array, title = "Tài liệu PDF") {
    this.destroyed = false;
    this.renderShell(title, "⏳ Đang nạp và hiển thị tài liệu PDF...");

    try {
      const pdfjsLib = await ensurePdfJs();
      if (this.destroyed) return;

      this.loadingTask = pdfjsLib.getDocument({
        data: uint8Array,
        cMapUrl: `${PDFJS_CDN_BASE}/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${PDFJS_CDN_BASE}/standard_fonts/`,
        disableAutoFetch: false,
      });

      this.pdfDoc = await this.loadingTask.promise;
      if (this.destroyed) {
        this.pdfDoc.destroy().catch(() => {});
        return;
      }

      this.numPages = this.pdfDoc.numPages || 0;
      if (!this.numPages) {
        this.showError("Tệp PDF này không có trang nào.");
        return;
      }

      this.currentPage = 1;
      if (this.pageInputEl) {
        this.pageInputEl.max = String(this.numPages);
        this.pageInputEl.value = "1";
      }
      if (this.pageTotalEl) {
        this.pageTotalEl.textContent = `/ ${this.numPages}`;
      }

      const firstPage = await this.pdfDoc.getPage(1);
      if (this.destroyed) return;
      const vp1 = firstPage.getViewport({ scale: 1, rotation: this.rotation });
      this.basePageWidth = vp1.width || 595;
      this.basePageHeight = vp1.height || 842;

      this.rebuildLayout(false);

      if (typeof ResizeObserver !== "undefined" && this.viewportEl) {
        this.resizeObserver = new ResizeObserver(() => {
          if (!this.fitWidth || this.destroyed) return;
          clearTimeout(this.resizeTimer);
          this.resizeTimer = setTimeout(() => {
            if (!this.destroyed && this.fitWidth) {
              this.rebuildLayout(true);
            }
          }, 160);
        });
        this.resizeObserver.observe(this.viewportEl);
      }
    } catch (err) {
      if (this.destroyed) return;
      console.error("PDF load error:", err);
      this.showError(`Không thể hiển thị PDF này (${err?.message || "lỗi giải mã tệp"}). Bạn vẫn có thể bấm nút Tải PDF bên dưới.`);
    }
  }

  showError(msg) {
    if (!this.viewportEl) return;
    this.viewportEl.innerHTML = `<div class="pdf-status-box pdf-status-error">⚠️ ${escapeHtml(msg)}</div>`;
  }

  computeEffectiveScale() {
    if (!this.fitWidth) return this.scale;
    const availW = Math.max(240, (this.viewportEl?.clientWidth || 720) - 36);
    const refW = this.rotation % 180 === 0 ? this.basePageWidth : this.basePageHeight;
    const computed = availW / Math.max(200, refW);
    return Math.min(2.4, Math.max(0.4, Math.round(computed * 100) / 100));
  }

  updateToolbarState() {
    const eff = this.computeEffectiveScale();
    if (this.zoomLabelEl) {
      this.zoomLabelEl.textContent = `${Math.round(eff * 100)}%`;
    }
    if (this.fitBtnEl) {
      this.fitBtnEl.classList.toggle("active", this.fitWidth);
    }
    if (this.fsBtnEl) {
      this.fsBtnEl.textContent = this.isFullscreen ? "✕ Thu nhỏ" : "⛶ Toàn màn hình";
      this.fsBtnEl.classList.toggle("active", this.isFullscreen);
    }
    const prevBtn = this.toolbarEl?.querySelector('[data-pdf-act="prev"]');
    const nextBtn = this.toolbarEl?.querySelector('[data-pdf-act="next"]');
    if (prevBtn) prevBtn.disabled = this.currentPage <= 1;
    if (nextBtn) nextBtn.disabled = this.currentPage >= this.numPages;
  }

  adjustZoom(delta) {
    const current = this.computeEffectiveScale();
    this.fitWidth = false;
    this.scale = Math.min(3.0, Math.max(0.45, Math.round((current + delta) * 100) / 100));
    this.rebuildLayout(true);
  }

  cancelAllRenderTasks() {
    for (const task of this.activeRenderTasks.values()) {
      try {
        task.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    this.activeRenderTasks.clear();
  }

  rebuildLayout(keepPage = true) {
    if (!this.pdfDoc || !this.viewportEl || this.destroyed) return;
    const savedPage = keepPage ? this.currentPage : 1;

    this.cancelAllRenderTasks();
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    this.renderGeneration += 1;
    const gen = this.renderGeneration;
    const effScale = this.computeEffectiveScale();
    this.updateToolbarState();

    const refW = this.rotation % 180 === 0 ? this.basePageWidth : this.basePageHeight;
    const refH = this.rotation % 180 === 0 ? this.basePageHeight : this.basePageWidth;
    const estW = Math.round(refW * effScale);
    const estH = Math.round(refH * effScale);

    this.pageSlots.clear();
    const frag = document.createDocumentFragment();
    const listWrap = document.createElement("div");
    listWrap.className = "pdf-pages-list";

    for (let p = 1; p <= this.numPages; p++) {
      const slot = document.createElement("div");
      slot.className = "pdf-page-slot";
      slot.dataset.page = String(p);

      const canvasWrap = document.createElement("div");
      canvasWrap.className = "pdf-page-canvas-wrap";
      canvasWrap.style.width = `${estW}px`;
      canvasWrap.style.minHeight = `${estH}px`;
      canvasWrap.innerHTML = `<div class="pdf-page-placeholder">Trang ${p}</div>`;

      const badge = document.createElement("div");
      badge.className = "pdf-page-badge";
      badge.textContent = `Trang ${p} / ${this.numPages}`;

      slot.appendChild(canvasWrap);
      slot.appendChild(badge);
      listWrap.appendChild(slot);

      this.pageSlots.set(p, {
        slotEl: slot,
        canvasWrap,
        renderedGen: 0,
        rendering: false,
        lastUsed: 0,
      });
    }

    frag.appendChild(listWrap);
    this.viewportEl.innerHTML = "";
    this.viewportEl.appendChild(frag);

    this.observer = new IntersectionObserver(
      (entries) => {
        if (this.destroyed || gen !== this.renderGeneration) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const pageNum = parseInt(entry.target.dataset.page, 10);
            if (pageNum) this.renderPage(pageNum, effScale, gen);
          }
        }
      },
      {
        root: this.viewportEl,
        rootMargin: "700px 0px",
        threshold: 0.01,
      }
    );

    for (const info of this.pageSlots.values()) {
      this.observer.observe(info.slotEl);
    }

    if (savedPage > 1) {
      this.goToPage(savedPage, false);
    } else {
      // Eagerly kick off page 1 & 2 for instant display
      this.renderPage(1, effScale, gen);
      if (this.numPages > 1) this.renderPage(2, effScale, gen);
    }
  }

  async renderPage(pageNum, effScale, gen) {
    if (this.destroyed || !this.pdfDoc || gen !== this.renderGeneration) return;
    const info = this.pageSlots.get(pageNum);
    if (!info || info.renderedGen === gen || info.rendering) return;
    info.rendering = true;

    try {
      const page = await this.pdfDoc.getPage(pageNum);
      if (this.destroyed || gen !== this.renderGeneration) return;

      const viewport = page.getViewport({ scale: effScale, rotation: this.rotation });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const canvas = document.createElement("canvas");
      canvas.className = "pdf-page-canvas";
      canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      info.canvasWrap.style.width = `${Math.floor(viewport.width)}px`;
      info.canvasWrap.style.minHeight = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const renderContext = {
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
      };

      const renderTask = page.render(renderContext);
      this.activeRenderTasks.set(pageNum, renderTask);
      await renderTask.promise;
      this.activeRenderTasks.delete(pageNum);

      if (this.destroyed || gen !== this.renderGeneration) return;

      info.canvasWrap.innerHTML = "";
      info.canvasWrap.appendChild(canvas);
      info.renderedGen = gen;
      info.lastUsed = Date.now();

      this.evictFarCanvases(gen);
    } catch (err) {
      this.activeRenderTasks.delete(pageNum);
      if (err?.name !== "RenderingCancelledException") {
        console.warn(`PDF page ${pageNum} render warning:`, err);
      }
    } finally {
      info.rendering = false;
    }
  }

  evictFarCanvases(gen) {
    const rendered = [];
    for (const [p, info] of this.pageSlots.entries()) {
      if (info.renderedGen === gen) {
        rendered.push({ pageNum: p, dist: Math.abs(p - this.currentPage), info });
      }
    }
    if (rendered.length <= MAX_RENDERED_CANVASES) return;
    rendered.sort((a, b) => b.dist - a.dist);
    const toDrop = rendered.length - MAX_RENDERED_CANVASES;
    for (let i = 0; i < toDrop; i++) {
      const item = rendered[i];
      if (item.dist <= 3) break;
      const oldCanvas = item.info.canvasWrap.querySelector("canvas");
      if (oldCanvas) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
      item.info.renderedGen = 0;
      item.info.canvasWrap.innerHTML = `<div class="pdf-page-placeholder">Trang ${item.pageNum}</div>`;
    }
  }

  syncCurrentPageFromScroll() {
    if (!this.viewportEl || !this.pageSlots.size) return;
    const viewTop = this.viewportEl.scrollTop;
    const viewMid = viewTop + this.viewportEl.clientHeight * 0.35;

    let bestPage = this.currentPage;
    let bestDist = Infinity;
    for (const [p, info] of this.pageSlots.entries()) {
      const top = info.slotEl.offsetTop;
      const mid = top + info.slotEl.offsetHeight * 0.5;
      const dist = Math.abs(mid - viewMid);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = p;
      }
    }
    if (bestPage !== this.currentPage) {
      this.currentPage = bestPage;
      if (this.pageInputEl && document.activeElement !== this.pageInputEl) {
        this.pageInputEl.value = String(bestPage);
      }
      this.updateToolbarState();
    }
  }

  goToPage(pageNum, smooth = true) {
    if (!this.numPages) return;
    const clamped = Math.min(this.numPages, Math.max(1, pageNum));
    this.currentPage = clamped;
    if (this.pageInputEl) this.pageInputEl.value = String(clamped);
    this.updateToolbarState();

    const info = this.pageSlots.get(clamped);
    if (info && this.viewportEl) {
      this.viewportEl.scrollTo({
        top: Math.max(0, info.slotEl.offsetTop - 12),
        behavior: smooth ? "smooth" : "auto",
      });
    }
  }

  setFullscreen(enabled) {
    this.isFullscreen = Boolean(enabled);
    this.container.classList.toggle("pdf-stage-fullscreen", this.isFullscreen);
    document.body.classList.toggle("pdf-fullscreen-lock", this.isFullscreen);
    this.updateToolbarState();
    if (this.fitWidth) {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        if (!this.destroyed && this.fitWidth) this.rebuildLayout(true);
      }, 60);
    }
  }

  toggleFullscreen() {
    this.setFullscreen(!this.isFullscreen);
  }

  destroy() {
    this.destroyed = true;
    this.renderGeneration += 1;
    clearTimeout(this.resizeTimer);
    if (this.scrollRaf) cancelAnimationFrame(this.scrollRaf);
    window.removeEventListener("keydown", this._onKeyDown);
    if (this.isFullscreen) {
      this.container?.classList.remove("pdf-stage-fullscreen");
      document.body.classList.remove("pdf-fullscreen-lock");
      this.isFullscreen = false;
    }
    this.cancelAllRenderTasks();
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.loadingTask) {
      try {
        this.loadingTask.destroy();
      } catch {
        // Ignore
      }
      this.loadingTask = null;
    }
    if (this.pdfDoc) {
      try {
        this.pdfDoc.destroy();
      } catch {
        // Ignore
      }
      this.pdfDoc = null;
    }
    this.pageSlots.clear();
  }
}
