/* منوی کشویی دسته‌بندی‌های سایت — همه‌ی بخش‌ها، خدمات، قوانین، ماشین‌حساب‌ها و ابزارها.
   در همه‌ی صفحه‌ها از روی assets/js/main.js بارگذاری می‌شود؛ بدون وابستگی بیرونی. */
(function () {
  "use strict";

  var doc = document;
  if (doc.getElementById("vk-sitemenu")) return;

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function baseUrl() {
    var self = doc.currentScript || doc.querySelector('script[src*="assets/js/site-menu.js"]');
    var src = self && self.src ? self.src : "";
    var base = src ? src.replace(/assets\/js\/site-menu\.js(?:[?#].*)?$/, "") : "";
    if (base) return base;
    var canonical = doc.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href) {
      try {
        return new URL("/", canonical.href).href;
      } catch (error) {
        /* نشانی نسبی */
      }
    }
    return /\/gh(?:anoon|avanin)\//.test(window.location.pathname || "") ? "../" : "";
  }

  function init() {
    var actions = doc.querySelector(".vk-header__actions");
    if (!actions) return;

    var base = baseUrl();

    function resolve(href) {
      if (/^(?:tel:|mailto:|https?:)/i.test(href)) return href;
      return base + href;
    }

    var groups = [
      {
        title: "خدمات و وکالت",
        items: [
          { label: "وکیل حقوقی و قراردادها در مشهد", href: "vakil-hoghoghi-mashhad.html" },
          { label: "وکیل کیفری در مشهد", href: "vakil-keifari-mashhad.html" },
          { label: "وکیل خانواده در مشهد", href: "vakil-khanevadeh-mashhad.html" },
          { label: "وکیل ملکی و ثبتی در مشهد", href: "vakil-melki-mashhad.html" },
          { label: "وکیل اجرای احکام در مشهد", href: "vakil-ejra-mashhad.html" },
          { label: "وکیل مالیاتی در مشهد", href: "vakil-maliyat-mashhad.html" },
          { label: "وکیل تجاری و شرکت‌ها در مشهد", href: "vakil-tejarat-mashhad.html" },
          { label: "وکیل ارث و وصیت در مشهد", href: "vakil-ers-mashhad.html" },
          { label: "وکیل کار و تأمین اجتماعی در مشهد", href: "vakil-kar-mashhad.html" },
          { label: "وکیل واخواهی، تجدیدنظر و فرجام", href: "vakil-tajdidnazar-mashhad.html" },
          { label: "وکیل اداری و دیوان عدالت اداری", href: "vakil-edari-mashhad.html" },
          { label: "وکیل خانم مشهد و وکیل زن مشهد", href: "vakil-khan-mashhad.html" },
          { label: "راهنمای انتخاب وکیل در مشهد", href: "vakil-behtar-mashhad.html" }
        ]
      },
      {
        title: "قوانین و مواد قانونی",
        items: [
          { label: "مرجع قوانین کشور", href: "ghavanin.html" },
          { label: "جستجوی ماده‌ها و قوانین", href: "ghavanin.html#search" },
          { label: "آرشیو ماده‌های قانونی", href: "ghanoon-archive.html" },
          { label: "همه‌ی ماده‌ها و مقالات قانونی", href: "articles.html" },
          { label: "مقایسه‌ی دو ماده‌ی قانونی", href: "compare.html" }
        ]
      },
      {
        title: "قوانین پرکاربرد",
        items: [
          { label: "قانون مدنی", href: "ghavanin/qm.html" },
          { label: "قانون مجازات اسلامی", href: "ghavanin/qma.html" },
          { label: "قانون آیین دادرسی مدنی", href: "ghavanin/qaadm.html" },
          { label: "قانون آیین دادرسی کیفری", href: "ghavanin/qads.html" },
          { label: "قانون حمایت خانواده", href: "ghavanin/qhk.html" },
          { label: "قانون تجارت", href: "ghavanin/qtj.html" },
          { label: "قانون صدور چک", href: "ghavanin/qchk.html" },
          { label: "قانون کار", href: "ghavanin/qkar.html" },
          { label: "قانون ثبت اسناد و املاک", href: "ghavanin/qth.html" },
          { label: "قانون مالیات‌های مستقیم", href: "ghavanin/qmal.html" },
          { label: "قانون مالیات بر ارزش افزوده", href: "ghavanin/qmav.html" },
          { label: "قانون پیش‌فروش ساختمان", href: "ghavanin/qpf.html" }
        ]
      },
      {
        title: "ماشین‌حساب‌ها",
        items: [
          { label: "ماشین‌حساب‌های حقوقی", href: "mashinhesab.html#calculator-list" },
          { label: "ماشین‌حساب مهریه به نرخ روز", href: "mashinhesab.html#mehrieh" },
          { label: "ماشین‌حساب سهم‌الارث", href: "mashinhesab.html#ers" },
          { label: "ماشین‌حساب خسارت تأخیر تأدیه", href: "mashinhesab.html#khesarat" },
          { label: "ماشین‌حساب اقساط محکوم‌به", href: "mashinhesab.html#aqsat" },
          { label: "ماشین‌حساب هزینه‌ی دادرسی", href: "mashinhesab.html#fees" },
          { label: "ماشین‌حساب دیه", href: "mashinhesab.html#diyah" },
          { label: "ماشین‌حساب مهلت‌های قانونی", href: "mashinhesab.html#mohlat" },
          { label: "تبدیل تاریخ شمسی و میلادی", href: "mashinhesab.html#tabdil" },
          { label: "نمودار شاخص سالانه", href: "mashinhesab.html#cb-chart" }
        ]
      },
      {
        title: "راهنماها و ابزارها",
        items: [
          { label: "رزرو نوبت مشاوره", href: "nobat-mashhad.html" },
          { label: "فرم درخواست مشاوره", href: "index.html#contact" },
          { label: "دادخواست‌ساز مرحله‌ای", href: "dadkhast-saz.html" },
          { label: "ارزیابی آمادگی پرونده", href: "arzyabi-parvande.html" },
          { label: "مسیر پرونده (گام‌به‌گام)", href: "masir-parvande.html" },
          { label: "از کجا شروع کنم؟", href: "shoro.html" },
          { label: "واژه‌نامه‌ی حقوقی", href: "vajename.html" },
          { label: "مرکز سامانه‌های قضایی و دولتی", href: "samaneha.html" },
          { label: "تعرفه و حق الوکاله", href: "tarafe-vekalat.html" },
          { label: "پرسش‌های متداول حقوقی", href: "faq.html" }
        ]
      },
      {
        title: "دفتر و تماس",
        items: [
          { label: "صفحه‌ی اصلی", href: "index.html" },
          { label: "درباره وکیل", href: "about.html" },
          { label: "تماس و نشانی دفتر", href: "index.html#contact" },
          { label: "نقشه‌ی صفحه‌های سایت", href: "site-map.html" },
          { label: "فید RSS", href: "rss.xml" },
          { label: "تماس تلفنی: ۰۹۱۵-۱۱۹-۵۱۹۷", href: "tel:+989151195197" }
        ]
      }
    ];

    /* جایگزینی دکمه‌ی همبرگری صفحه‌ی اصلی یا افزودن دکمه‌ی منو به سربرگ سایر صفحه‌ها */
    var oldBurger = doc.querySelector(".vk-burger");
    if (oldBurger && oldBurger.parentNode) oldBurger.parentNode.removeChild(oldBurger);

    var trigger = el("button", "vk-menu-btn");
    trigger.type = "button";
    trigger.id = "vk-sitemenu-trigger";
    trigger.setAttribute("aria-controls", "vk-sitemenu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", "باز کردن منوی دسته‌بندی‌های سایت");
    trigger.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M4 6h16M4 12h16M4 18h16"/></svg><span>دسته‌بندی‌ها</span>';
    actions.appendChild(trigger);

    var wrapper = el("div", "vk-sitemenu");
    wrapper.id = "vk-sitemenu";
    wrapper.setAttribute("aria-hidden", "true");

    var backdrop = el("div", "vk-sitemenu__backdrop");
    backdrop.setAttribute("data-vk-sitemenu-close", "");

    var panel = el("aside", "vk-sitemenu__panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "vk-sitemenu-title");
    panel.tabIndex = -1;

    var head = el("div", "vk-sitemenu__head");
    var titles = el("div");
    titles.appendChild(el("p", "vk-eyebrow", "منوی سایت"));
    var title = el("h2", "", "دسته‌بندی‌ها");
    title.id = "vk-sitemenu-title";
    titles.appendChild(title);
    head.appendChild(titles);

    var closeBtn = el("button", "vk-sitemenu__close", "بستن");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "بستن منوی دسته‌بندی‌ها");
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var nav = el("nav", "vk-sitemenu__nav");
    nav.setAttribute("aria-label", "همه‌ی بخش‌های سایت");

    var currentPath = window.location.pathname || "";
    var currentFile = currentPath.replace(/\/+$/, "") || "/";

    groups.forEach(function (group) {
      var section = el("section", "vk-sitemenu__group");
      section.appendChild(el("h3", "", group.title));
      var list = el("ul", "vk-sitemenu__list");
      group.items.forEach(function (item) {
        var li = el("li");
        var link = el("a", "", item.label);
        link.href = resolve(item.href);
        if (item.href.indexOf("#") === -1) {
          var linkPath = link.pathname;
          if (
            linkPath === currentPath ||
            (currentPath === "/" && /\/index\.html$/.test(linkPath)) ||
            (currentFile === "/index.html" && /\/index\.html$/.test(linkPath))
          ) {
            link.setAttribute("aria-current", "page");
          }
        }
        li.appendChild(link);
        list.appendChild(li);
      });
      section.appendChild(list);
      nav.appendChild(section);
    });

    panel.appendChild(nav);

    var foot = el("div", "vk-sitemenu__foot");
    var callBtn = el("a", "vk-btn vk-btn--gold", "تماس تلفنی با دفتر");
    callBtn.href = "tel:+989151195197";
    foot.appendChild(callBtn);
    var bookBtn = el("a", "vk-btn vk-btn--ghost", "رزرو نوبت مشاوره");
    bookBtn.href = resolve("nobat-mashhad.html");
    foot.appendChild(bookBtn);
    foot.appendChild(el("p", "vk-sitemenu__note", "همه‌ی بخش‌های سایت در این منو آمده است."));
    panel.appendChild(foot);

    wrapper.appendChild(backdrop);
    wrapper.appendChild(panel);
    doc.body.appendChild(wrapper);

    var lastFocus = null;

    function focusables() {
      return [].slice.call(panel.querySelectorAll('a[href], button:not([disabled])')).filter(function (node) {
        return node.offsetParent !== null || node === closeBtn;
      });
    }

    function openMenu() {
      if (wrapper.classList.contains("is-open")) return;
      lastFocus = doc.activeElement;
      wrapper.classList.add("is-open");
      wrapper.setAttribute("aria-hidden", "false");
      trigger.setAttribute("aria-expanded", "true");
      doc.body.classList.add("vk-sitemenu-open");
      try {
        closeBtn.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
    }

    function closeMenu(returnFocus) {
      if (!wrapper.classList.contains("is-open")) return;
      wrapper.classList.remove("is-open");
      wrapper.setAttribute("aria-hidden", "true");
      trigger.setAttribute("aria-expanded", "false");
      doc.body.classList.remove("vk-sitemenu-open");
      if (returnFocus !== false) {
        var target = lastFocus && typeof lastFocus.focus === "function" ? lastFocus : trigger;
        try {
          target.focus();
        } catch (error) {
          /* تمرکز اختیاری است. */
        }
      }
    }

    trigger.addEventListener("click", function () {
      if (wrapper.classList.contains("is-open")) closeMenu();
      else openMenu();
    });

    closeBtn.addEventListener("click", function () {
      closeMenu();
    });

    backdrop.addEventListener("click", function () {
      closeMenu();
    });

    nav.addEventListener("click", function (event) {
      if (event.target && event.target.closest && event.target.closest("a")) {
        closeMenu(false);
      }
    });

    wrapper.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
        return;
      }
      if (event.key !== "Tab" || !wrapper.classList.contains("is-open")) return;
      var list = focusables();
      if (!list.length) return;
      var first = list[0];
      var last = list[list.length - 1];
      if (event.shiftKey) {
        if (doc.activeElement === first || doc.activeElement === panel) {
          event.preventDefault();
          last.focus();
        }
      } else if (doc.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && wrapper.classList.contains("is-open")) {
        event.preventDefault();
        closeMenu();
      }
    });
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
