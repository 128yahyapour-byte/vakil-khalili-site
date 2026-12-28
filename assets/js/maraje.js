/* مراجع قضایی و اداری مشهد — جستجو و فیلتر گروه؛ بدون کتابخانه‌ی بیرونی و بدون ارسال داده */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_MARAJE || {};
  var groups = Array.isArray(data.groups) ? data.groups : [];
  var offices = Array.isArray(data.offices) ? data.offices : [];

  var search = doc.getElementById("maraje-search");
  var chipsBox = doc.getElementById("maraje-groups");
  var list = doc.getElementById("maraje-list");
  var status = doc.getElementById("maraje-status");
  var empty = doc.getElementById("maraje-empty");
  var updated = doc.getElementById("maraje-updated");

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

  function matches(item, tokens) {
    if (!tokens.length) return true;
    var haystack = normalize(
      [item.name, item.address, item.role, item.document, labelOfGroup(item.group)].join(" ")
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
      var count = 0;
      offices.forEach(function (item) {
        if (group.id === "all" || item.group === group.id) count += 1;
      });
      var chip = el("button", "vk-chip", group.label + " (" + faNum(count) + ")");
      chip.type = "button";
      chip.setAttribute("data-maraje-group", group.id);
      chip.setAttribute("aria-pressed", activeGroup === group.id ? "true" : "false");
      chip.addEventListener("click", function () {
        activeGroup = group.id;
        [].slice.call(chipsBox.querySelectorAll("[data-maraje-group]")).forEach(function (other) {
          other.setAttribute("aria-pressed", other === chip ? "true" : "false");
        });
        render();
      });
      chipsBox.appendChild(chip);
    });
  }

  function meta(label, value, dir) {
    if (!value) return null;
    var row = el("p", "vk-maraje__meta");
    row.appendChild(el("strong", "", label + ": "));
    var span = el("span", "", value);
    if (dir) span.setAttribute("dir", dir);
    row.appendChild(span);
    return row;
  }

  function cardNode(item) {
    var li = el("li", "vk-card");
    li.appendChild(el("span", "vk-samaneha__group", "گروه " + labelOfGroup(item.group)));
    li.appendChild(el("h3", "", item.name || ""));

    if (item.role) li.appendChild(el("p", "", item.role));

    var address = meta("نشانی", item.address);
    if (address) li.appendChild(address);

    if (item.phone && item.phone.href && item.phone.label) {
      var row = el("p", "vk-maraje__meta");
      row.appendChild(el("strong", "", "تلفن: "));
      var link = doc.createElement("a");
      link.href = item.phone.href;
      link.textContent = item.phone.label;
      link.setAttribute("dir", "ltr");
      row.appendChild(link);
      li.appendChild(row);
    }

    var docRow = meta("مدرک لازم", item.document);
    if (docRow) li.appendChild(docRow);

    var checkedRow = meta("تاریخ آخرین بررسی", item.checked);
    if (checkedRow) li.appendChild(checkedRow);

    if (item.name) {
      var query = item.name + " مشهد";
      var actions = el("div", "vk-map__actions vk-maraje__actions");

      var neshan = el("a", "vk-btn vk-btn--gold", "مسیریابی در نشان");
      neshan.href = "https://neshan.org/maps/search/" + encodeURIComponent(query);
      neshan.target = "_blank";
      neshan.rel = "noopener";
      neshan.setAttribute("aria-label", "مسیریابی " + item.name + " در نشان در زبانه‌ی تازه");
      actions.appendChild(neshan);

      var gmp = el("a", "vk-btn vk-btn--ghost", "مسیریابی در گوگل مپ");
      gmp.href = "https://maps.google.com/?q=" + encodeURIComponent(query);
      gmp.target = "_blank";
      gmp.rel = "noopener";
      gmp.setAttribute("aria-label", "مسیریابی " + item.name + " در گوگل مپ در زبانه‌ی تازه");
      actions.appendChild(gmp);

      li.appendChild(actions);
    }

    return li;
  }

  function render() {
    var tokens = normalize(search.value).split(" ").filter(Boolean);
    var matched = offices.filter(function (item) {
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
        faNum(matched.length) + " مرجع" + groupLabel + " نمایش داده شد.";
    } else {
      status.textContent =
        "مرجعی با این جستجو" + groupLabel + " پیدا نشد؛ گروه دیگری را انتخاب کنید یا با دفتر تماس بگیرید.";
    }

    if (empty) empty.hidden = matched.length > 0;
  }

  search.addEventListener("input", render);
  search.addEventListener("search", render);
  paintGroupChips();
  render();
})();
