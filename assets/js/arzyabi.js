/* ارزیابی آمادگی پرونده — انتخاب دسته، پرسش‌ها و محاسبه‌ی نتیجه در مرورگر.
   بدون کتابخانه‌ی بیرونی، بدون ارسال داده و بدون ذخیره‌سازی؛ همه‌چیز از روی
   assets/js/arzyabi-data.js ساخته می‌شود. */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_ARZYABI || {};
  var categories = Array.isArray(data.categories) ? data.categories : [];

  var catsBox = doc.getElementById("arzyabi-cats");
  var empty = doc.getElementById("arzyabi-empty");
  var panel = doc.getElementById("arzyabi-panel");
  var questionsBox = doc.getElementById("arzyabi-questions");
  var progress = doc.getElementById("arzyabi-progress");
  var submit = doc.getElementById("arzyabi-submit");
  var error = doc.getElementById("arzyabi-error");
  var result = doc.getElementById("arzyabi-result");
  var resultTitle = doc.getElementById("arzyabi-result-title");
  var statusBox = doc.getElementById("arzyabi-status");
  var percentBox = doc.getElementById("arzyabi-percent");
  var summaryBox = doc.getElementById("arzyabi-summary");
  var todosBox = doc.getElementById("arzyabi-todos");
  var todosEmpty = doc.getElementById("arzyabi-todos-empty");
  var actionsBox = doc.getElementById("arzyabi-actions");
  var linksBox = doc.getElementById("arzyabi-links");

  if (!catsBox || !panel || !questionsBox || !submit) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var ANSWERS = [
    { key: "yes", label: "بله" },
    { key: "no", label: "نه" },
    { key: "unknown", label: "نمی‌دانم" }
  ];

  var current = null;
  var answers = {};

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function faNum(value) {
    return String(value).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function setError(message) {
    if (!error) return;
    error.textContent = message || "";
    error.hidden = !message;
  }

  function findCategory(id) {
    for (var i = 0; i < categories.length; i += 1) {
      if (categories[i].id === id) return categories[i];
    }
    return null;
  }

  function questionList() {
    return current && Array.isArray(current.questions) ? current.questions : [];
  }

  function renderCategories() {
    clear(catsBox);
    categories.forEach(function (category) {
      var button = el("button", "vk-cat-btn");
      button.type = "button";
      button.setAttribute("data-arzyabi-cat", category.id);
      button.setAttribute("aria-pressed", "false");
      button.appendChild(el("span", "vk-cat-btn__title", category.label || ""));
      button.appendChild(el("span", "vk-cat-btn__hint", category.hint || ""));
      button.addEventListener("click", function () {
        chooseCategory(category.id);
      });
      catsBox.appendChild(button);
    });
  }

  function paintProgress() {
    if (!progress) return;
    var list = questionList();
    var answered = 0;
    list.forEach(function (question) {
      if (answers[question.id]) answered += 1;
    });
    var text = "پاسخ‌داده‌شده: " + faNum(answered) + " از " + faNum(list.length) + " پرسش";
    if (answered < list.length) {
      text += " — برای نتیجه‌ی کامل، به همه‌ی پرسش‌ها پاسخ دهید.";
    }
    progress.textContent = text;
  }

  function chooseCategory(id) {
    var category = findCategory(id);
    if (!category) return;

    current = category;
    answers = {};
    setError("");

    [].slice.call(catsBox.querySelectorAll("[data-arzyabi-cat]")).forEach(function (button) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-arzyabi-cat") === id ? "true" : "false"
      );
    });

    if (empty) empty.hidden = true;
    panel.hidden = false;
    if (result) result.hidden = true;

    renderQuestions();
  }

  function setAnswer(questionId, key, row) {
    answers[questionId] = key;
    [].slice.call(row.querySelectorAll("[data-answer]")).forEach(function (button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-answer") === key ? "true" : "false");
    });
    setError("");
    paintProgress();
    if (result) result.hidden = true;
  }

  function renderQuestions() {
    clear(questionsBox);
    var list = questionList();

    list.forEach(function (question, index) {
      var item = el("li", "vk-arzyabi__q");

      var text = el("h3", "vk-arzyabi__q-text");
      text.appendChild(el("span", "vk-arzyabi__num", faNum(index + 1)));
      text.appendChild(doc.createTextNode(" " + (question.text || "")));
      item.appendChild(text);

      var row = el("div", "vk-arzyabi__ans");
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", "پاسخ پرسش " + faNum(index + 1));

      ANSWERS.forEach(function (answer) {
        var button = el("button", "vk-chip", answer.label);
        button.type = "button";
        button.setAttribute("data-answer", answer.key);
        button.setAttribute("aria-pressed", answers[question.id] === answer.key ? "true" : "false");
        button.addEventListener("click", function () {
          setAnswer(question.id, answer.key, row);
        });
        row.appendChild(button);
      });

      item.appendChild(row);
      questionsBox.appendChild(item);
    });

    paintProgress();
  }

  function appendLink(container, title, href, before) {
    if (before) container.appendChild(doc.createTextNode(" · "));
    var link = el("a", "", title || href);
    link.href = href;
    container.appendChild(link);
  }

  function paintLinks(category) {
    if (!linksBox) return;
    clear(linksBox);

    var label = el("strong", "", "پیوندهای مرتبط:");
    linksBox.appendChild(label);
    linksBox.appendChild(doc.createTextNode(" "));

    if (category.guide && category.guide.href) {
      appendLink(linksBox, category.guide.title || "راهنمای همین دسته", category.guide.href, false);
    }
    if (category.path && category.path.href) {
      appendLink(linksBox, category.path.title || "مسیر پرونده", category.path.href, true);
    }
    if (category.calculator && category.calculator.href) {
      appendLink(linksBox, category.calculator.title || "ماشین‌حساب مرتبط", category.calculator.href, true);
    }
    appendLink(linksBox, "همه‌ی راهنماها و مقالات حقوقی", "articles.html", true);
    appendLink(linksBox, "نقشه‌ی سایت (sitemap)", "sitemap.xml", true);
  }

  function showResult() {
    if (!current) {
      setError("ابتدا یکی از چهار دسته‌ی پرونده را انتخاب کنید.");
      if (empty) empty.hidden = false;
      return;
    }

    var list = questionList();
    if (!list.length) {
      setError("برای این دسته پرسشی ثبت نشده است؛ با دفتر تماس بگیرید.");
      return;
    }

    setError("");

    var earned = 0;
    var unanswered = 0;
    var remaining = [];

    list.forEach(function (question) {
      var answer = answers[question.id] || null;
      var good = question.good || "yes";
      if (!answer) unanswered += 1;
      if (answer === good) {
        earned += 1;
      } else {
        remaining.push({ question: question, answer: answer });
      }
    });

    var total = list.length;
    var percent = total ? Math.round((earned / total) * 100) : 0;
    var complete = unanswered === 0;

    if (resultTitle) {
      resultTitle.textContent = "نتیجه‌ی ارزیابی آمادگی پرونده‌ی " + (current.label || "");
    }

    if (statusBox) {
      statusBox.textContent = complete ? "نتیجه کامل است" : "نتیجه ناقص است";
      statusBox.setAttribute("data-state", complete ? "complete" : "incomplete");
    }

    if (percentBox) {
      percentBox.textContent = faNum(percent) + "٪";
    }

    if (summaryBox) {
      if (!complete) {
        summaryBox.textContent =
          faNum(unanswered) +
          " پرسش بی‌پاسخ مانده است؛ برای نتیجه‌ی کامل به همه‌ی پرسش‌ها پاسخ دهید. درصد آمادگی با احتساب پرسش‌های بی‌پاسخ محاسبه شده است.";
      } else if (remaining.length) {
        summaryBox.textContent =
          "همه‌ی پرسش‌ها پاسخ داده شده است؛ کارهای باقی‌مانده و راهنمای رفع هر مورد در ادامه آمده است. این ارزیابی تخمینی و آموزشی است و جایگزین بررسی وکیل نیست.";
      } else {
        summaryBox.textContent =
          "همه‌ی پرسش‌ها آماده است؛ این ارزیابی تخمینی و آموزشی است و جایگزین بررسی وکیل نیست.";
      }
    }

    if (todosBox) {
      clear(todosBox);
      remaining.forEach(function (entry) {
        var question = entry.question;
        var answer = entry.answer;
        var item = el("li", "vk-arzyabi__todo");

        var head = el("div", "vk-arzyabi__todo-head");
        head.appendChild(el("strong", "", question.text || ""));
        var stateText =
          !answer ? "بی‌پاسخ" : answer === "unknown" ? "نمی‌دانم" : "نیاز به تکمیل";
        head.appendChild(el("span", "vk-arzyabi__state", stateText));
        item.appendChild(head);

        if (question.fix) {
          item.appendChild(el("p", "vk-arzyabi__fix", question.fix));
        }

        todosBox.appendChild(item);
      });
    }

    if (todosEmpty) {
      todosEmpty.hidden = remaining.length > 0;
      if (!remaining.length) {
        todosEmpty.textContent = "همه‌ی پرسش‌ها آماده است؛ موردی برای تکمیل باقی نمانده است.";
      }
    }

    if (actionsBox) {
      clear(actionsBox);
      (Array.isArray(current.actions) ? current.actions : []).forEach(function (action) {
        actionsBox.appendChild(el("li", "", action));
      });
    }

    paintLinks(current);

    if (result) {
      result.hidden = false;
      result.focus();
    }
  }

  submit.addEventListener("click", showResult);

  renderCategories();
  panel.hidden = true;
  if (result) result.hidden = true;
  if (empty) empty.hidden = categories.length > 0 ? false : true;
  if (!categories.length && empty) {
    empty.textContent = "داده‌ی ارزیابی بارگذاری نشد؛ با دفتر تماس بگیرید.";
    empty.hidden = false;
  }
})();
