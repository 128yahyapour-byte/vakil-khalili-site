/* دسترسی و مسیریابی دفتر — رندر بخش «دسترسی و مسیریابی» در index.html و about.html
   محتوا از assets/js/dastresi-data.js خوانده می‌شود؛ هیچ داده‌ای به جایی ارسال نمی‌شود. */

(function () {
  "use strict";

  function esc(value) {
    var box = document.createElement("div");
    box.textContent = String(value == null ? "" : value);
    return box.innerHTML;
  }

  function buildList(items) {
    var out = "";
    for (var i = 0; i < items.length; i += 1) {
      out +=
        '<li><strong>' + esc(items[i].label) + '</strong>' +
        '<span>' + esc(items[i].text) + '</span></li>';
    }
    return out;
  }

  function render(container) {
    var data = window.VK_DASTRESI;
    if (!data || !data.address) {
      container.hidden = true;
      return;
    }

    var maps = Array.isArray(data.maps) ? data.maps : [];
    var transit = Array.isArray(data.transit) ? data.transit : [];
    var parking = Array.isArray(data.parking) ? data.parking : [];
    var hasSide = transit.length + parking.length > 0;

    var mapsHtml = "";
    for (var m = 0; m < maps.length; m += 1) {
      mapsHtml +=
        '<a class="vk-btn vk-btn--gold" href="' + esc(maps[m].href) +
        '" target="_blank" rel="noopener">' + esc(maps[m].label) + '</a>';
    }

    var sideHtml = "";
    if (hasSide) {
      sideHtml += '<ul class="vk-dastresi__list">';
      if (transit.length) sideHtml += buildList(transit);
      if (parking.length) sideHtml += buildList(parking);
      sideHtml += '</ul>';
    } else {
      sideHtml +=
        '<p class="vk-dastresi__empty">' + esc(data.missingMessage || "") + '</p>';
    }

    container.innerHTML =
      '<div class="vk-dastresi__head">' +
      '<h3 id="dastresi-title">دسترسی و مسیریابی دفتر</h3>' +
      '<p>نشانی دفتر، ساعات پذیرش و پیوند مسیریابی با نشان و گوگل مپ.</p>' +
      '</div>' +
      '<div class="vk-dastresi__grid">' +
      '<div class="vk-dastresi__main">' +
      '<p class="vk-dastresi__addr">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>' +
      '<span>' + esc(data.address) + '</span>' +
      '</p>' +
      '<ul class="vk-dastresi__rows">' +
      '<li><strong>ساعات پذیرش</strong><span>' + esc(data.hours || "") + '</span></li>' +
      '<li><strong>تلفن و واتساپ</strong><a href="' + esc((data.phone && data.phone.href) || "tel:") + '" dir="ltr">' + esc((data.phone && data.phone.label) || "") + '</a></li>' +
      '</ul>' +
      (mapsHtml ? '<div class="vk-dastresi__actions">' + mapsHtml + '</div>' : "") +
      '</div>' +
      '<div class="vk-dastresi__side">' +
      '<h4>دسترسی عمومی و پارکینگ</h4>' +
      sideHtml +
      '</div>' +
      '</div>' +
      '<p class="vk-dastresi__meta">به‌روزرسانی: ' + esc(data.updated || "") + '</p>';

    container.hidden = false;
  }

  function init() {
    var nodes = document.querySelectorAll("[data-vk-dastresi]");
    for (var i = 0; i < nodes.length; i += 1) render(nodes[i]);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
