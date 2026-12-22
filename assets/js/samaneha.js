/* مرکز سامانه‌های قضایی و دولتی — جستجو و فیلتر گروه؛ بدون کتابخانه‌ی بیرونی و بدون ارسال داده */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_SAMANEHA || {};
  var groups = Array.isArray(data.groups) ? data.groups : [];
  var systems = Array.isArray(data.systems) ? data.systems : [];

  var search = doc.getElementById("samaneha-search");
  var chipsBox = doc.getElementById("samaneha-groups");
  var list = doc.getElementById("samaneha-list");
  var status = doc.getElementById("samaneha-status");
  var empty = doc.getElementById("samaneha-empty");
  var updated = doc.getElementById("samaneha-updated");

  if (!search || !chipsBox || !list || !status) return;

  var activeGroup = "all";
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  if (updated && data.updated) updated.textContent = data.updated;

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function faNum(value) {
    try {
      return Number(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(value);
    }
  }

  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/ي/g, "ی")
      .replace(/ى/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/ة/g, "ه")
      .replace(/ۀ/g, "ه")
      .replace(/[أإآ]/g, "ا")
      .replace(/[\u200c\u200d\u200e\u200f]/g, " ")
      .replace(/[۰-۹]/g, function (d) {
        return String(FA_DIGITS.indexOf(d));
      })
      .replace(/[٠-٩]/g, function (d) {
        return String(AR_DIGITS.indexOf(d));
      })
      .replace(/\s+/g, " ")
      .trim();
  }

  function labelOfGroup(id) {
    var label = id;
    groups.forEach(function (group) {
      if (group.id === id) label = group.label;
    });
    return label;
  }

  function uniqueSystems() {
    var out = [];
    var seen = {};
    systems.forEach(function (item) {
      if (!item) return;
      var key = String(item.id || item.name + "|" + item.url);
      if (seen[key]) return;
      seen[key] = true;
      out.push(item);
    });
    return out;
  }

  var allSystems = uniqueSystems();

  function matches(item, tokens) {
    if (!tokens.length) return true;
    var haystack = normalize(
      [
        item.name,
        item.domain,
        item.description,
        item.document,
        item.security,
        labelOfGroup(item.group)
      ].join(" ")
    );
    for (var i = 0; i < tokens.length; i += 1) {
      if (haystack.indexOf(tokens[i]) === -1) return false;
    }
    return true;
  }

  function paintGroupChips() {
    while (chipsBox.firstChild) chipsBox.removeChild(chipsBox.firstChild);

    var all = [{ id: "all", label: "همه" }].concat(groups);
    all.forEach(function (group) {
      var chip = el("button", "vk-chip", group.label);
      chip.type = "button";
      chip.setAttribute("data-samaneha-group", group.id);
      chip.setAttribute("aria-pressed", activeGroup === group.id ? "true" : "false");
      chip.addEventListener("click", function () {
        activeGroup = group.id;
        [].slice.call(chipsBox.querySelectorAll("[data-samaneha-group]")).forEach(function (other) {
          other.setAttribute("aria-pressed", other === chip ? "true" : "false");
        });
        render();
      });
      chipsBox.appendChild(chip);
    });
  }

  function cardNode(item) {
    var li = el("li", "vk-card");
    li.appendChild(el("span", "vk-samaneha__group", "گروه " + labelOfGroup(item.group)));
    li.appendChild(el("h3", "", item.name || ""));

    if (item.description) {
      li.appendChild(el("p", "", item.description));
    }

    function meta(label, value) {
      if (!value) return;
      var row = el("p", "vk-samaneha__meta");
      row.appendChild(el("strong", "", label + ": "));
      if (label === "دامنه‌ی رسمی") {
        row.appendChild(el("span", "", value));
        row.lastChild.setAttribute("dir", "ltr");
      } else {
        row.appendChild(doc.createTextNode(value));
      }
      li.appendChild(row);
    }

    meta("دامنه‌ی رسمی", item.domain);
    meta("مدرک لازم", item.document);
    meta("تاریخ آخرین بررسی", item.checked);
    meta("نکته‌ی امنیتی", item.security);

    if (item.url) {
      var link = el("a", "vk-link", "ورود به سامانه‌ی رسمی");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.setAttribute(
        "aria-label",
        "ورود به " + (item.name || "سامانه‌ی رسمی") + " در زبانه‌ی تازه"
      );
      li.appendChild(link);
    }

    return li;
  }

  function render() {
    var tokens = normalize(search.value).split(" ").filter(Boolean);
    var matched = allSystems.filter(function (item) {
      if (activeGroup !== "all" && item.group !== activeGroup) return false;
      return matches(item, tokens);
    });

    while (list.firstChild) list.removeChild(list.firstChild);
    matched.forEach(function (item) {
      list.appendChild(cardNode(item));
    });

    var groupLabel = activeGroup === "all" ? "" : " در گروه " + labelOfGroup(activeGroup);
    if (matched.length) {
      status.textContent =
        faNum(matched.length) + " سامانه" + groupLabel + " نمایش داده شد.";
    } else {
      status.textContent =
        "سامانه‌ای با این جستجو" + groupLabel + " پیدا نشد؛ گروه دیگری را انتخاب کنید یا با دفتر تماس بگیرید.";
    }

    if (empty) empty.hidden = matched.length > 0;
  }

  search.addEventListener("input", render);
  search.addEventListener("search", render);
  paintGroupChips();
  render();
})();
