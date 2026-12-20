(() => {
  const STORAGE_KEY = "venturescout_state_v1";

  const PRESETS = {
    "blr-swe-only": ["blr_swe_accessible"],
    "blr-swe-build": ["blr_swe_accessible", "innovativeness", "empty_market", "low_competition", "anti_hype"],
    "blue-ocean": ["innovativeness", "empty_market", "low_competition", "anti_hype"],
    upside: ["innovativeness", "empty_market", "return_potential", "moat_depth", "timing_tailwind"],
    "real-pain": ["pain_point", "low_competition", "gtm_advantage", "anti_hype"],
    deeptech: ["innovativeness", "moat_depth", "founder_strength", "anti_hype"],
    all: null,
  };

  let db = null;
  let paramMap = {};
  let currentView = "deck"; // deck | list | saved
  let savedSubView = "saved"; // saved | passed
  let activeDetailId = null;

  const state = loadState();

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        selectedParams: Array.isArray(raw.selectedParams) && raw.selectedParams.length ? raw.selectedParams : null,
        savedIds: Array.isArray(raw.savedIds) ? raw.savedIds : [],
        passedIds: Array.isArray(raw.passedIds) ? raw.passedIds : [],
        history: Array.isArray(raw.history) ? raw.history : [],
        theme: raw.theme || "light",
        filters: {
          search: "",
          status: "All",
          sector: "All",
          region: "All",
          hideBenchmarks: false,
          hideSwiped: true,
          ...(raw.filters || {}),
        },
      };
    } catch {
      return {
        selectedParams: null,
        savedIds: [],
        passedIds: [],
        history: [],
        theme: "light",
        filters: {
          search: "",
          status: "All",
          sector: "All",
          region: "All",
          hideBenchmarks: false,
          hideSwiped: true,
        },
      };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  const $ = (id) => document.getElementById(id);

  function applyTheme() {
    const isDark = state.theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    $("iconSun").classList.toggle("hidden", !isDark);
    $("iconMoon").classList.toggle("hidden", isDark);
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg, color = "#111827") {
    const t = $("toast");
    t.textContent = msg;
    t.style.backgroundColor = color;
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("show"), 1350);
  }

  function computeCombinedScore(company) {
    const keys = state.selectedParams;
    if (!keys || !keys.length) return company.avg_all || 0;
    const sum = keys.reduce((acc, k) => acc + (company.scores[k] ?? 0), 0);
    return Math.round((sum / keys.length) * 100) / 100;
  }

  function regionMatches(company, region) {
    if (region === "All") return true;
    const c = (company.country || "").toLowerCase();
    if (region === "USA") return c.includes("usa");
    if (region === "India") return c.includes("india");
    if (region === "UK") return c.includes("uk");
    if (region === "Europe") return ["france", "germany", "sweden", "switzerland", "netherlands"].some((x) => c.includes(x));
    if (region === "Canada / NZ") return c.includes("canada") || c.includes("new zealand");
    return true;
  }

  function getFilteredRanked(forDeck = false) {
    const f = state.filters;
    const q = (f.search || "").trim().toLowerCase();
    const swipedSet = new Set([...state.savedIds, ...state.passedIds]);

    return db.companies
      .filter((comp) => {
        if (f.hideBenchmarks && comp.is_benchmark) return false;
        if (f.status !== "All" && comp.funding_status !== f.status) return false;
        if (f.sector !== "All" && comp.sector !== f.sector) return false;
        if (!regionMatches(comp, f.region)) return false;
        if (q) {
          const hay = [
            comp.name,
            comp.tagline,
            comp.sector,
            comp.sub_sector,
            comp.location,
            comp.country,
            comp.stage,
            comp.last_round,
            ...(comp.investors || []),
            ...(comp.tags || []),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (forDeck && f.hideSwiped && swipedSet.has(comp.id)) return false;
        return true;
      })
      .map((comp) => ({ comp, score: computeCombinedScore(comp) }))
      .sort((a, b) => b.score - a.score || b.comp.avg_all - a.comp.avg_all);
  }

  function statusBadgeStyle(status) {
    if (status === "Pre-Funded / Emerging") {
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30";
    }
    if (status === "Crowded Benchmark") {
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30";
    }
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30";
  }

  function scoreTone(score) {
    if (score >= 9.0) return "#10b981";
    if (score >= 7.8) return "#6366f1";
    if (score >= 6.0) return "#f59e0b";
    return "#ef4444";
  }

  function initials(name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || "")
      .join("")
      .toUpperCase();
  }

  function updateHeader() {
    const count = state.selectedParams.length;
    const allCount = db.companies.length;
    $("paramCountBadge").textContent = String(count);
    $("headerSubtitle").textContent = `${allCount} startups · ${count}/${db.parameters.length} params`;
    $("savedCountPill").textContent = String(state.savedIds.length);

    const hasFilter =
      state.filters.search.trim() !== "" ||
      state.filters.status !== "All" ||
      state.filters.sector !== "All" ||
      state.filters.region !== "All" ||
      state.filters.hideBenchmarks;
    $("filterDot").classList.toggle("hidden", !hasFilter);

    // Active param chips strip
    const quickBtn = $("quickBlrSweBtn");
    if (quickBtn) {
      const onlyBlr = state.selectedParams.length === 1 && state.selectedParams[0] === "blr_swe_accessible";
      quickBtn.style.background = onlyBlr ? "#9333ea" : "rgba(168,85,247,0.14)";
      quickBtn.style.color = onlyBlr ? "#ffffff" : "#9333ea";
    }
    const strip = $("activeParamStrip");
    strip.innerHTML = state.selectedParams
      .map((k) => {
        const p = paramMap[k];
        if (!p) return "";
        return `<span class="shrink-0 px-2 py-0.5 rounded-full border" style="background:${p.color}18; color:${p.color}; border-color:${p.color}44;">${escapeHtml(p.short)}</span>`;
      })
      .join("");
  }

  function renderParamsSheet() {
    const container = $("paramsChecklist");
    container.innerHTML = db.parameters
      .map((p) => {
        const checked = state.selectedParams.includes(p.key);
        return `
          <label class="flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition select-none"
            style="background:${checked ? p.color + "14" : "var(--surface-2)"}; border-color:${checked ? p.color : "var(--border)"};">
            <input type="checkbox" data-param="${p.key}" ${checked ? "checked" : ""}
              class="mt-0.5 rounded border-gray-300 focus:ring-indigo-500" style="accent-color:${p.color}; width:18px; height:18px;" />
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-sm">${escapeHtml(p.label)}</span>
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${p.color};"></span>
              </div>
              <p class="text-[11px] muted leading-snug mt-0.5">${escapeHtml(p.description)}</p>
            </div>
          </label>
        `;
      })
      .join("");

    container.querySelectorAll("input[data-param]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const key = cb.dataset.param;
        const set = new Set(state.selectedParams);
        if (cb.checked) {
          set.add(key);
        } else {
          if (set.size <= 1) {
            cb.checked = true;
            showToast("Keep at least 1 parameter checked", "#ef4444");
            return;
          }
          set.delete(key);
        }
        state.selectedParams = db.parameters.map((p) => p.key).filter((k) => set.has(k));
        saveState();
        renderParamsSheet();
        renderAll();
      });
    });
  }

  function renderFiltersSheet() {
    const sectors = ["All", ...Array.from(new Set(db.companies.map((c) => c.sector)))];
    const statuses = ["All", "Funded", "Pre-Funded / Emerging", "Crowded Benchmark"];
    const regions = ["All", "USA", "India", "UK", "Europe", "Canada / NZ"];

    const makeChips = (elId, items, activeVal, onClick) => {
      const el = $(elId);
      el.innerHTML = items
        .map(
          (item) => `
          <button data-val="${escapeHtml(item)}" class="preset-chip ${item === activeVal ? "active" : ""} px-2.5 py-1 rounded-full text-xs font-semibold">
            ${escapeHtml(item)}
          </button>`
        )
        .join("");
      el.querySelectorAll("button").forEach((b) =>
        b.addEventListener("click", () => {
          onClick(b.dataset.val);
          saveState();
          renderFiltersSheet();
          renderAll();
        })
      );
    };

    makeChips("statusFilterGroup", statuses, state.filters.status, (v) => (state.filters.status = v));
    makeChips("sectorFilterGroup", sectors, state.filters.sector, (v) => (state.filters.sector = v));
    makeChips("regionFilterGroup", regions, state.filters.region, (v) => (state.filters.region = v));

    $("searchInput").value = state.filters.search;
    $("hideBenchmarksToggle").checked = !!state.filters.hideBenchmarks;
    $("hideSwipedToggle").checked = !!state.filters.hideSwiped;
  }

  function buildCardHtml(item, rank, totalInAll) {
    const { comp, score } = item;
    const tone = scoreTone(score);
    const paramBars = state.selectedParams
      .slice(0, 6)
      .map((k) => {
        const p = paramMap[k];
        const v = comp.scores[k] ?? 0;
        return `
          <div class="space-y-0.5">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-medium muted truncate">${escapeHtml(p.short)}</span>
              <span class="font-bold tabular-nums" style="color:${p.color};">${v.toFixed(1)}</span>
            </div>
            <div class="score-bar-track">
              <div class="score-bar-fill" style="width:${Math.min(100, v * 10)}%; background:${p.color};"></div>
            </div>
          </div>
        `;
      })
      .join("");

    const extraParamsNote =
      state.selectedParams.length > 6
        ? `<p class="text-[10px] muted text-right mt-1">+${state.selectedParams.length - 6} more checked in Deep Dive</p>`
        : "";

    const statusShort =
      comp.funding_status === "Pre-Funded / Emerging"
        ? "Emerging"
        : comp.funding_status === "Crowded Benchmark"
          ? "Crowded AI+CRM"
          : "Funded";

    return `
      <div class="stamp stamp-save">SAVE</div>
      <div class="stamp stamp-pass">PASS</div>
      <div class="card-scroller h-full flex flex-col p-4 sm:p-5 overflow-y-auto no-scrollbar">
        <!-- Top badges -->
        <div class="flex items-center justify-between gap-2 mb-3">
          <div class="flex items-center gap-1.5 flex-wrap min-w-0">
            <span class="px-2 py-0.5 rounded-lg text-[11px] font-bold surface-2">#${rank}</span>
            <span class="px-2 py-0.5 rounded-lg text-[11px] font-semibold surface-2 truncate max-w-[140px]">${escapeHtml(comp.sector)}</span>
            <span class="px-2 py-0.5 rounded-lg text-[10px] font-bold ${statusBadgeStyle(comp.funding_status)}">${escapeHtml(statusShort)}</span>
          </div>
          <div class="shrink-0 flex flex-col items-end">
            <div class="px-2.5 py-1 rounded-xl font-display font-bold text-lg leading-none text-white tabular-nums" style="background:${tone};">
              ${score.toFixed(2)}
            </div>
            <span class="text-[9px] uppercase tracking-wider muted mt-0.5">Combined</span>
          </div>
        </div>

        <!-- Identity -->
        <div class="flex items-start gap-3 mb-2.5">
          <div class="w-12 h-12 rounded-2xl flex items-center justify-center font-display font-bold text-base text-white shrink-0 shadow-sm"
            style="background: linear-gradient(135deg, ${tone}, #312e81);">
            ${escapeHtml(initials(comp.name))}
          </div>
          <div class="min-w-0 flex-1">
            <h2 class="font-display font-bold text-xl leading-tight break-words">${escapeHtml(comp.name)}</h2>
            <p class="text-xs muted mt-0.5">${escapeHtml(comp.location)} · Est. ${escapeHtml(comp.founded)}</p>
          </div>
        </div>

        <p class="text-[14px] font-semibold leading-snug mb-3">${escapeHtml(comp.tagline)}</p>

        <!-- Funding Strip -->
        <div class="surface-2 rounded-2xl px-3 py-2 mb-3 flex items-center justify-between gap-2 text-xs">
          <div class="min-w-0">
            <div class="text-[10px] uppercase tracking-wider muted font-semibold">Latest Round</div>
            <div class="font-bold truncate">${escapeHtml(comp.last_round)}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-[10px] uppercase tracking-wider muted font-semibold">${escapeHtml(comp.stage)}</div>
            <div class="font-semibold muted">${escapeHtml(comp.last_round_date)}</div>
          </div>
        </div>

        <!-- Selected Parameter Bars -->
        <div class="mb-3">
          <div class="grid grid-cols-2 gap-x-3 gap-y-2">${paramBars}</div>
          ${extraParamsNote}
        </div>

        <!-- Signal Blocks -->
        <div class="space-y-2 mt-auto">
          <div class="rounded-2xl p-2.5 text-xs leading-snug" style="background: rgba(14,165,233,0.09); border: 1px solid rgba(14,165,233,0.22);">
            <span class="font-bold text-sky-600 dark:text-sky-400">Empty Market:</span>
            <span class="opacity-90"> ${escapeHtml(comp.gap_analysis)}</span>
          </div>
          <div class="rounded-2xl p-2.5 text-xs leading-snug" style="background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2);">
            <span class="font-bold text-rose-600 dark:text-rose-400">Real Pain:</span>
            <span class="opacity-90"> ${escapeHtml(comp.pain_analysis)}</span>
          </div>
        </div>

        <button class="mt-3 text-xs font-semibold text-indigo-500 hover:underline self-center py-1" data-open-detail="${escapeHtml(comp.id)}">
          Tap for full analysis, investors & all 12 scores →
        </button>
      </div>
    `;
  }

  function renderDeck() {
    const allFiltered = getFilteredRanked(false);
    const rankMap = new Map(allFiltered.map((it, idx) => [it.comp.id, idx + 1]));
    const deckItems = getFilteredRanked(true);

    const container = $("deckContainer");
    const emptyEl = $("deckEmpty");
    const actionsEl = $("deckActions");

    const total = allFiltered.length;
    const seen = Math.max(0, total - deckItems.length);
    $("deckProgressText").textContent = state.filters.hideSwiped
      ? `${seen} / ${total} reviewed`
      : `${deckItems.length} in deck`;
    $("deckProgressBar").style.width = total > 0 ? `${Math.round((seen / total) * 100)}%` : "0%";

    if (!deckItems.length) {
      container.classList.add("hidden");
      actionsEl.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    container.classList.remove("hidden");
    actionsEl.classList.remove("hidden");
    emptyEl.classList.add("hidden");

    const visible = deckItems.slice(0, 3).reverse();
    container.innerHTML = "";

    visible.forEach((item, revIdx) => {
      const depth = visible.length - 1 - revIdx;
      const card = document.createElement("div");
      card.className = `swipe-card surface rounded-3xl card-shadow overflow-hidden ${depth === 1 ? "behind" : depth === 2 ? "behind-2" : ""}`;
      card.dataset.id = item.comp.id;
      card.style.zIndex = String(10 - depth);
      card.innerHTML = buildCardHtml(item, rankMap.get(item.comp.id) || 1, total);

      const detailBtn = card.querySelector("[data-open-detail]");
      if (detailBtn) {
        detailBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openDetail(item.comp.id);
        });
      }

      if (depth === 0) attachSwipe(card, item.comp.id);
      container.appendChild(card);
    });
  }

  function attachSwipe(card, compId) {
    let startX = 0;
    let startY = 0;
    let startScrollTop = 0;
    let startTime = 0;
    let dx = 0;
    let dy = 0;
    let dragging = false;
    let isHorizontal = null;
    let activePointerId = null;

    const saveStamp = card.querySelector(".stamp-save");
    const passStamp = card.querySelector(".stamp-pass");
    const scroller = card.querySelector(".card-scroller");

    const getThreshold = () => Math.max(52, Math.min(80, card.offsetWidth * 0.2));

    const updateVisuals = () => {
      const rot = Math.max(-18, Math.min(18, dx * 0.055));
      card.style.transform = `translate3d(${dx}px, ${dy * 0.14}px, 0) rotate(${rot}deg)`;
      const progress = Math.min(1, Math.abs(dx) / Math.max(52, getThreshold()));
      saveStamp.style.opacity = dx > 8 ? String(progress) : "0";
      passStamp.style.opacity = dx < -8 ? String(progress) : "0";
    };

    const resetCard = () => {
      card.style.transform = "";
      saveStamp.style.opacity = "0";
      passStamp.style.opacity = "0";
    };

    const finishDrag = () => {
      if (!dragging) return;
      dragging = false;
      card.classList.remove("dragging");

      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = Math.abs(dx) / elapsed; // px/ms
      const threshold = getThreshold();
      const shouldCommit =
        isHorizontal && (Math.abs(dx) >= threshold || (Math.abs(dx) >= 28 && velocity >= 0.28));

      if (shouldCommit) {
        animateSwipeOut(card, compId, dx > 0 ? "save" : "pass");
      } else {
        resetCard();
      }
      activePointerId = null;
    };

    // --- Touch events (touch-action: none prevents browser touchcancel on iOS/Android!) ---
    const onTouchStart = (e) => {
      if (e.touches.length !== 1 || e.target.closest("button, a")) return;
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startScrollTop = scroller ? scroller.scrollTop : 0;
      startTime = performance.now();
      dx = 0;
      dy = 0;
      dragging = true;
      isHorizontal = null;
      card.classList.add("dragging");
    };

    const onTouchMove = (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const t = e.touches[0];
      dx = t.clientX - startX;
      dy = t.clientY - startY;

      if (isHorizontal === null && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        isHorizontal = Math.abs(dx) >= Math.abs(dy) * 0.7;
      }

      if (e.cancelable) e.preventDefault();

      if (isHorizontal === false) {
        if (scroller) scroller.scrollTop = startScrollTop - dy;
        return;
      }
      if (isHorizontal === true) {
        updateVisuals();
      }
    };

    const onTouchEnd = () => finishDrag();

    // --- Mouse pointer events (desktop trackpad/mouse) ---
    const onPointerDown = (e) => {
      if (e.pointerType === "touch") return;
      if (e.button !== 0 || e.target.closest("button, a")) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startScrollTop = scroller ? scroller.scrollTop : 0;
      startTime = performance.now();
      dx = 0;
      dy = 0;
      dragging = true;
      isHorizontal = null;
      card.classList.add("dragging");
      try {
        card.setPointerCapture(e.pointerId);
      } catch {}
    };

    const onPointerMove = (e) => {
      if (!dragging || e.pointerType === "touch") return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;

      if (isHorizontal === null && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        isHorizontal = Math.abs(dx) >= Math.abs(dy) * 0.7;
      }
      if (isHorizontal === false) {
        if (scroller) scroller.scrollTop = startScrollTop - dy;
        return;
      }
      if (isHorizontal === true) {
        e.preventDefault();
        updateVisuals();
      }
    };

    const onPointerUp = (e) => {
      if (e.pointerType === "touch") return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      try {
        card.releasePointerCapture(e.pointerId);
      } catch {}
      finishDrag();
    };

    card.addEventListener("touchstart", onTouchStart, { passive: true });
    card.addEventListener("touchmove", onTouchMove, { passive: false });
    card.addEventListener("touchend", onTouchEnd, { passive: true });
    card.addEventListener("touchcancel", onTouchEnd, { passive: true });

    card.addEventListener("pointerdown", onPointerDown);
    card.addEventListener("pointermove", onPointerMove);
    card.addEventListener("pointerup", onPointerUp);
    card.addEventListener("pointercancel", onPointerUp);

    card._cleanup = () => {
      card.removeEventListener("touchstart", onTouchStart);
      card.removeEventListener("touchmove", onTouchMove);
      card.removeEventListener("touchend", onTouchEnd);
      card.removeEventListener("touchcancel", onTouchEnd);
      card.removeEventListener("pointerdown", onPointerDown);
      card.removeEventListener("pointermove", onPointerMove);
      card.removeEventListener("pointerup", onPointerUp);
      card.removeEventListener("pointercancel", onPointerUp);
    };
  }

  function animateSwipeOut(card, compId, action) {
    if (!card) {
      recordDecision(compId, action);
      return;
    }
    const dir = action === "save" ? 1 : -1;
    const stamp = card.querySelector(action === "save" ? ".stamp-save" : ".stamp-pass");
    if (stamp) stamp.style.opacity = "1";
    card.style.transform = `translate3d(${dir * (window.innerWidth * 0.95)}px, 40px, 0) rotate(${dir * 20}deg)`;
    card.style.opacity = "0";
    if (card._cleanup) card._cleanup();

    setTimeout(() => recordDecision(compId, action), 190);
  }

  function triggerTopSwipe(action) {
    const topCard = $("deckContainer").lastElementChild;
    if (!topCard || !topCard.dataset.id) return;
    animateSwipeOut(topCard, topCard.dataset.id, action);
  }

  function recordDecision(compId, action) {
    state.savedIds = state.savedIds.filter((id) => id !== compId);
    state.passedIds = state.passedIds.filter((id) => id !== compId);
    if (action === "save") {
      state.savedIds.unshift(compId);
      showToast("Saved for later", "#10b981");
    } else {
      state.passedIds.unshift(compId);
      showToast("Passed", "#ef4444");
    }
    state.history.push({ id: compId, action });
    if (state.history.length > 100) state.history.shift();
    saveState();
    renderAll();
  }

  function undoLastSwipe() {
    const last = state.history.pop();
    if (!last) {
      showToast("Nothing to undo");
      return;
    }
    state.savedIds = state.savedIds.filter((id) => id !== last.id);
    state.passedIds = state.passedIds.filter((id) => id !== last.id);
    saveState();
    showToast("Undid last swipe", "#6366f1");
    renderAll();
  }

  function renderListRow(item, rank) {
    const { comp, score } = item;
    const tone = scoreTone(score);
    const isSaved = state.savedIds.includes(comp.id);
    const isPassed = state.passedIds.includes(comp.id);

    const miniChips = state.selectedParams
      .slice(0, 4)
      .map((k) => {
        const p = paramMap[k];
        return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums" style="background:${p.color}16; color:${p.color};">${escapeHtml(p.short)} ${comp.scores[k]}</span>`;
      })
      .join("");

    return `
      <div class="surface rounded-2xl p-3 flex items-start gap-3 shadow-sm hover:border-indigo-400 transition cursor-pointer" data-row-id="${escapeHtml(comp.id)}">
        <div class="shrink-0 flex flex-col items-center gap-1 pt-0.5">
          <div class="w-12 h-11 rounded-xl font-display font-bold text-sm text-white flex items-center justify-center tabular-nums" style="background:${tone};">
            ${score.toFixed(1)}
          </div>
          <span class="text-[10px] font-bold muted">#${rank}</span>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h3 class="font-display font-bold text-[15px] leading-tight truncate">${escapeHtml(comp.name)}</h3>
              <p class="text-[11px] muted truncate">${escapeHtml(comp.sector)} · ${escapeHtml(comp.last_round)} · ${escapeHtml(comp.country)}</p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button data-quick-save="${escapeHtml(comp.id)}" class="p-1.5 rounded-lg surface-2 transition ${isSaved ? "text-emerald-500 ring-1 ring-emerald-500" : "muted"}" title="Save">
                <svg class="w-4 h-4" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                </svg>
              </button>
              <button data-quick-pass="${escapeHtml(comp.id)}" class="p-1.5 rounded-lg surface-2 transition ${isPassed ? "text-rose-500 ring-1 ring-rose-500" : "muted"}" title="Pass">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>
          </div>
          <p class="text-xs mt-1 leading-snug line-clamp-2">${escapeHtml(comp.tagline)}</p>
          <div class="mt-2 flex flex-wrap gap-1">${miniChips}</div>
        </div>
      </div>
    `;
  }

  function wireListInteractions(container) {
    container.querySelectorAll("[data-row-id]").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        openDetail(row.dataset.rowId);
      });
    });
    container.querySelectorAll("[data-quick-save]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.quickSave;
        if (state.savedIds.includes(id)) {
          state.savedIds = state.savedIds.filter((x) => x !== id);
          showToast("Removed from Saved");
          saveState();
          renderAll();
        } else {
          recordDecision(id, "save");
        }
      });
    });
    container.querySelectorAll("[data-quick-pass]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.quickPass;
        if (state.passedIds.includes(id)) {
          state.passedIds = state.passedIds.filter((x) => x !== id);
          showToast("Removed from Passed");
          saveState();
          renderAll();
        } else {
          recordDecision(id, "pass");
        }
      });
    });
  }

  function renderList() {
    const items = getFilteredRanked(false);
    $("listCountText").textContent = `Showing ${items.length} ranked startups`;
    const container = $("listContainer");
    container.innerHTML = items.length
      ? items.map((it, idx) => renderListRow(it, idx + 1)).join("")
      : `<div class="surface rounded-2xl p-8 text-center text-sm muted">No startups match your current filters.</div>`;
    wireListInteractions(container);
  }

  function renderSaved() {
    const ids = savedSubView === "saved" ? state.savedIds : state.passedIds;
    $("savedSubTab").classList.toggle("active", savedSubView === "saved");
    $("passedSubTab").classList.toggle("active", savedSubView === "passed");
    $("savedSubTab").textContent = `Saved (${state.savedIds.length})`;
    $("passedSubTab").textContent = `Passed (${state.passedIds.length})`;

    const items = ids
      .map((id) => db.companies.find((c) => c.id === id))
      .filter(Boolean)
      .map((comp) => ({ comp, score: computeCombinedScore(comp) }))
      .sort((a, b) => b.score - a.score);

    const container = $("savedContainer");
    if (!items.length) {
      container.innerHTML = `<div class="surface rounded-2xl p-8 text-center text-sm muted">No ${savedSubView} startups yet. Swipe right on a card or tap ♥ in Top List!</div>`;
      return;
    }
    container.innerHTML = items.map((it, idx) => renderListRow(it, idx + 1)).join("");
    wireListInteractions(container);
  }

  function openSheet(id) {
    const el = $(id);
    el.classList.remove("hidden");
    requestAnimationFrame(() => el.classList.add("sheet-open"));
  }

  function closeSheet(id) {
    const el = $(id);
    el.classList.remove("sheet-open");
    setTimeout(() => el.classList.add("hidden"), 250);
  }

  function openDetail(compId) {
    const comp = db.companies.find((c) => c.id === compId);
    if (!comp) return;
    activeDetailId = compId;
    const combined = computeCombinedScore(comp);
    const tone = scoreTone(combined);

    $("detailScoreBadge").textContent = combined.toFixed(2);
    $("detailScoreBadge").style.backgroundColor = tone;
    $("detailName").textContent = comp.name;

    const allBars = db.parameters
      .map((p) => {
        const v = comp.scores[p.key] ?? 0;
        const checked = state.selectedParams.includes(p.key);
        return `
          <div class="space-y-1">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium ${checked ? "" : "muted"}">
                ${escapeHtml(p.label)} ${checked ? '<span class="text-[10px] font-bold text-indigo-500">●</span>' : ""}
              </span>
              <span class="font-bold tabular-nums" style="color:${p.color};">${v.toFixed(1)}</span>
            </div>
            <div class="score-bar-track">
              <div class="score-bar-fill" style="width:${Math.min(100, v * 10)}%; background:${p.color};"></div>
            </div>
          </div>
        `;
      })
      .join("");

    $("detailBody").innerHTML = `
      <div>
        <div class="flex flex-wrap gap-1.5 mb-2">
          <span class="px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${statusBadgeStyle(comp.funding_status)}">${escapeHtml(comp.funding_status)}</span>
          <span class="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold surface-2">${escapeHtml(comp.sector)} · ${escapeHtml(comp.sub_sector)}</span>
          <span class="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold surface-2">${escapeHtml(comp.location)}</span>
        </div>
        <p class="text-[15px] font-semibold leading-snug mb-2">${escapeHtml(comp.tagline)}</p>
        <p class="text-sm muted leading-relaxed">${escapeHtml(comp.summary)}</p>
      </div>

      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="surface-2 rounded-2xl p-3">
          <div class="text-[10px] uppercase tracking-wider muted font-semibold">Latest Round</div>
          <div class="font-bold mt-0.5">${escapeHtml(comp.last_round)}</div>
          <div class="muted mt-0.5">${escapeHtml(comp.last_round_date)}</div>
        </div>
        <div class="surface-2 rounded-2xl p-3">
          <div class="text-[10px] uppercase tracking-wider muted font-semibold">Total / Stage</div>
          <div class="font-bold mt-0.5">${escapeHtml(comp.total_funding)}</div>
          <div class="muted mt-0.5">${escapeHtml(comp.stage)} · Est. ${escapeHtml(comp.founded)}</div>
        </div>
      </div>

      <div class="space-y-2 text-xs leading-relaxed">
        <div class="rounded-2xl p-3" style="background: rgba(14,165,233,0.09); border: 1px solid rgba(14,165,233,0.22);">
          <div class="font-bold text-sky-600 dark:text-sky-400 mb-0.5">Empty Market & Gap</div>
          ${escapeHtml(comp.gap_analysis)}
        </div>
        <div class="rounded-2xl p-3" style="background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2);">
          <div class="font-bold text-rose-600 dark:text-rose-400 mb-0.5">Real Pain Point</div>
          ${escapeHtml(comp.pain_analysis)}
        </div>
        <div class="surface-2 rounded-2xl p-3">
          <div class="font-bold mb-0.5">Competition</div>
          <span class="muted">${escapeHtml(comp.competition_notes)}</span>
        </div>
        <div class="surface-2 rounded-2xl p-3">
          <div class="font-bold mb-0.5">Key Risks</div>
          <span class="muted">${escapeHtml(comp.risks)}</span>
        </div>
      </div>

      <div>
        <div class="text-xs font-bold uppercase tracking-wider muted mb-2">Investors</div>
        <div class="flex flex-wrap gap-1.5">
          ${(comp.investors || []).map((inv) => `<span class="px-2.5 py-1 rounded-full text-[11px] font-medium surface-2">${escapeHtml(inv)}</span>`).join("")}
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between mb-2">
          <div class="text-xs font-bold uppercase tracking-wider muted">All ${db.parameters.length} Parameters</div>
          <div class="text-[11px] muted">Avg all: <b>${comp.avg_all.toFixed(2)}</b> · ● = active</div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">${allBars}</div>
      </div>

      <div class="pt-1 pb-2 flex items-center justify-between gap-2">
        <div class="flex flex-wrap gap-1">
          ${(comp.tags || []).map((t) => `<span class="px-2 py-0.5 rounded-md text-[10px] font-semibold surface-2">#${escapeHtml(t)}</span>`).join("")}
        </div>
        <a href="${escapeHtml(comp.website)}" target="_blank" rel="noopener noreferrer"
          class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700">
          Website ↗
        </a>
      </div>
    `;

    openSheet("detailSheet");
  }

  function exportSaved(format) {
    const list = state.savedIds
      .map((id) => db.companies.find((c) => c.id === id))
      .filter(Boolean)
      .map((c) => ({ ...c, combined_score: computeCombinedScore(c) }))
      .sort((a, b) => b.combined_score - a.combined_score);

    if (!list.length) {
      showToast("Save some startups first!", "#f59e0b");
      return;
    }

    let content = "";
    let mime = "";
    let filename = "";

    if (format === "json") {
      content = JSON.stringify(
        {
          exported_at: new Date().toISOString(),
          selected_parameters: state.selectedParams,
          saved_startups: list,
        },
        null,
        2
      );
      mime = "application/json";
      filename = "venturescout-saved-2026.json";
    } else {
      const headers = [
        "name",
        "combined_score",
        "sector",
        "funding_status",
        "stage",
        "last_round",
        "total_funding",
        "location",
        "tagline",
        "website",
        ...db.parameters.map((p) => p.key),
      ];
      const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const rows = list.map((c) =>
        [
          c.name,
          c.combined_score,
          c.sector,
          c.funding_status,
          c.stage,
          c.last_round,
          c.total_funding,
          c.location,
          c.tagline,
          c.website,
          ...db.parameters.map((p) => c.scores[p.key] ?? ""),
        ]
          .map(csvCell)
          .join(",")
      );
      content = [headers.join(","), ...rows].join("\n");
      mime = "text/csv";
      filename = "venturescout-saved-2026.csv";
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${list.length} startups`, "#10b981");
  }

  function renderAll() {
    updateHeader();
    $("viewDeck").classList.toggle("hidden", currentView !== "deck");
    $("viewList").classList.toggle("hidden", currentView !== "list");
    $("viewSaved").classList.toggle("hidden", currentView !== "saved");

    document.querySelectorAll(".tab-btn").forEach((b) => {
      const active = b.dataset.view === currentView;
      b.classList.toggle("active", active);
      b.classList.toggle("muted", !active);
    });

    if (currentView === "deck") renderDeck();
    if (currentView === "list") renderList();
    if (currentView === "saved") renderSaved();
  }

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentView = btn.dataset.view;
        renderAll();
      });
    });

    $("openParamsBtn").addEventListener("click", () => {
      renderParamsSheet();
      openSheet("paramsSheet");
    });

    $("openFiltersBtn").addEventListener("click", () => {
      renderFiltersSheet();
      openSheet("filtersSheet");
    });

    document.querySelectorAll("[data-close]").forEach((el) => {
      el.addEventListener("click", () => closeSheet(el.dataset.close));
    });

    const quickBlrBtn = $("quickBlrSweBtn");
    if (quickBlrBtn) {
      quickBlrBtn.addEventListener("click", () => {
        const onlyBlr = state.selectedParams.length === 1 && state.selectedParams[0] === "blr_swe_accessible";
        if (onlyBlr) {
          state.selectedParams = db.parameters.filter((p) => p.default_checked).map((p) => p.key);
          showToast("Restored default parameters", "#4f46e5");
        } else {
          state.selectedParams = ["blr_swe_accessible"];
          showToast("Scoring strictly by BLR SWE Accessible", "#9333ea");
        }
        saveState();
        renderAll();
      });
    }

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.preset;
        state.selectedParams = PRESETS[key] ? [...PRESETS[key]] : db.parameters.map((p) => p.key);
        saveState();
        renderParamsSheet();
        renderAll();
        showToast(`Preset: ${btn.textContent}`, "#4f46e5");
      });
    });

    $("themeToggleBtn").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme();
      saveState();
    });

    $("searchInput").addEventListener("input", (e) => {
      state.filters.search = e.target.value;
      saveState();
      renderAll();
    });

    $("hideBenchmarksToggle").addEventListener("change", (e) => {
      state.filters.hideBenchmarks = e.target.checked;
      saveState();
      renderAll();
    });

    $("hideSwipedToggle").addEventListener("change", (e) => {
      state.filters.hideSwiped = e.target.checked;
      saveState();
      renderAll();
    });

    $("clearFiltersBtn").addEventListener("click", () => {
      state.filters = {
        search: "",
        status: "All",
        sector: "All",
        region: "All",
        hideBenchmarks: false,
        hideSwiped: true,
      };
      saveState();
      renderFiltersSheet();
      renderAll();
    });

    const resetSwipes = () => {
      state.savedIds = [];
      state.passedIds = [];
      state.history = [];
      saveState();
      renderAll();
      showToast("Swipes reset", "#6366f1");
    };

    $("resetSwipesBtn").addEventListener("click", resetSwipes);
    $("emptyResetBtn").addEventListener("click", resetSwipes);
    $("emptyToSavedBtn").addEventListener("click", () => {
      currentView = "saved";
      renderAll();
    });

    $("btnPass").addEventListener("click", () => triggerTopSwipe("pass"));
    $("btnSave").addEventListener("click", () => triggerTopSwipe("save"));
    $("btnUndo").addEventListener("click", undoLastSwipe);
    $("btnInfo").addEventListener("click", () => {
      const topCard = $("deckContainer").lastElementChild;
      if (topCard?.dataset.id) openDetail(topCard.dataset.id);
    });

    $("detailPassBtn").addEventListener("click", () => {
      if (!activeDetailId) return;
      closeSheet("detailSheet");
      recordDecision(activeDetailId, "pass");
    });

    $("detailSaveBtn").addEventListener("click", () => {
      if (!activeDetailId) return;
      closeSheet("detailSheet");
      recordDecision(activeDetailId, "save");
    });

    $("savedSubTab").addEventListener("click", () => {
      savedSubView = "saved";
      renderSaved();
    });
    $("passedSubTab").addEventListener("click", () => {
      savedSubView = "passed";
      renderSaved();
    });

    $("exportJsonBtn").addEventListener("click", () => exportSaved("json"));
    $("exportCsvBtn").addEventListener("click", () => exportSaved("csv"));

    // Keyboard shortcuts on desktop
    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (currentView !== "deck") return;
      if (!$("detailSheet").classList.contains("hidden")) {
        if (e.key === "Escape") closeSheet("detailSheet");
        return;
      }
      if (e.key === "ArrowRight") triggerTopSwipe("save");
      if (e.key === "ArrowLeft") triggerTopSwipe("pass");
      if (e.key === "z" || e.key === "Z") undoLastSwipe();
      if (e.key === "ArrowUp") {
        const topCard = $("deckContainer").lastElementChild;
        if (topCard?.dataset.id) openDetail(topCard.dataset.id);
      }
    });
  }

  async function init() {
    applyTheme();
    try {
      const res = await fetch("data/startups_db.json?v=4", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      db = await res.json();
      paramMap = Object.fromEntries(db.parameters.map((p) => [p.key, p]));
      if (!state.selectedParams) {
        state.selectedParams = db.parameters.filter((p) => p.default_checked).map((p) => p.key);
        saveState();
      }
      bindEvents();
      renderAll();
    } catch (err) {
      $("deckContainer").innerHTML = `
        <div class="surface rounded-3xl p-6 text-center text-sm">
          <p class="font-bold text-rose-500 mb-1">Could not load database</p>
          <p class="muted">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  init();
})();
