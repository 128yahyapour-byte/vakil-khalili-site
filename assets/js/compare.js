/* مقایسه‌ی دو ماده — انتخاب از فهرست جستجوپذیر، نمایش کنار هم و ذخیره‌ی انتخاب‌ها در نشانی صفحه.
   بدون کتابخانه‌ی بیرونی و بدون ارسال داده. */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_COMPARE || {};
  var items = data.items || [];

  var root = doc.getElementById("compare-app");
  if (!root) return;

  var form = doc.getElementById("compare-form");
  var searchA = doc.getElementById("compare-a-search");
  var searchB = doc.getElementById("compare-b-search");
  var selectA = doc.getElementById("compare-a");
  var selectB = doc.getElementById("compare-b");
  var statusEl = doc.getElementById("compare-status");
  var resultEl = doc.getElementById("compare-result");
  var colsEl = doc.getElementById("compare-cols");
  var shareWa = doc.getElementById("compare-share-wa");
  var shareTg = doc.getElementById("compare-share-tg");
  var shareCopy = doc.getElementById("compare-share-copy");
  var shareStatus = doc.getElementById("compare-share-status");
  var shareUrl = "";

  var byUrl = {};
  items.forEach(function (item) {
    if (item && item.url) byUrl[item.url] = item;
  });

  /* ---------- ابزارها ---------- */

  function clean(text) {
    return String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  }

  function normalize(text) {
    return clean(text)
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[ًٌٍَُِّْ]/g, "")
      .toLowerCase();
  }

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.hidden = !message;
    statusEl.classList.toggle("vk-compare__status--error", !!isError);
  }

  function optionLabel(item) {
    return item.kind + " — " + item.title;
  }

  /* ---------- ساخت گزینه‌های جستجوپذیر هر کادر ---------- */

  function fillSelect(select, query) {
    if (!select) return;
    var previous = select.value;
    var needle = normalize(query);
    var options = [];

    items.forEach(function (item) {
      if (!item || !item.url) return;
      if (needle) {
        var haystack = normalize(item.title + " " + item.topic + " " + item.kind);
        if (haystack.indexOf(needle) === -1) return;
      }
      options.push(item);
    });

    while (select.firstChild) select.removeChild(select.firstChild);

    var placeholder = doc.createElement("option");
    placeholder.value = "";
    placeholder.textContent = options.length ? "انتخاب کنید…" : "موردی با این عبارت پیدا نشد";
    select.appendChild(placeholder);

    options.forEach(function (item) {
      var option = doc.createElement("option");
      option.value = item.url;
      option.textContent = optionLabel(item);
      select.appendChild(option);
    });

    if (previous && byUrl[previous] && (needle === "" || options.some(function (item) { return item.url === previous; }))) {
      select.value = previous;
    }
  }

  function setupPicker(search, select) {
    if (search && select) {
      search.addEventListener("input", function () {
        fillSelect(select, search.value);
      });
    }
    fillSelect(select, "");
  }

  /* ---------- ساختن ستون یک طرف مقایسه ---------- */

  function buildColumn(item) {
    var col = doc.createElement("article");
    col.className = "vk-compare__col";

    var kind = doc.createElement("p");
    kind.className = "vk-compare__kind";
    kind.textContent = item.kind === "راهنما" ? "راهنمای پرونده" : "ماده‌ی قانونی";
    col.appendChild(kind);

    var title = doc.createElement("h3");
    title.className = "vk-compare__title";
    var link = doc.createElement("a");
    link.href = item.url;
    link.textContent = clean(item.title);
    title.appendChild(link);
    col.appendChild(title);

    var rows = doc.createElement("dl");
    rows.className = "vk-compare__rows";

    function addRow(label, contentNode) {
      var row = doc.createElement("div");
      row.className = "vk-compare__row";
      var term = doc.createElement("dt");
      term.textContent = label;
      var value = doc.createElement("dd");
      value.appendChild(contentNode);
      row.appendChild(term);
      row.appendChild(value);
      rows.appendChild(row);
    }

    var topic = doc.createElement("p");
    topic.className = "vk-compare__text";
    topic.textContent = clean(item.topic) || "—";
    addRow("موضوع", topic);

    var list = doc.createElement("ul");
    list.className = "vk-compare__points";
    var points = item.points || [];
    if (points.length) {
      points.forEach(function (point) {
        var li = doc.createElement("li");
        li.textContent = clean(point);
        list.appendChild(li);
      });
    } else {
      var emptyPoint = doc.createElement("li");
      emptyPoint.textContent = "نکته‌ای ثبت نشده است.";
      list.appendChild(emptyPoint);
    }
    addRow("نکته‌های کلیدی", list);

    function linkNode(target, fallbackHref) {
      var wrap = doc.createElement("p");
      wrap.className = "vk-compare__text";
      var a = doc.createElement("a");
      a.href = (target && target.href) || fallbackHref;
      a.textContent = clean((target && target.title) || "—");
      wrap.appendChild(a);
      return wrap;
    }

    addRow("راهنمای مرتبط", linkNode(item.guide, "articles.html"));
    addRow("ماشین‌حساب مرتبط", linkNode(item.tool, "mashinhesab.html"));

    col.appendChild(rows);
    return col;
  }

  /* ---------- نمایش نتیجه ---------- */

  function render() {
    var first = byUrl[selectA ? selectA.value : ""];
    var second = byUrl[selectB ? selectB.value : ""];

    if (!first || !second) {
      shareUrl = "";
      if (resultEl) resultEl.hidden = true;
      setStatus(
        "برای مقایسه، هر دو ماده یا راهنمای قانونی را از فهرست انتخاب کنید و دکمه‌ی «مقایسه» را بزنید.",
        true
      );
      return false;
    }

    if (colsEl) {
      while (colsEl.firstChild) colsEl.removeChild(colsEl.firstChild);
      colsEl.appendChild(buildColumn(first));
      colsEl.appendChild(buildColumn(second));
    }

    updateShare(first, second);

    if (resultEl) {
      resultEl.hidden = false;
      resultEl.focus();
    }
    setStatus("", false);
    return true;
  }

  /* ---------- ذخیره‌ی انتخاب‌ها در نشانی صفحه ---------- */

  function paramsUrl(a, b) {
    var base = String(window.location.href || "").split("#")[0].split("?")[0];
    var pairs = [];
    if (a) pairs.push("a=" + encodeURIComponent(a));
    if (b) pairs.push("b=" + encodeURIComponent(b));
    return pairs.length ? base + "?" + pairs.join("&") : base;
  }

  function saveToUrl(a, b) {
    var next = paramsUrl(a, b);
    try {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState(null, "", next);
      }
    } catch (error) {
      /* در حالت فایل محلی ممکن است replaceState اجازه نداشته باشد */
    }
  }

  function readUrl() {
    var guess = { a: "", b: "" };
    var search = String(window.location.search || "").replace(/^\?/, "");
    if (!search) return guess;
    search.split("&").forEach(function (pair) {
      if (!pair) return;
      var parts = pair.split("=");
      var key = "";
      try {
        key = decodeURIComponent((parts[0] || "").replace(/\+/g, " "));
      } catch (error) {
        key = parts[0] || "";
      }
      var value = "";
      try {
        value = decodeURIComponent((parts.slice(1).join("=") || "").replace(/\+/g, " "));
      } catch (error) {
        value = "";
      }
      if (key === "a" || key === "b") guess[key] = value;
    });
    return guess;
  }

  /* ---------- اشتراک‌گذاری کارت مقایسه ---------- */

  function shareText(first, second) {
    return (
      "مقایسه‌ی دو ماده‌ی قانونی — دفتر وکالت خلیلی\n" +
      clean(first.title) +
      "\n" +
      clean(second.title)
    );
  }

  function updateShare(first, second) {
    shareUrl = paramsUrl(first.url, second.url);
    var text = shareText(first, second);

    if (shareWa) {
      shareWa.href = "https://wa.me/?text=" + encodeURIComponent(text + "\n" + shareUrl);
    }
    if (shareTg) {
      shareTg.href =
        "https://t.me/share/url?url=" + encodeURIComponent(shareUrl) + "&text=" + encodeURIComponent(text);
    }
    if (shareStatus) {
      shareStatus.hidden = true;
      shareStatus.textContent = "";
    }
  }

  var shareMsgTimer = null;
  var copyLabelTimer = null;
  var copyLabel = shareCopy ? shareCopy.textContent : "کپی لینک مقایسه";

  function showShareMessage(message) {
    if (!shareStatus) return;
    shareStatus.textContent = message || "";
    shareStatus.hidden = !message;
    if (shareMsgTimer) window.clearTimeout(shareMsgTimer);
    shareMsgTimer = null;
    if (message) {
      shareMsgTimer = window.setTimeout(function () {
        shareStatus.hidden = true;
        shareStatus.textContent = "";
        shareMsgTimer = null;
      }, 4000);
    }
  }

  function showCopied() {
    showShareMessage("لینک مقایسه کپی شد.");
    if (!shareCopy) return;
    shareCopy.textContent = "لینک کپی شد";
    shareCopy.classList.add("is-copied");
    if (copyLabelTimer) window.clearTimeout(copyLabelTimer);
    copyLabelTimer = window.setTimeout(function () {
      shareCopy.textContent = copyLabel;
      shareCopy.classList.remove("is-copied");
      copyLabelTimer = null;
    }, 3000);
  }

  function fallbackCopyText(text) {
    var field = doc.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.top = "-1000px";
    field.style.opacity = "0";
    doc.body.appendChild(field);
    field.select();
    var ok = false;
    try {
      ok = doc.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    doc.body.removeChild(field);
    return ok;
  }

  if (shareCopy) {
    shareCopy.addEventListener("click", function () {
      if (!shareUrl) {
        showShareMessage("برای کپی لینک، ابتدا دو ماده را مقایسه کنید.");
        return;
      }
      function failed() {
        if (fallbackCopyText(shareUrl)) showCopied();
        else showShareMessage("کپی لینک ممکن نشد؛ نشانی را از نوار مرورگر کپی کنید.");
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(showCopied, failed);
      } else {
        failed();
      }
    });
  }

  /* ---------- رویدادها و شروع ---------- */

  setupPicker(searchA, selectA);
  setupPicker(searchB, selectB);

  if (!items.length) {
    setStatus(
      "داده‌ی مقایسه بارگذاری نشد؛ صفحه را دوباره باز کنید یا از فهرست راهنماها صفحه‌ها را ببینید.",
      true
    );
  }

  /* ذخیره‌ی هر انتخاب در نشانی صفحه، تا لینک همان انتخاب‌ها قابل اشتراک باشد */
  if (selectA) {
    selectA.addEventListener("change", function () {
      saveToUrl(selectA.value, selectB ? selectB.value : "");
    });
  }
  if (selectB) {
    selectB.addEventListener("change", function () {
      saveToUrl(selectA ? selectA.value : "", selectB.value);
    });
  }

  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var a = selectA ? selectA.value : "";
      var b = selectB ? selectB.value : "";

      if (!a && !b) {
        if (resultEl) resultEl.hidden = true;
        setStatus("هر دو ماده یا راهنمای قانونی را از فهرست انتخاب کنید.", true);
        if (selectA) selectA.focus();
        return;
      }
      if (!a) {
        if (resultEl) resultEl.hidden = true;
        setStatus("ماده یا راهنمای اول را انتخاب کنید.", true);
        if (selectA) selectA.focus();
        return;
      }
      if (!b) {
        if (resultEl) resultEl.hidden = true;
        setStatus("ماده یا راهنمای دوم را انتخاب کنید.", true);
        if (selectB) selectB.focus();
        return;
      }

      if (render()) saveToUrl(a, b);
    });
  }

  /* اگر لینک مقایسه با ?a=…&b=… باز شده باشد، همان دو مورد نشان داده می‌شوند */
  var initial = readUrl();
  var missing = [];

  if (initial.a) {
    if (byUrl[initial.a]) {
      if (selectA) selectA.value = initial.a;
    } else {
      missing.push(initial.a);
    }
  }
  if (initial.b) {
    if (byUrl[initial.b]) {
      if (selectB) selectB.value = initial.b;
    } else {
      missing.push(initial.b);
    }
  }

  if (missing.length) {
    if (resultEl) resultEl.hidden = true;
    setStatus(
      "یکی از موارد انتخاب‌شده در لینک مقایسه در داده‌ی صفحه نیست؛ ممکن است نشانی اشتباه یا صفحه حذف شده باشد. از فهرست زیر دوباره انتخاب کنید.",
      true
    );
  } else if (initial.a && initial.b && byUrl[initial.a] && byUrl[initial.b]) {
    render();
  }
})();
