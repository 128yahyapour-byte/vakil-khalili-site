/* ==========================================================================
   جستجوی هوشمند و دستیار حقوقی — صفحه‌ی ai-assistant.html
   پردازش محلی اسناد در مرورگر؛ تماس با سرور فقط برای جستجو، دستیار و
   پردازش اختیاری اسناد پس از تیک رضایت. هیچ متنی در حافظه‌ی محلی ذخیره نمی‌شود.
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  if (!doc) return;

  function $(id) {
    return doc.getElementById(id);
  }

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function setMessage(node, text, isError) {
    if (!node) return;
    node.textContent = text || "";
    node.className = "vk-ai-message" + (isError ? " vk-ai-message--error" : "");
  }

  function faDate(value) {
    if (!value) return "ثبت نشده";
    var date = new Date(String(value) + "T12:00:00Z");
    if (isNaN(date.getTime())) return String(value);
    try {
      return new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(date);
    } catch (error) {
      return String(value);
    }
  }

  function postJson(path, payload) {
    if (!window.fetch) return Promise.reject(new Error("مرورگر شما از ارسال درخواست پشتیبانی نمی‌کند."));
    return window
      .fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return null;
          })
          .then(function (data) {
            if (!res.ok || !data) {
              throw new Error((data && data.message) || "درخواست انجام نشد؛ دوباره تلاش کنید.");
            }
            return data;
          });
      });
  }

  function sourceLink(source) {
    if (!source || !source.url) return null;
    var a = el("a", "", source.name || source.url);
    a.href = source.url;
    if (/^https?:\/\//.test(source.url)) {
      a.target = "_blank";
      a.rel = "noopener";
    }
    return a;
  }

  function renderResult(row, extraReason) {
    var li = el("li", "vk-ai-result");
    var head = el("div", "vk-ai-result__head");
    head.appendChild(el("span", "vk-ai-result__kind", row.typeLabel || "نتیجه"));
    var h3 = el("h3", "vk-ai-result__title");
    if (row.url) {
      var link = el("a", "", row.title);
      link.href = row.url;
      h3.appendChild(link);
    } else {
      h3.textContent = row.title || "";
    }
    head.appendChild(h3);
    li.appendChild(head);

    if (row.summary) li.appendChild(el("p", "vk-ai-result__summary", row.summary));
    if (extraReason || row.reason) li.appendChild(el("p", "vk-ai-result__reason", extraReason || row.reason));

    var meta = el("div", "vk-ai-result__meta");
    var sourceName = row.source && row.source.name ? row.source.name : "منبع نامشخص";
    var sourceEl = el("span", "", "منبع: ");
    sourceEl.appendChild(sourceLink(row.source) || doc.createTextNode(sourceName));
    meta.appendChild(sourceEl);
    meta.appendChild(el("span", "", "تاریخ اعتبار: " + faDate(row.validityDate)));
    if (row.validityLabel) meta.appendChild(el("span", "", "وضعیت اعتبار: " + row.validityLabel));
    if (row.matchedConcepts && row.matchedConcepts.length) {
      meta.appendChild(el("span", "vk-ai-result__concepts", "مفاهیم: " + row.matchedConcepts.join("، ")));
    }
    li.appendChild(meta);
    return li;
  }

  function renderSources(container, sources) {
    clear(container);
    if (!sources || !sources.length) return;
    sources.forEach(function (source, index) {
      var li = el("li", "vk-ai-source");
      li.appendChild(el("strong", "", "منبع " + (index + 1) + ": " + (source.title || "منبع")));
      var link = sourceLink(source.source);
      if (link) {
        li.appendChild(el("span", "", "منبع رسمی: "));
        li.appendChild(link);
      } else {
        li.appendChild(el("span", "", "منبع رسمی: " + (source.source && source.source.name ? source.source.name : "نامشخص")));
      }
      li.appendChild(el("span", "", " — تاریخ اعتبار: " + faDate(source.validityDate) + " — " + (source.validityLabel || "نامشخص")));
      if (source.url) {
        var page = el("div", "");
        var pageLink = el("a", "", "مشاهده‌ی مطلب در سایت");
        pageLink.href = source.url;
        page.appendChild(pageLink);
        li.appendChild(page);
      }
      container.appendChild(li);
    });
  }

  /* ---------- وضعیت سرویس ---------- */

  function loadStatus() {
    var status = $("ai-status");
    if (!status) return;
    if (!window.fetch) {
      status.textContent = "مرورگر شما از سرویس‌های وب پشتیبانی نمی‌کند؛ خلاصه‌سازی و مقایسه‌ی محلی اسناد کار می‌کند.";
      status.className = "vk-ai-status vk-ai-status--error";
      return;
    }
    window
      .fetch("/api/ai/status", { headers: { Accept: "application/json" } })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        if (!data || !data.ok) throw new Error("unavailable");
        if (data.aiAvailable) {
          status.textContent = "دستیار متصل به مدل زبانی فعال است؛ پاسخ‌ها فقط بر پایه‌ی منابع سایت و با ذکر منبع و تاریخ اعتبار ساخته می‌شوند.";
        } else {
          status.textContent = "حالت محلی فعال است: جستجوی معنایی، پیشنهاد قرارداد، توضیح منبع‌محور، خلاصه‌سازی و مقایسه بدون مدل بیرونی کار می‌کنند.";
        }
        status.className = "vk-ai-status vk-ai-status--ready";
      })
      .catch(function () {
        status.textContent = "سرویس جستجو و دستیار در این نسخه پاسخ نمی‌دهد؛ خلاصه‌سازی و مقایسه‌ی محلی اسناد در مرورگر کار می‌کند.";
        status.className = "vk-ai-status vk-ai-status--error";
      });
  }

  /* ---------- جستجوی معنایی ---------- */

  function bindSearch() {
    var form = $("ai-search-form");
    var input = $("ai-search-input");
    var button = form ? form.querySelector('button[type="submit"]') : null;
    var message = $("ai-search-message");
    var list = $("ai-search-results");
    var disclaimer = $("ai-search-disclaimer");
    if (!form || !input || !list) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var query = String(input.value || "").trim();
      clear(list);
      if (disclaimer) disclaimer.hidden = true;
      if (query.length < 2) {
        setMessage(message, "عبارت جستجو را کامل‌تر بنویسید.", true);
        return;
      }
      if (button) button.disabled = true;
      setMessage(message, "در حال جستجو…", false);
      postJson("/api/ai/search", { query: query })
        .then(function (data) {
          var results = data.results || [];
          if (!results.length) {
            setMessage(message, "نتیجه‌ای با این عبارت پیدا نشد؛ عبارت دیگری امتحان کنید.", false);
            return;
          }
          results.forEach(function (row) {
            list.appendChild(renderResult(row));
          });
          setMessage(message, results.length + " نتیجه پیدا شد.", false);
          if (disclaimer) {
            disclaimer.textContent = data.disclaimer || "این نتایج آموزشی است و جایگزین نظر وکیل نیست.";
            disclaimer.hidden = false;
          }
        })
        .catch(function (error) {
          setMessage(message, error.message || "جستجو انجام نشد.", true);
        })
        .then(function () {
          if (button) button.disabled = false;
        });
    });
  }

  /* ---------- دستیار انتخاب قرارداد ---------- */

  function bindContract() {
    var form = $("ai-contract-form");
    var input = $("ai-contract-input");
    var button = form ? form.querySelector('button[type="submit"]') : null;
    var message = $("ai-contract-message");
    var note = $("ai-contract-note");
    var list = $("ai-contract-results");
    if (!form || !input || !list) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var need = String(input.value || "").trim();
      clear(list);
      if (note) note.hidden = true;
      if (need.length < 3) {
        setMessage(message, "شرح نیاز را کمی کامل‌تر بنویسید.", true);
        return;
      }
      if (button) button.disabled = true;
      setMessage(message, "در حال بررسی کاتالوگ قراردادها…", false);
      postJson("/api/ai/contract", { need: need })
        .then(function (data) {
          var rows = data.recommendations || [];
          if (!rows.length) {
            setMessage(message, data.message || "قرارداد متناظری پیدا نشد.", false);
            if (note) {
              note.textContent = data.disclaimer || "";
              note.hidden = !note.textContent;
            }
            return;
          }
          rows.forEach(function (row) {
            list.appendChild(renderResult(row));
          });
          setMessage(message, "نزدیک‌ترین قراردادها به نیاز شما:", false);
          if (note) {
            var parts = [];
            if (data.assistantNote) parts.push(data.assistantNote);
            if (data.fallbackNote) parts.push(data.fallbackNote);
            parts.push(data.answerLabel || "پیشنهاد دستیار (آموزشی، نه نظر وکیل)");
            parts.push(data.disclaimer || "این پیشنهاد آموزشی است و جایگزین نظر وکیل نیست.");
            note.textContent = parts.join("\n");
            note.hidden = false;
          }
        })
        .catch(function (error) {
          setMessage(message, error.message || "پیشنهاد قرارداد انجام نشد.", true);
        })
        .then(function () {
          if (button) button.disabled = false;
        });
    });
  }

  /* ---------- توضیح ساده با منبع ---------- */

  function bindAsk() {
    var form = $("ai-ask-form");
    var input = $("ai-ask-input");
    var button = form ? form.querySelector('button[type="submit"]') : null;
    var message = $("ai-ask-message");
    var box = $("ai-ask-answer");
    var label = $("ai-ask-label");
    var text = $("ai-ask-text");
    var note = $("ai-ask-note");
    var sourcesList = $("ai-ask-sources");
    var disclaimer = $("ai-ask-disclaimer");
    if (!form || !input || !box) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var question = String(input.value || "").trim();
      box.hidden = true;
      if (question.length < 2) {
        setMessage(message, "پرسش را کامل‌تر بنویسید.", true);
        return;
      }
      if (button) button.disabled = true;
      setMessage(message, "در حال بررسی منابع…", false);
      postJson("/api/ai/assist", { question: question })
        .then(function (data) {
          setMessage(message, data.insufficient ? "منبع کافی برای این پرسش پیدا نشد." : "پاسخ بر پایه‌ی منابع زیر ساخته شد:", false);
          label.textContent = data.answerLabel || "پاسخ دستیار (آموزشی، نه نظر وکیل)";
          text.textContent = data.answer || "";
          note.textContent = data.note || "";
          renderSources(sourcesList, data.sources || []);
          disclaimer.textContent = data.disclaimer || "این پاسخ آموزشی است و جایگزین نظر وکیل نیست.";
          box.hidden = false;
        })
        .catch(function (error) {
          setMessage(message, error.message || "دریافت پاسخ انجام نشد.", true);
        })
        .then(function () {
          if (button) button.disabled = false;
        });
    });
  }

  /* ---------- پردازش محلی اسناد ---------- */

  var STOPWORDS = {
    "و": 1, "در": 1, "به": 1, "از": 1, "که": 1, "این": 1, "آن": 1, "برای": 1, "با": 1, "را": 1,
    "تا": 1, "یا": 1, "هم": 1, "بر": 1, "است": 1, "هست": 1, "شد": 1, "شده": 1, "شود": 1, "بود": 1,
    "باشد": 1, "کرد": 1, "کرده": 1, "کند": 1, "می": 1, "یک": 1, "دو": 1, "چه": 1, "چگونه": 1,
  };

  var DOC_KEYWORDS = [
    "شرط", "تعهد", "مبلغ", "مدت", "فسخ", "جریمه", "وجه التزام", "پرداخت", "تحویل", "ضمانت", "خسارت",
    "مهلت", "تاریخ", "طرفین", "امضا", "ماده", "قانون", "دادگاه", "مالکیت",
  ];

  function normalizeFa(value) {
    return String(value == null ? "" : value)
      .replace(/[يى]/g, "ی")
      .replace(/[ك]/g, "ک")
      .replace(/[ۀة]/g, "ه")
      .replace(/[أإآ]/g, "ا")
      .replace(/[\u200c\u200e\u200f]/g, " ")
      .replace(/[^\u0600-\u06FF0-9A-Za-z]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function tokens(value) {
    return normalizeFa(value)
      .split(" ")
      .filter(function (token) {
        return token.length > 1 && !STOPWORDS[token];
      });
  }

  function splitSentences(value) {
    return String(value || "")
      .replace(/\r/g, "")
      .split(/(?<=[.!؟?؛;])\s+|\n+/u)
      .map(function (part) {
        return part.trim();
      })
      .filter(function (part) {
        return part.length > 1;
      });
  }

  function localSummary(text) {
    var sentences = splitSentences(text);
    var words = tokens(text);
    var freq = {};
    words.forEach(function (word) {
      freq[word] = (freq[word] || 0) + 1;
    });
    var scored = sentences.map(function (sentence, index) {
      var list = tokens(sentence);
      var score = 0;
      list.forEach(function (token) {
        score += freq[token] || 0;
      });
      var norm = normalizeFa(sentence);
      DOC_KEYWORDS.forEach(function (word) {
        if (norm.indexOf(word) !== -1) score += 2;
      });
      return { sentence: sentence, index: index, score: score / Math.sqrt(Math.max(1, list.length)) };
    });
    var top = scored
      .slice()
      .sort(function (a, b) {
        return b.score - a.score;
      })
      .slice(0, 5);
    var ordered = top.slice().sort(function (a, b) {
      return a.index - b.index;
    });
    return {
      summary: ordered
        .map(function (row) {
          return row.sentence;
        })
        .join(" "),
      keyPoints: top.map(function (row) {
        return row.sentence;
      }),
      sentenceCount: sentences.length,
      wordCount: words.length,
    };
  }

  function sentenceSimilarity(a, b) {
    var setA = new Set(tokens(a));
    var setB = new Set(tokens(b));
    if (!setA.size || !setB.size) return 0;
    var shared = 0;
    setA.forEach(function (token) {
      if (setB.has(token)) shared += 1;
    });
    return shared / Math.max(setA.size, setB.size);
  }

  function localCompare(first, second) {
    var wordsA = new Set(tokens(first));
    var wordsB = new Set(tokens(second));
    var shared = [];
    wordsA.forEach(function (word) {
      if (wordsB.has(word)) shared.push(word);
    });
    var union = new Set();
    wordsA.forEach(function (word) {
      union.add(word);
    });
    wordsB.forEach(function (word) {
      union.add(word);
    });
    var similarity = union.size ? Math.round((shared.length / union.size) * 100) : 0;
    var sentencesA = splitSentences(first);
    var sentencesB = splitSentences(second);
    var onlyFirst = [];
    var sharedSentences = [];
    sentencesA.forEach(function (sentence) {
      var best = 0;
      sentencesB.forEach(function (other) {
        best = Math.max(best, sentenceSimilarity(sentence, other));
      });
      if (best >= 0.55) {
        if (sharedSentences.length < 5) sharedSentences.push(sentence);
      } else if (onlyFirst.length < 6) {
        onlyFirst.push(sentence);
      }
    });
    var onlySecond = [];
    sentencesB.forEach(function (sentence) {
      var best = 0;
      sentencesA.forEach(function (other) {
        best = Math.max(best, sentenceSimilarity(sentence, other));
      });
      if (best < 0.55 && onlySecond.length < 6) onlySecond.push(sentence);
    });
    return {
      similarity: similarity,
      sharedTerms: shared.slice(0, 20),
      onlyFirst: onlyFirst,
      onlySecond: onlySecond,
      shared: sharedSentences,
    };
  }

  function renderList(title, items) {
    var wrap = doc.createDocumentFragment();
    wrap.appendChild(el("h3", "", title));
    if (!items || !items.length) {
      wrap.appendChild(el("p", "vk-ai-output__meta", "موردی پیدا نشد."));
      return wrap;
    }
    var ul = el("ul", "");
    items.forEach(function (item) {
      ul.appendChild(el("li", "", item));
    });
    wrap.appendChild(ul);
    return wrap;
  }

  function renderLocalSummary(target, result, title) {
    clear(target);
    target.appendChild(el("h3", "", title || "خلاصه‌ی محلی سند"));
    target.appendChild(el("p", "", result.summary || "خلاصه‌ای تولید نشد."));
    if (result.keyPoints && result.keyPoints.length) {
      target.appendChild(renderList("نکات کلیدی", result.keyPoints));
    }
    target.appendChild(
      el("p", "vk-ai-output__meta", "خلاصه‌ی محلی در مرورگر شما ساخته شد؛ متن به سرور ارسال نشد. جایگزین نظر وکیل نیست.")
    );
    target.hidden = false;
  }

  function renderLocalCompare(target, result) {
    clear(target);
    target.appendChild(el("h3", "", "مقایسه‌ی محلی دو سند"));
    target.appendChild(el("p", "", "شباهت متنی: " + result.similarity + "٪"));
    if (result.sharedTerms && result.sharedTerms.length) {
      target.appendChild(renderList("واژه‌های مشترک", result.sharedTerms.join("، ").split("، ")));
    }
    if (result.onlyFirst && result.onlyFirst.length) {
      target.appendChild(renderList("بخش‌های خاص سند اول", result.onlyFirst));
    }
    if (result.onlySecond && result.onlySecond.length) {
      target.appendChild(renderList("بخش‌های خاص سند دوم", result.onlySecond));
    }
    if (result.shared && result.shared.length) {
      target.appendChild(renderList("بخش‌های مشابه", result.shared));
    }
    target.appendChild(
      el("p", "vk-ai-output__meta", "مقایسه‌ی متنی خودکار در مرورگر شما انجام شد؛ ارزیابی حقوقی یا نظر وکیل نیست.")
    );
    target.hidden = false;
  }

  function bindDocs() {
    var first = $("ai-doc-first");
    var second = $("ai-doc-second");
    var firstFile = $("ai-doc-first-file");
    var secondFile = $("ai-doc-second-file");
    var consent = $("ai-consent");
    var summarizeLocal = $("ai-summary-local");
    var compareLocal = $("ai-compare-local");
    var summarizeServer = $("ai-summary-server");
    var compareServer = $("ai-compare-server");
    var message = $("ai-doc-message");
    var output = $("ai-doc-output");
    if (!first || !second || !output) return;

    function syncConsent() {
      var allowed = !!(consent && consent.checked);
      if (summarizeServer) summarizeServer.disabled = !allowed;
      if (compareServer) compareServer.disabled = !allowed;
    }

    function readFileInto(input, textarea) {
      if (!input) return;
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) return;
        if (file.size > 200000) {
          setMessage(message, "حجم فایل زیاد است؛ فایل متنی کوچک‌تر (حدود ۲۰۰ کیلوبایت) انتخاب کنید.", true);
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          textarea.value = String(reader.result || "").slice(0, textarea.maxLength > 0 ? textarea.maxLength : 20000);
          setMessage(message, "متن فایل در مرورگر قرار گرفت؛ هنوز چیزی به سرور ارسال نشده است.", false);
        };
        reader.onerror = function () {
          setMessage(message, "خواندن فایل ممکن نشد؛ متن را دستی بچسبانید.", true);
        };
        reader.readAsText(file);
      });
    }

    readFileInto(firstFile, first);
    readFileInto(secondFile, second);
    if (consent) consent.addEventListener("change", syncConsent);
    syncConsent();

    if (summarizeLocal) {
      summarizeLocal.addEventListener("click", function () {
        var text = String(first.value || "").trim();
        if (text.length < 20) {
          setMessage(message, "متن سند اول باید دست‌کم ۲۰ نویسه باشد.", true);
          return;
        }
        setMessage(message, "", false);
        renderLocalSummary(output, localSummary(text), "خلاصه‌ی محلی سند اول");
      });
    }

    if (compareLocal) {
      compareLocal.addEventListener("click", function () {
        var a = String(first.value || "").trim();
        var b = String(second.value || "").trim();
        if (a.length < 20 || b.length < 20) {
          setMessage(message, "برای مقایسه، متن هر دو سند باید دست‌کم ۲۰ نویسه باشد.", true);
          return;
        }
        setMessage(message, "", false);
        renderLocalCompare(output, localCompare(a, b));
      });
    }

    function requireConsent() {
      if (!consent || !consent.checked) {
        setMessage(message, "برای ارسال سند به سرور، ابتدا تیک رضایت را بزنید.", true);
        return false;
      }
      return true;
    }

    function busy(flag) {
      if (summarizeLocal) summarizeLocal.disabled = flag;
      if (compareLocal) compareLocal.disabled = flag;
      if (summarizeServer) summarizeServer.disabled = flag || !(consent && consent.checked);
      if (compareServer) compareServer.disabled = flag || !(consent && consent.checked);
    }

    if (summarizeServer) {
      summarizeServer.addEventListener("click", function () {
        if (!requireConsent()) return;
        var text = String(first.value || "").trim();
        if (text.length < 20) {
          setMessage(message, "متن سند اول باید دست‌کم ۲۰ نویسه باشد.", true);
          return;
        }
        busy(true);
        setMessage(message, "در حال ارسال سند با رضایت شما…", false);
        postJson("/api/ai/document/summarize", { text: text, consent: true })
          .then(function (data) {
            clear(output);
            output.appendChild(el("h3", "", data.mode === "ai" ? "خلاصه با هوش مصنوعی" : "خلاصه (پردازش سرور، بدون مدل بیرونی)"));
            output.appendChild(el("p", "", data.summary || "خلاصه‌ای تولید نشد."));
            if (data.keyPoints && data.keyPoints.length) {
              output.appendChild(renderList("نکات کلیدی (استخراج محلی)", data.keyPoints));
            }
            output.appendChild(el("p", "vk-ai-output__meta", data.note || ""));
            output.appendChild(el("p", "vk-ai-output__meta", data.disclaimer || "جایگزین نظر وکیل نیست."));
            output.hidden = false;
            setMessage(message, "پردازش انجام شد.", false);
          })
          .catch(function (error) {
            setMessage(message, error.message || "پردازش سند انجام نشد.", true);
          })
          .then(function () {
            busy(false);
          });
      });
    }

    if (compareServer) {
      compareServer.addEventListener("click", function () {
        if (!requireConsent()) return;
        var a = String(first.value || "").trim();
        var b = String(second.value || "").trim();
        if (a.length < 20 || b.length < 20) {
          setMessage(message, "متن هر دو سند باید دست‌کم ۲۰ نویسه باشد.", true);
          return;
        }
        busy(true);
        setMessage(message, "در حال ارسال اسناد با رضایت شما…", false);
        postJson("/api/ai/document/compare", { first: a, second: b, consent: true })
          .then(function (data) {
            clear(output);
            if (data.aiSummary) {
              output.appendChild(el("h3", "", "مقایسه با هوش مصنوعی"));
              output.appendChild(el("p", "", data.aiSummary));
            }
            output.appendChild(el("h3", "", "آمار مقایسه‌ی متنی"));
            output.appendChild(el("p", "", "شباهت متنی: " + data.similarity + "٪"));
            if (data.sharedTerms && data.sharedTerms.length) {
              output.appendChild(renderList("واژه‌های مشترک", data.sharedTerms));
            }
            if (data.onlyFirst && data.onlyFirst.length) {
              output.appendChild(renderList("بخش‌های خاص سند اول", data.onlyFirst));
            }
            if (data.onlySecond && data.onlySecond.length) {
              output.appendChild(renderList("بخش‌های خاص سند دوم", data.onlySecond));
            }
            output.appendChild(el("p", "vk-ai-output__meta", data.note || ""));
            output.appendChild(el("p", "vk-ai-output__meta", data.disclaimer || "جایگزین نظر وکیل نیست."));
            output.hidden = false;
            setMessage(message, "مقایسه انجام شد.", false);
          })
          .catch(function (error) {
            setMessage(message, error.message || "مقایسه‌ی اسناد انجام نشد.", true);
          })
          .then(function () {
            busy(false);
          });
      });
    }
  }

  loadStatus();
  bindSearch();
  bindContract();
  bindAsk();
  bindDocs();
})();
