/* «از کجا شروع کنم؟» — سه انتخاب و کارت‌های پیشنهادی؛ همه‌چیز در مرورگر و بدون ارسال داده */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_SHORO || {};
  var problems = data.problems || [];
  var stages = data.stages || [];
  var needs = data.needs || [];
  var categories = data.categories || {};
  var shared = data.shared || {};
  var stageCards = data.stageCards || {};

  var problemWrap = doc.getElementById("shoro-problems");
  var stageWrap = doc.getElementById("shoro-stages");
  var needWrap = doc.getElementById("shoro-needs");
  var submit = doc.getElementById("shoro-submit");
  var error = doc.getElementById("shoro-error");
  var result = doc.getElementById("shoro-result");
  var resultTitle = doc.getElementById("shoro-result-title");
  var cardsWrap = doc.getElementById("shoro-cards");

  if (!problemWrap || !stageWrap || !needWrap || !submit) return;

  var selected = { problem: "", stage: "", need: "" };

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function setError(message) {
    if (!error) return;
    error.textContent = message || "";
    error.hidden = !message;
  }

  function labelOf(list, id) {
    var label = "";
    list.forEach(function (item) {
      if (item.id === id) label = item.label;
    });
    return label;
  }

  function paintRow(wrap, list, key) {
    while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
    list.forEach(function (item) {
      var chip = el("button", "vk-chip", item.label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", selected[key] === item.id ? "true" : "false");
      chip.addEventListener("click", function () {
        selected[key] = selected[key] === item.id ? "" : item.id;
        [].slice.call(wrap.querySelectorAll(".vk-chip")).forEach(function (other) {
          other.setAttribute("aria-pressed", "false");
        });
        if (selected[key]) chip.setAttribute("aria-pressed", "true");
        setError("");
        if (result) result.hidden = true;
      });
      wrap.appendChild(chip);
    });
  }

  function buildCards() {
    var category = categories[selected.problem];
    if (!category) return [];
    var list = [];
    var seen = {};

    function push(card) {
      if (!card || !card.title || !card.text || !card.href) return;
      if (seen[card.href]) return;
      seen[card.href] = true;
      list.push(card);
    }

    // ۱) راهنمای همان دسته
    push(category.guide);

    // ۲) کارت نیاز اصلی
    if (selected.need === "deadline") push(shared.deadline);
    else if (selected.need === "path") push(category.path);
    else if (selected.need === "docs") push(category.docs);
    else if (selected.need === "cost") push(category.cost);

    // ۳) کارت مرحله‌ی کار
    var stage = stageCards[selected.stage];
    if (stage) {
      push({
        title: stage.title,
        text: stage.text,
        href: String(stage.href || "").replace("{cat}", selected.problem)
      });
    }

    // ۴) پرسش‌های متداول
    push(shared.faq);

    return list.slice(0, 4);
  }

  function cardNode(card) {
    var item = el("li", "vk-card vk-reveal");
    item.appendChild(el("h3", "", card.title));
    item.appendChild(el("p", "", card.text));
    var link = el("a", "vk-link", "باز کردن صفحه");
    link.href = card.href;
    item.appendChild(link);
    return item;
  }

  submit.addEventListener("click", function () {
    setError("");

    if (!selected.problem || !selected.stage || !selected.need) {
      setError("هر سه انتخاب را انجام دهید: نوع مشکل، مرحله‌ی کار و نیاز اصلی.");
      if (result) result.hidden = true;
      return;
    }

    var list = buildCards();
    if (!list.length) {
      setError("برای این ترکیب پیشنهادی پیدا نشد؛ با دفتر تماس بگیرید.");
      if (result) result.hidden = true;
      return;
    }

    if (resultTitle) {
      resultTitle.textContent =
        labelOf(problems, selected.problem) +
        " · " +
        labelOf(stages, selected.stage) +
        " · " +
        labelOf(needs, selected.need);
    }

    if (cardsWrap) {
      while (cardsWrap.firstChild) cardsWrap.removeChild(cardsWrap.firstChild);
      list.forEach(function (card) {
        cardsWrap.appendChild(cardNode(card));
      });
    }

    if (result) {
      result.hidden = false;
      result.focus();
    }
  });

  paintRow(problemWrap, problems, "problem");
  paintRow(stageWrap, stages, "stage");
  paintRow(needWrap, needs, "need");
})();
