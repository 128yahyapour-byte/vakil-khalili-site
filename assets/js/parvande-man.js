/* پرونده‌ی من — هرچه کاربر در حافظه‌ی محلی مرورگر ذخیره کرده یک‌جا نشان می‌دهد:
   صفحه‌های ذخیره‌شده برای بعد، یادداشت‌های شخصی و تیک‌های چک‌لیست مدارک.
   کلیدها با صفحه‌های «ذخیره برای بعد»، «یادداشت من» و چک‌لیست مسیر پرونده یکی است:
   vk-saved-page:<id>، vk-note-page:<id> و vk-masir:checklist:<categoryId>.
   هیچ داده‌ای از این صفحه به جایی ارسال نمی‌شود. */
(function () {
  "use strict";

  var doc = document;
  if (!doc.getElementById("pm-card-saved")) return;

  var SAVED_PREFIX = "vk-saved-page:";
  var NOTE_PREFIX = "vk-note-page:";
  var CHK_PREFIX = "vk-masir:checklist:";
  var ID_PATTERN = /^(?:vakil-[^\/]+\.html|ghanoon\/[^\/]+\.html)$/;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var savedList = doc.getElementById("pm-saved-list");
  var savedEmpty = doc.getElementById("pm-saved-empty");
  var savedCount = doc.getElementById("pm-count-saved");
  var notesList = doc.getElementById("pm-notes-list");
  var notesEmpty = doc.getElementById("pm-notes-empty");
  var notesCount = doc.getElementById("pm-count-notes");
  var checksList = doc.getElementById("pm-checks-list");
  var checksEmpty = doc.getElementById("pm-checks-empty");
  var checksCount = doc.getElementById("pm-count-checks");
  var storageNote = doc.getElementById("pm-storage-note");
  var emptyBanner = doc.getElementById("pm-empty-banner");
  var statusBox = doc.getElementById("pm-status");
  var printBtn = doc.getElementById("pm-print-btn");
  var clearBtn = doc.getElementById("pm-clear-btn");
  var savedCard = doc.getElementById("pm-card-saved");
  var notesCard = doc.getElementById("pm-card-notes");
  var checksCard = doc.getElementById("pm-card-checks");

  var titleIndex = null; /* نشانی → {title, typeLabel} از فهرست جستجو */
  var stored = { savedIds: [], noteIds: [], checks: [] };

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function faNum(value) {
    return String(value == null ? "" : value).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function probeStorage() {
    try {
      var key = CHK_PREFIX + "__test__";
      window.localStorage.setItem(key, "1");
      window.localStorage.removeItem(key);
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  var store = probeStorage();

  function keysWithPrefix(prefix) {
    if (!store) return [];
    var out = [];
    try {
      for (var i = 0; i < store.length; i += 1) {
        var key = store.key(i);
        if (key && key.indexOf(prefix) === 0) out.push(key.slice(prefix.length));
      }
    } catch (error) {
      return [];
    }
    return out;
  }

  function clearKeysWithPrefix(prefix) {
    if (!store) return 0;
    var keys = [];
    try {
      for (var i = 0; i < store.length; i += 1) {
        var key = store.key(i);
        if (key && key.indexOf(prefix) === 0) keys.push(key);
      }
    } catch (error) {
      return 0;
    }
    keys.forEach(function (key) {
      try {
        store.removeItem(key);
      } catch (error) {
        /* حذف ناموفق بی‌صدا نادیده گرفته می‌شود */
      }
    });
    return keys.length;
  }

  function metaFor(id) {
    if (titleIndex && titleIndex[id]) return titleIndex[id];
    return null;
  }

  function fallbackTitle(id) {
    var name = String(id || "").split("/").pop() || id;
    return name.replace(/\.html$/, "").replace(/-/g, " ");
  }

  /* ---------- فهرست جستجو: عنوان صفحه‌ها (فقط وقتی چیزی برای نمایش هست) ---------- */

  function loadTitleIndex(done) {
    if (titleIndex) {
      done();
      return;
    }
    var script = doc.createElement("script");
    script.src = "assets/js/search-index.js";
    script.async = true;
    script.onload = function () {
      var index = window.VK_SEARCH_INDEX || {};
      var items = Array.isArray(index.items) ? index.items : [];
      titleIndex = {};
      items.forEach(function (item) {
        if (item && item.url && item.title) {
          titleIndex[item.url] = { title: item.title, typeLabel: item.typeLabel || "" };
        }
      });
      done();
    };
    script.onerror = function () {
      done();
    };
    doc.head.appendChild(script);
  }

  function pageItem(id, withNote) {
    var li = el("li", "vk-pm__item");
    var meta = metaFor(id);
    var head = el("div", "vk-pm__item-head");
    var link = doc.createElement("a");
    link.href = id;
    link.textContent = meta && meta.title ? meta.title : fallbackTitle(id);
    head.appendChild(link);
    var label = meta && meta.typeLabel ? meta.typeLabel : (/^ghanoon\//.test(id) ? "ماده‌ی قانونی" : "راهنمای پرونده");
    head.appendChild(el("span", "vk-pm__badge--type", label));
    li.appendChild(head);
    if (withNote) {
      li.appendChild(el("p", "vk-pm__note", withNote));
    }
    return li;
  }

  function setStatus(message, isError) {
    if (!statusBox) return;
    statusBox.textContent = message || "";
    statusBox.hidden = !message;
    statusBox.classList.toggle("is-error", !!isError);
  }

  /* ---------- صفحه‌های ذخیره‌شده ---------- */

  function renderSaved() {
    savedList.innerHTML = "";
    if (!stored.savedIds.length) {
      savedEmpty.hidden = false;
      savedCount.textContent = "۰ مورد";
      return;
    }
    savedEmpty.hidden = true;
    savedCount.textContent = faNum(stored.savedIds.length) + " مورد";
    stored.savedIds.forEach(function (id) {
      savedList.appendChild(pageItem(id, ""));
    });
  }

  /* ---------- یادداشت‌های من ---------- */

  function readNote(id) {
    if (!store) return "";
    try {
      return String(store.getItem(NOTE_PREFIX + id) || "").trim();
    } catch (error) {
      return "";
    }
  }

  function renderNotes() {
    notesList.innerHTML = "";
    var rows = [];
    stored.noteIds.forEach(function (id) {
      var note = readNote(id);
      if (note) rows.push({ id: id, note: note });
    });
    if (!rows.length) {
      notesEmpty.hidden = false;
      notesCount.textContent = "۰ مورد";
      return;
    }
    notesEmpty.hidden = true;
    notesCount.textContent = faNum(rows.length) + " مورد";
    rows.forEach(function (row) {
      notesList.appendChild(pageItem(row.id, row.note));
    });
  }

  /* ---------- چک‌لیست مدارک ---------- */

  function readChecks(categoryId, count) {
    if (!store) return [];
    var raw = null;
    try {
      raw = store.getItem(CHK_PREFIX + categoryId);
    } catch (error) {
      return [];
    }
    if (!raw) return [];
    var list = [];
    try {
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      for (var i = 0; i < parsed.length; i += 1) {
        var index = Number(parsed[i]);
        if (isFinite(index) && Math.floor(index) === index && index >= 0 && index < count && list.indexOf(index) === -1) {
          list.push(index);
        }
      }
    } catch (error) {
      return [];
    }
    return list;
  }

  function renderChecks() {
    checksList.innerHTML = "";
    var categories = (window.VK_MASIR && Array.isArray(window.VK_MASIR.categories)) ? window.VK_MASIR.categories : [];
    var totalChecked = 0;
    var totalDocs = 0;
    var blocks = [];

    categories.forEach(function (category) {
      var documents = Array.isArray(category.documents) ? category.documents : [];
      if (!documents.length) return;
      totalDocs += documents.length;
      var checked = readChecks(category.id, documents.length);
      if (!checked.length) return;
      totalChecked += checked.length;
      blocks.push({ category: category, documents: documents, checked: checked });
    });

    checksCount.textContent = faNum(totalChecked) + " از " + faNum(totalDocs) + " مدرک آماده";
    if (!blocks.length) {
      checksEmpty.hidden = false;
      return;
    }
    checksEmpty.hidden = true;

    blocks.forEach(function (block) {
      var box = el("section", "vk-pm__check-group");
      var head = el("div", "vk-pm__item-head");
      var link = doc.createElement("a");
      link.href = "masir-parvande.html";
      link.textContent = block.category.title || block.category.label || block.category.id;
      head.appendChild(link);
      head.appendChild(el("span", "vk-pm__badge--type", "مسیر پرونده — " + faNum(block.checked.length) + " از " + faNum(block.documents.length)));
      box.appendChild(head);
      var list = el("ul", "vk-pm__list vk-pm__list--checks");
      block.documents.forEach(function (item, index) {
        var li = el("li", "vk-pm__check-item" + (block.checked.indexOf(index) !== -1 ? " is-ready" : ""));
        li.appendChild(el("span", "vk-pm__check-text", item));
        li.appendChild(el("span", "vk-pm__badge--check", block.checked.indexOf(index) !== -1 ? "آماده" : "باقی‌مانده"));
        list.appendChild(li);
      });
      box.appendChild(list);
      checksList.appendChild(box);
    });
  }

  /* ---------- چیدمان کلی ---------- */

  function render() {
    renderSaved();
    renderNotes();
    renderChecks();
    var hasAny = stored.savedIds.length > 0 || stored.noteIds.length > 0 || stored.checks.some(function (row) { return row.checked.length > 0; });
    emptyBanner.hidden = hasAny || !store;
    [savedCard, notesCard, checksCard].forEach(function (card) {
      card.hidden = !store;
    });
    if (clearBtn) clearBtn.disabled = !store || !hasAny;
  }

  function refresh() {
    if (!store) {
      storageNote.hidden = false;
      [savedCard, notesCard, checksCard].forEach(function (card) {
        card.hidden = true;
      });
      emptyBanner.hidden = true;
      if (clearBtn) clearBtn.disabled = true;
      return;
    }
    var savedIds = keysWithPrefix(SAVED_PREFIX).filter(function (id) {
      return ID_PATTERN.test(id);
    }).sort();
    var noteIds = keysWithPrefix(NOTE_PREFIX).filter(function (id) {
      return ID_PATTERN.test(id);
    }).sort();
    var categories = (window.VK_MASIR && Array.isArray(window.VK_MASIR.categories)) ? window.VK_MASIR.categories : [];
    var checks = categories.map(function (category) {
      var documents = Array.isArray(category.documents) ? category.documents : [];
      return { id: category.id, count: documents.length, checked: readChecks(category.id, documents.length) };
    });
    stored = { savedIds: savedIds, noteIds: noteIds, checks: checks };
    var needsTitles = savedIds.length > 0 || noteIds.length > 0;
    if (needsTitles && !titleIndex) {
      loadTitleIndex(function () {
        render();
      });
    }
    render();
  }

  /* ---------- چاپ فهرست ---------- */

  if (printBtn) {
    printBtn.addEventListener("click", function () {
      [savedCard, notesCard, checksCard].forEach(function (card) {
        if (card && !card.hidden) card.open = true;
      });
      try {
        window.print();
      } catch (error) {
        setStatus("چاپ ممکن نشد؛ از منوی مرورگر گزینه‌ی چاپ را انتخاب کنید.", true);
      }
    });
  }

  /* ---------- پاک‌کردن همه‌ی داده‌ها ---------- */

  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      if (clearBtn.disabled) return;
      var confirmed = window.confirm(
        "همه‌ی داده‌های پرونده‌ی من پاک می‌شود: صفحه‌های ذخیره‌شده برای بعد، همه‌ی یادداشت‌های شخصی و تیک‌های چک‌لیست مدارک. " +
        "این کار برگشت‌پذیر نیست و فقط داده‌های همین مرورگر پاک می‌شود. ادامه می‌دهید؟"
      );
      if (!confirmed) return;
      var removed =
        clearKeysWithPrefix(SAVED_PREFIX) +
        clearKeysWithPrefix(NOTE_PREFIX) +
        clearKeysWithPrefix(CHK_PREFIX);
      refresh();
      if (!store) {
        setStatus("مرورگر اجازه‌ی ذخیره‌ی محلی نمی‌دهد؛ داده‌ای برای پاک‌کردن نبود.", true);
        return;
      }
      setStatus(removed ? "همه‌ی داده‌های پرونده‌ی من پاک شد." : "داده‌ای برای پاک‌کردن نبود.", false);
    });
  }

  refresh();
})();
