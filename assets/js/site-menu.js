/* منوی کشویی دسته‌بندی‌های سایت — قوانین، ماشین‌حساب‌ها و ابزارها.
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
      {title: 'شروع و مشاوره', items: [
        {label:'از کجا شروع کنم؟',href:'shoro.html'}, {label:'رزرو مشاوره',href:'nobat-mashhad.html'},
        {label:'هزینه‌ها و تعرفه',href:'tarafe-vekalat.html'}, {label:'ذخیره‌های این دستگاه',href:'parvande-man.html'}
      ]},
      {title:'موضوعات حقوقی',items:[['خانواده و مهریه','khanevadeh'],['چک و بدهی','hoghoghi'],['ملک و اجاره','melki'],['کیفری','keifari'],['ارث و وصیت','ers'],['کار و بیمه','kar'],['تجارت و قرارداد','tejarat'],['مالیات','maliyat'],['امور اداری','edari'],['اعتراض','tajdidnazar'],['اجرای حکم','ejra']].map(function(pair){return {label:pair[0],href:'vakil-'+pair[1]+'-mashhad.html'};})},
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
          { label: "پرسش‌های متداول حقوقی", href: "faq.html" },
          { label: "جستجوی هوشمند و دستیار حقوقی", href: "ai-assistant.html" }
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
    var header = actions.closest('.vk-header');
    var links = el('nav', 'garden-nav');
    links.setAttribute('aria-label','دسترسی سریع');
    [['موضوعات حقوقی','index.html#topics'],['ابزارها','mashinhesab.html#calculator-list'],['مقالات و قوانین','articles.html'],['تعرفه','tarafe-vekalat.html'],['درباره و تماس','about.html']].forEach(function (row) {
      var link = el('a','',row[0]);
      link.href = resolve(row[1]);
      if (!link.hash && link.pathname === location.pathname) link.setAttribute('aria-current','page');
      links.appendChild(link);
    });
    actions.before(links);
    var book = el('a','garden-book','رزرو مشاوره');
    book.href = resolve('nobat-mashhad.html');
    actions.appendChild(book);
    if (header) header.classList.add('garden-header');
    var footer = doc.querySelector('.vk-footer__bottom');
    if (footer) {
      var columns = el('nav','garden-footer');
      columns.setAttribute('aria-label','پیوندهای پایانی');
      var compact = matchMedia('(max-width: 700px)');
      [['خدمات', [['درخواست مشاوره','nobat-mashhad.html'],['تعرفه و هزینه','tarafe-vekalat.html'],['موضوعات حقوقی','index.html#topics'],['از کجا شروع کنم؟','shoro.html']]],['ابزارها',[['ماشین‌حساب‌ها','mashinhesab.html'],['دادخواست‌ساز','dadkhast-saz.html'],['مدارک پرونده','masir-parvande.html'],['سامانه‌های رسمی','samaneha.html'],['ذخیره‌های این دستگاه','parvande-man.html']]],['مطالعه',[['مقالات و راهنماها','articles.html'],['مرجع قوانین','ghavanin.html'],['واژه‌نامه','vajename.html'],['پرسش‌های متداول','faq.html'],['نقشه کامل سایت','site-map.html']]],['دفتر و تماس',[['درباره هاله خلیلی','about.html'],['نشانی و ساعات پذیرش','index.html#contact'],['مراجع مشهد','maraje-mashhad.html']]]].forEach(function (group,i) {
        var column = el('details');
        column.open = !compact.matches || i === 3;
        column.appendChild(el('summary','',group[0]));
        group[1].forEach(function (row) {
          var a = el('a','',row[0]); a.href = resolve(row[1]); column.appendChild(a);
        });
        if (i === 3) {
          var phone = doc.querySelector('.vk-footer a[href^="tel:"], .vk-header a[href^="tel:"]');
          if (phone) { var tel = el('a','',phone.href.slice(4)); tel.dir='ltr'; tel.href=phone.href; column.appendChild(tel); }
        }
        columns.appendChild(column);
      });
      footer.before(columns);
    }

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
      var section = el('details', 'vk-sitemenu__group');
      section.open = group === groups[0];
      section.appendChild(el('summary', '', group.title));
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

    var search = el('button', 'vk-btn vk-btn--gold', 'جستجو در سایت');
    search.type = 'button';
    search.onclick = function () { closeMenu(); actions.querySelector('.vk-search__btn').click(); };
    if (actions.querySelector('.vk-search__btn')) nav.prepend(search);
    panel.appendChild(nav);
    doc.addEventListener('garden-search', function () { closeMenu(false); });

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
      return [].slice.call(panel.querySelectorAll('summary, a[href], button:not([disabled])')).filter(function (node) {
        return (node.offsetParent !== null || node === closeBtn) && !node.closest('details:not([open])');
      });
    }

    var firstList = nav.querySelector('ul');
    var checked = false;
    function onlineServices() {
      if (checked) return;
      checked = true;
      [['shop/products','published','فروشگاه','shop.html'],['contracts/templates','items','قراردادساز','contract.html']].forEach(async function (row) {
        try {
          var response = await fetch(resolve('api/'+row[0]));
          if (!response.ok) return;
          var data = await response.json();
          if (!data[row[1]]?.length) return;
          var link = el('a','',row[2]); link.href = resolve(row[3]);
          var li = el('li'); li.appendChild(link); firstList.appendChild(li);
        } catch (_) { /* Static deployment: no server services. */ }
      });
    }
    function openMenu() {
      onlineServices();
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
