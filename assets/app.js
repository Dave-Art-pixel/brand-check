(function () {
  "use strict";

  const data = window.BRAND_INDEX;
  const resultsList = document.getElementById("resultsList");
  const resultsSummary = document.getElementById("resultsSummary");
  const pagination = document.getElementById("pagination");
  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const clearBtn = document.getElementById("clearBtn");
  const yearFilter = document.getElementById("yearFilter");
  const sortSelect = document.getElementById("sortSelect");
  const exportBtn = document.getElementById("exportBtn");

  if (!data || !Array.isArray(data.records)) {
    if (resultsList) {
      resultsList.innerHTML =
        '<div class="no-results"><h2>数据未加载</h2><p>找不到品牌索引数据，请确认 data/brand_index.js 与页面放在同一目录结构中。</p></div>';
    }
    return;
  }

  const meta = data.meta || {};
  const records = data.records;
  const GROUP_PAGE_SIZE = 20;
  const RECORD_PAGE_SIZE = 40;

  const state = {
    query: "",
    terms: [],
    normTerms: [],
    year: "all",
    sort: "relevance",
    mode: "group",
    page: 1,
    matched: [],
    totalBrands: 0,
    cards: [],
    totalPages: 1,
    expanded: new Set(),
    composing: false,
  };

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeText(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s\u3000]+/g, "")
      .replace(/[“”"'‘’《》〈〉「」『』（）()·•\-—–－_:：，,。.、;；\/\\|]/g, "");
  }

  function numberFormat(value) {
    return Number(value || 0).toLocaleString("zh-CN");
  }

  function debounce(fn, wait) {
    let timer = null;
    return function () {
      const args = arguments;
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        fn.apply(null, args);
      }, wait);
    };
  }

  function categoryTone(category) {
    const c = category || "";
    if (c.indexOf("酒饮") === 0) return "wine";
    if (c.indexOf("饮品") === 0) return "drink";
    if (c.indexOf("食品") === 0 || c.indexOf("餐饮") === 0) return "food";
    if (c.indexOf("文创") === 0) return "culture";
    if (c.indexOf("科技") === 0 || c.indexOf("产业") === 0) return "tech";
    if (c.indexOf("医疗") === 0 || c.indexOf("大健康") === 0) return "health";
    if (c.indexOf("农业") === 0) return "agri";
    if (c.indexOf("美妆") === 0) return "beauty";
    if (c.indexOf("服务") === 0 || c.indexOf("社会") === 0 || c.indexOf("文旅") === 0) return "service";
    return "other";
  }

  function highlight(value, terms) {
    const safe = escapeHtml(value);
    if (!terms || !terms.length) return safe;
    const patterns = terms
      .filter(Boolean)
      .map(function (term) {
        return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .filter(Boolean)
      .sort(function (a, b) {
        return b.length - a.length;
      });
    if (!patterns.length) return safe;
    try {
      return safe.replace(new RegExp("(" + patterns.join("|") + ")", "gi"), "<mark>$1</mark>");
    } catch (error) {
      return safe;
    }
  }

  function mostCommon(values) {
    const counts = new Map();
    values.forEach(function (value) {
      counts.set(value, (counts.get(value) || 0) + 1);
    });
    let best = values[0] || "";
    let bestCount = -1;
    counts.forEach(function (count, value) {
      if (count > bestCount || (count === bestCount && value.length < best.length)) {
        best = value;
        bestCount = count;
      }
    });
    return best;
  }

  function safeFileName(value) {
    return String(value || "全部")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "")
      .slice(0, 38) || "全部";
  }

  function scrollToResults() {
    const section = document.getElementById("resultsSection");
    if (!section) return;
    const rect = section.getBoundingClientRect();
    if (rect.top < 0 || rect.top > window.innerHeight * 0.8) {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function getQueryTerms(raw) {
    return String(raw || "")
      .trim()
      .split(/\s+/)
      .map(function (item) {
        return item.trim();
      })
      .filter(Boolean);
  }

  // -----------------------------------------------------------------------
  // Prepare data
  // -----------------------------------------------------------------------
  records.forEach(function (record) {
    record._brand = normalizeText(record.brand);
    record._title = normalizeText(record.title);
    record._desc = normalizeText(record.description);
    record._school = normalizeText(record.school);
    record._category = normalizeText(record.category);
    record._year = String(record.year);
    record._search = normalizeText(
      [record.brand, record.description, record.title, record.school, record.year, record.category].join(" ")
    );
    record._score = 0;
  });

  // Fill dynamic numbers in the static hero/header.
  const statRecords = document.getElementById("statRecords");
  const statSchools = document.getElementById("statSchools");
  const statBrands = document.getElementById("statBrands");
  const yearAllCount = document.getElementById("yearAllCount");
  const indexNumber = document.querySelector(".index-card-number");
  if (statRecords) statRecords.textContent = numberFormat(meta.totalRecords);
  if (statSchools) statSchools.textContent = numberFormat(meta.totalSchools);
  if (statBrands) statBrands.textContent = numberFormat(meta.totalBrands);
  if (yearAllCount) yearAllCount.textContent = numberFormat(meta.totalRecords);
  if (indexNumber) indexNumber.textContent = String(meta.totalRecords || "").padStart(5, "0").replace(/^(\d{2})/, "$1,");

  const yearCounts = { all: records.length };
  records.forEach(function (record) {
    yearCounts[record.year] = (yearCounts[record.year] || 0) + 1;
  });
  Array.from(yearFilter.querySelectorAll(".year-chip")).forEach(function (button) {
    const year = button.getAttribute("data-year");
    const count = year === "all" ? records.length : yearCounts[year] || 0;
    const countNode = button.querySelector("span");
    if (countNode) countNode.textContent = numberFormat(count);
  });

  // -----------------------------------------------------------------------
  // Search / sorting
  // -----------------------------------------------------------------------
  function scoreRecord(record) {
    const q = normalizeText(state.query);
    let score = 0;

    if (q) {
      if (record._brand === q) score += 1200;
      else if (record._brand.indexOf(q) === 0) score += 760;
      else if (record._brand.indexOf(q) !== -1) score += 520;

      if (record._title.indexOf(q) !== -1) score += 210;
      if (record._desc.indexOf(q) !== -1) score += 185;
      if (record._category.indexOf(q) !== -1) score += 100;
      if (record._school.indexOf(q) !== -1) score += 85;
      if (record._year === q) score += 65;
    }

    state.normTerms.forEach(function (term) {
      if (record._brand.indexOf(term) !== -1) score += 48;
      if (record._desc.indexOf(term) !== -1) score += 30;
      if (record._title.indexOf(term) !== -1) score += 22;
      if (record._school.indexOf(term) !== -1) score += 16;
      if (record._category.indexOf(term) !== -1) score += 12;
    });

    return score;
  }

  function applyYearToMatch(record) {
    return state.year === "all" || String(record.year) === state.year;
  }

  function calculateMatches() {
    if (!state.normTerms.length) {
      state.matched = [];
      return;
    }
    state.matched = records.filter(function (record) {
      if (!applyYearToMatch(record)) return false;
      return state.normTerms.every(function (term) {
        return record._search.indexOf(term) !== -1;
      });
    });
    state.matched.forEach(function (record) {
      record._score = scoreRecord(record);
    });
  }

  function recordSort(a, b) {
    if (state.sort === "yearDesc") {
      return (
        b.year - a.year ||
        b._score - a._score ||
        a.school.localeCompare(b.school, "zh-CN") ||
        a.brand.localeCompare(b.brand, "zh-CN")
      );
    }
    if (state.sort === "yearAsc") {
      return (
        a.year - b.year ||
        b._score - a._score ||
        a.school.localeCompare(b.school, "zh-CN") ||
        a.brand.localeCompare(b.brand, "zh-CN")
      );
    }
    if (state.sort === "school") {
      return (
        a.school.localeCompare(b.school, "zh-CN") ||
        b.year - a.year ||
        b._score - a._score ||
        a.brand.localeCompare(b.brand, "zh-CN")
      );
    }
    return (
      b._score - a._score ||
      b.year - a.year ||
      a.brand.localeCompare(b.brand, "zh-CN") ||
      a.school.localeCompare(b.school, "zh-CN")
    );
  }

  function cardSort(a, b) {
    if (state.sort === "yearDesc") {
      return b.year - a.year || b.score - a.score || a.brand.localeCompare(b.brand, "zh-CN");
    }
    if (state.sort === "yearAsc") {
      return a.year - b.year || b.score - a.score || a.brand.localeCompare(b.brand, "zh-CN");
    }
    if (state.sort === "school") {
      return a.brand.localeCompare(b.brand, "zh-CN") || b.year - a.year || b.score - a.score;
    }
    return b.score - a.score || b.year - a.year || a.brand.localeCompare(b.brand, "zh-CN");
  }

  function buildCards() {
    if (!state.matched.length) {
      state.cards = [];
      state.totalBrands = 0;
      state.totalPages = 1;
      return;
    }

    state.totalBrands = new Set(state.matched.map(function (record) {
      return record.brandKey;
    })).size;

    if (state.mode === "record") {
      state.cards = state.matched.slice().sort(recordSort).map(function (record) {
        return {
          uid: "r:" + record.id,
          brandKey: record.brandKey,
          brand: record.brand,
          category: record.category,
          description: record.description,
          records: [record],
          brandCount: record.brandCount,
          score: record._score,
          year: record.year,
          matchedCount: 1,
        };
      });
      return;
    }

    const groups = new Map();
    state.matched.forEach(function (record) {
      let group = groups.get(record.brandKey);
      if (!group) {
        group = {
          uid: "g:" + record.brandKey,
          brandKey: record.brandKey,
          brand: record.brand,
          category: record.category,
          description: record.description,
          records: [],
          brandCount: record.brandCount,
          score: record._score,
          year: record.year,
          matchedCount: 0,
        };
        groups.set(record.brandKey, group);
      }
      group.records.push(record);
      group.brandCount = Math.max(group.brandCount, record.brandCount);
      group.score = Math.max(group.score, record._score);
      group.year = Math.max(group.year, record.year);
      group.matchedCount += 1;
    });

    const cards = Array.from(groups.values());
    cards.forEach(function (card) {
      card.records.sort(recordSort);
      card.brand = mostCommon(card.records.map(function (record) { return record.brand; }));
      card.category = mostCommon(card.records.map(function (record) { return record.category; }));
      card.description = mostCommon(card.records.map(function (record) { return record.description; }));
    });
    state.cards = cards.sort(cardSort);
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  function renderSummary() {
    if (!state.query) {
      resultsSummary.innerHTML =
        "共收录 <strong>" + numberFormat(records.length) + "</strong> 条作品，输入关键词开始检索";
      return;
    }
    if (!state.normTerms.length) {
      resultsSummary.innerHTML = "输入品牌、产品、学校或年份关键词开始检索";
      return;
    }
    if (!state.matched.length) {
      resultsSummary.innerHTML =
        "没有找到与 <span class=\"summary-query\">“" +
        escapeHtml(state.query) +
        "”</span> 匹配的记录";
      return;
    }

    const context =
      " · 关键词 <span class=\"summary-query\">“" + escapeHtml(state.query) + "”</span>" +
      (state.year !== "all" ? " · 年份 " + escapeHtml(state.year) : "");

    if (state.mode === "group") {
      resultsSummary.innerHTML =
        "找到 <strong>" + numberFormat(state.totalBrands) + "</strong> 个品牌，涉及 <strong>" +
        numberFormat(state.matched.length) + "</strong> 条作品" + context;
    } else {
      resultsSummary.innerHTML =
        "找到 <strong>" + numberFormat(state.matched.length) + "</strong> 条作品，涉及 <strong>" +
        numberFormat(state.totalBrands) + "</strong> 个品牌" + context;
    }
  }

  function renderCard(card) {
    const showAll = state.expanded.has(card.uid);
    const visibleClass = card.records.length > 3 && !showAll ? " is-collapsed" : "";
    const countText =
      state.mode === "group"
        ? card.brandCount > card.records.length
          ? "名单共 " + card.brandCount + " 条"
          : card.records.length + " 条记录"
        : card.brandCount > 1
          ? "同名 " + card.brandCount + " 条"
          : "1 条记录";

    const normalizedQuery = normalizeText(state.query);
    const brandMatchesQuery =
      normalizedQuery &&
      card.records.some(function (record) {
        return record._brand.indexOf(normalizedQuery) !== -1;
      });
    const descriptionMatchesQuery =
      normalizedQuery &&
      card.records.some(function (record) {
        return record._desc.indexOf(normalizedQuery) !== -1;
      });
    const descriptionMatchPill =
      descriptionMatchesQuery && !brandMatchesQuery
        ? '<span class="match-pill">简介命中</span>'
        : "";

    const occurrences = card.records
      .map(function (record) {
        return (
          '<li class="occ-item">' +
          '<span class="occ-year">' + escapeHtml(record.year) + "</span>" +
          '<div class="occ-content">' +
          '<span class="occ-school">' + highlight(record.school, state.terms) + "</span>" +
          '<span class="occ-sep" aria-hidden="true">·</span>' +
          '<span class="occ-work">' + highlight(record.title, state.terms) + "</span>" +
          "</div></li>"
        );
      })
      .join("");

    const moreButton =
      card.records.length > 3
        ? '<button type="button" class="more-btn' +
          (showAll ? " is-open" : "") +
          '" data-more="' +
          escapeHtml(card.uid) +
          '" aria-expanded="' +
          (showAll ? "true" : "false") +
          '">' +
          (showAll ? "收起记录" : "展开其余 " + (card.records.length - 3) + " 条") +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"></path></svg>' +
          "</button>"
        : "";

    return (
      '<article class="brand-card">' +
      '<div class="brand-main">' +
      '<div class="brand-identity">' +
      '<h2 class="brand-name">' + highlight(card.brand, state.terms) + "</h2>" +
      '<div class="brand-meta">' +
      '<span class="category-pill" data-tone="' + categoryTone(card.category) + '">' +
      escapeHtml(card.category) +
      "</span>" +
      descriptionMatchPill +
      '<span class="count-pill">' + escapeHtml(countText) + "</span>" +
      "</div>" +
      "</div>" +
      '<div class="brand-description">' +
      '<span class="description-label">品牌简介</span>' +
      "<p>" + highlight(card.description, state.terms) + "</p>" +
      "</div>" +
      "</div>" +
      '<div class="occurrences">' +
      '<div class="occurrences-head"><span>名单记录</span><span>年份 · 学校 · 作品</span></div>' +
      '<ul class="occ-list' + visibleClass + '">' + occurrences + "</ul>" +
      moreButton +
      "</div>" +
      "</article>"
    );
  }

  function pageNumbers(current, total) {
    if (total <= 7) {
      return Array.from({ length: total }, function (_, index) { return index + 1; });
    }
    const pages = [1, total, current - 1, current, current + 1].filter(function (page) {
      return page >= 1 && page <= total;
    });
    const unique = Array.from(new Set(pages)).sort(function (a, b) { return a - b; });
    const result = [];
    unique.forEach(function (page, index) {
      if (index > 0 && page - unique[index - 1] > 1) result.push("...");
      result.push(page);
    });
    return result;
  }

  function renderPagination() {
    const cardCount = state.cards.length;
    const pageSize = state.mode === "group" ? GROUP_PAGE_SIZE : RECORD_PAGE_SIZE;
    state.totalPages = Math.max(1, Math.ceil(cardCount / pageSize));

    if (!cardCount) {
      pagination.innerHTML = "";
      return;
    }

    if (state.totalPages <= 1) {
      pagination.innerHTML = "";
      return;
    }

    const pages = pageNumbers(state.page, state.totalPages);
    let html =
      '<button type="button" class="page-btn" data-page="' +
      (state.page - 1) +
      '"' +
      (state.page === 1 ? " disabled" : "") +
      ' aria-label="上一页">←</button>';

    pages.forEach(function (page) {
      if (page === "...") {
        html += '<span class="page-ellipsis">…</span>';
        return;
      }
      html +=
        '<button type="button" class="page-btn' +
        (page === state.page ? " is-active" : "") +
        '" data-page="' +
        page +
        '"' +
        (page === state.page ? ' aria-current="page"' : "") +
        ">" +
        page +
        "</button>";
    });

    html +=
      '<button type="button" class="page-btn" data-page="' +
      (state.page + 1) +
      '"' +
      (state.page === state.totalPages ? " disabled" : "") +
      ' aria-label="下一页">→</button>';

    const unit = state.mode === "group" ? "个品牌" : "条记录";
    html +=
      '<div class="page-info">第 ' +
      state.page +
      " / " +
      state.totalPages +
      " 页 · 每页 " +
      pageSize +
      " " +
      unit +
      "</div>";

    pagination.innerHTML = html;
  }

  function renderPage() {
    const pageSize = state.mode === "group" ? GROUP_PAGE_SIZE : RECORD_PAGE_SIZE;
    state.totalPages = Math.max(1, Math.ceil(state.cards.length / pageSize));
    if (state.page > state.totalPages) state.page = state.totalPages;

    const start = (state.page - 1) * pageSize;
    const cards = state.cards.slice(start, start + pageSize);
    resultsList.innerHTML = cards.map(renderCard).join("");
    renderPagination();
  }

  function renderEmptyState() {
    resultsSummary.innerHTML =
      "共收录 <strong>" + numberFormat(records.length) + "</strong> 条作品，输入关键词开始检索";
    exportBtn.hidden = true;
    pagination.innerHTML = "";
    resultsList.innerHTML =
      '<div class="empty-state">' +
      '<div class="empty-mark">查</div>' +
      "<h2>输入关键词，开始查重</h2>" +
      "<p>品牌名、产品名、学校、年份都可以搜。比如输入“米酒”，也会匹配简介中写有“米酒”的冰酒酿、醪糟、甜酒品牌。</p>" +
      '<div class="empty-actions">' +
      '<button type="button" class="empty-action" data-query="米酒">米酒</button>' +
      '<button type="button" class="empty-action" data-query="茶">茶</button>' +
      '<button type="button" class="empty-action" data-query="宠物">宠物</button>' +
      '<button type="button" class="empty-action" data-query="非遗">非遗</button>' +
      "</div>" +
      "</div>";
  }

  function renderNoResults() {
    exportBtn.hidden = true;
    pagination.innerHTML = "";
    resultsList.innerHTML =
      '<div class="no-results">' +
      '<div class="empty-mark">?</div>' +
      "<h2>没有找到相关记录</h2>" +
      "<p>可以尝试缩短关键词，或换一个同义说法。例如：“米酒”也可以试试“酒酿”“醪糟”；“茶叶”也可以试试“茶”。</p>" +
      '<div class="empty-actions">' +
      '<button type="button" class="empty-action" data-query="酒酿">酒酿</button>' +
      '<button type="button" class="empty-action" data-query="米酒">米酒</button>' +
      '<button type="button" class="empty-action" data-query="茶">茶</button>' +
      "</div>" +
      "</div>";
  }

  function renderResults(options) {
    const opts = options || {};
    if (!state.query || !state.normTerms.length) {
      renderEmptyState();
      return;
    }
    renderSummary();
    if (!state.matched.length) {
      renderNoResults();
      return;
    }
    exportBtn.hidden = false;
    renderPage();
    if (opts.scroll) scrollToResults();
  }

  // -----------------------------------------------------------------------
  // Search lifecycle
  // -----------------------------------------------------------------------
  function syncUrl() {
    try {
      const params = new URLSearchParams();
      if (state.query) params.set("q", state.query);
      if (state.year !== "all") params.set("year", state.year);
      if (state.sort !== "relevance") params.set("sort", state.sort);
      if (state.mode !== "group") params.set("mode", state.mode);
      const query = params.toString();
      history.replaceState(null, "", location.pathname + (query ? "?" + query : ""));
    } catch (error) {
      // file:// pages in some browsers restrict history updates; the search
      // itself does not depend on this.
    }
  }

  function runSearch(options) {
    const opts = options || {};
    state.query = searchInput.value.trim();
    state.terms = getQueryTerms(state.query);
    state.normTerms = state.terms.map(normalizeText).filter(Boolean);
    state.page = 1;
    state.expanded.clear();
    clearBtn.hidden = !state.query;
    calculateMatches();
    buildCards();
    syncUrl();
    renderResults(opts);
  }

  function updateLiveSearch() {
    const next = searchInput.value.trim();
    if (next === state.query) return;
    runSearch({ scroll: false });
  }

  const debouncedSearch = debounce(updateLiveSearch, 180);

  function setYear(year) {
    state.year = String(year);
    Array.from(yearFilter.querySelectorAll(".year-chip")).forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-year") === state.year);
    });
    state.page = 1;
    state.expanded.clear();
    if (state.query) {
      calculateMatches();
      buildCards();
      syncUrl();
      renderResults();
    } else {
      renderEmptyState();
    }
  }

  function setMode(mode) {
    state.mode = mode;
    state.page = 1;
    state.expanded.clear();
    document.querySelectorAll(".mode-btn").forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-mode") === mode);
    });
    buildCards();
    renderResults();
    syncUrl();
  }

  function setSort(sort) {
    state.sort = sort;
    state.page = 1;
    state.expanded.clear();
    buildCards();
    renderResults();
    syncUrl();
  }

  function exportCsv() {
    if (!state.matched.length) return;
    const rows = [
      ["序号", "学校名称", "参赛年份", "品牌/项目", "品牌简介", "分类", "参赛作品名称"],
    ];
    state.matched.forEach(function (record, index) {
      rows.push([
        index + 1,
        record.school,
        record.year,
        record.brand,
        record.description,
        record.category,
        record.title,
      ]);
    });
    const csv = "\uFEFF" + rows
      .map(function (row) {
        return row
          .map(function (cell) {
            const value = String(cell ?? "");
            return '"' + value.replace(/"/g, '""') + '"';
          })
          .join(",");
      })
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      "查重检索结果_" +
      safeFileName(state.query) +
      (state.year !== "all" ? "_" + state.year : "") +
      ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  // -----------------------------------------------------------------------
  // Events
  // -----------------------------------------------------------------------
  searchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    runSearch({ scroll: true });
  });

  searchInput.addEventListener("input", function () {
    clearBtn.hidden = !searchInput.value;
    if (!state.composing) debouncedSearch();
  });

  searchInput.addEventListener("search", function () {
    runSearch({ scroll: true });
  });

  searchInput.addEventListener("compositionstart", function () {
    state.composing = true;
  });

  searchInput.addEventListener("compositionend", function () {
    state.composing = false;
    debouncedSearch();
  });

  clearBtn.addEventListener("click", function () {
    searchInput.value = "";
    clearBtn.hidden = true;
    searchInput.focus();
    runSearch({ scroll: false });
  });

  document.querySelectorAll(".quick-chip").forEach(function (button) {
    button.addEventListener("click", function () {
      searchInput.value = button.getAttribute("data-query") || "";
      clearBtn.hidden = !searchInput.value;
      runSearch({ scroll: true });
    });
  });

  resultsList.addEventListener("click", function (event) {
    const target = event.target.closest("[data-query]");
    if (target) {
      searchInput.value = target.getAttribute("data-query") || "";
      clearBtn.hidden = !searchInput.value;
      runSearch({ scroll: true });
      return;
    }

    const more = event.target.closest("[data-more]");
    if (more) {
      const uid = more.getAttribute("data-more");
      if (state.expanded.has(uid)) state.expanded.delete(uid);
      else state.expanded.add(uid);
      renderPage();
      try {
        const next = resultsList.querySelector('[data-more="' + uid.replace(/"/g, '\\"') + '"]');
        if (next) next.focus();
      } catch (error) {
        // The button is still usable; focus restoration is only a convenience.
      }
    }
  });

  yearFilter.addEventListener("click", function (event) {
    const button = event.target.closest(".year-chip");
    if (button) setYear(button.getAttribute("data-year"));
  });

  sortSelect.addEventListener("change", function () {
    setSort(sortSelect.value);
  });

  document.querySelectorAll(".mode-btn").forEach(function (button) {
    button.addEventListener("click", function () {
      setMode(button.getAttribute("data-mode"));
    });
  });

  pagination.addEventListener("click", function (event) {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    const page = Number(button.getAttribute("data-page"));
    if (!Number.isFinite(page) || page < 1 || page > state.totalPages || page === state.page) return;
    state.page = page;
    renderPage();
    scrollToResults();
  });

  exportBtn.addEventListener("click", exportCsv);

  // -----------------------------------------------------------------------
  // Initial state from URL
  // -----------------------------------------------------------------------
  const initial = new URLSearchParams(location.search);
  const initialQuery = initial.get("q") || "";
  const initialYear = initial.get("year") || "all";
  const initialSort = initial.get("sort") || "relevance";
  const initialMode = initial.get("mode") || "group";

  if (["all", "2024", "2025", "2026"].includes(initialYear)) state.year = initialYear;
  if (["relevance", "yearDesc", "yearAsc", "school"].includes(initialSort)) state.sort = initialSort;
  if (["group", "record"].includes(initialMode)) state.mode = initialMode;

  searchInput.value = initialQuery;
  clearBtn.hidden = !initialQuery;
  sortSelect.value = state.sort;
  Array.from(yearFilter.querySelectorAll(".year-chip")).forEach(function (button) {
    button.classList.toggle("is-active", button.getAttribute("data-year") === state.year);
  });
  document.querySelectorAll(".mode-btn").forEach(function (button) {
    button.classList.toggle("is-active", button.getAttribute("data-mode") === state.mode);
  });

  if (initialQuery.trim()) {
    runSearch({ scroll: false });
  } else {
    renderEmptyState();
  }
})();
