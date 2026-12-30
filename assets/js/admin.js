/* پنل مدیریت اختصاصی دفتر وکالت خلیلی — کلاینت بدون کتابخانه‌ی بیرونی
 * ورود با نام کاربری/رمز عبور؛ نشست با کوکی HttpOnly و نشان CSRF.
 * هیچ داده‌ای به سرویس بیرونی فرستاده نمی‌شود.
 */

(function () {
  "use strict";

  var doc = document;

  /* ---------- وضعیت ---------- */

  var state = {
    user: null,
    csrf: "",
    view: "dashboard",
    entity: "",
    items: [],
    editing: null,
    saveHandler: null,
    posts: { items: [], page: 1, pages: 1, total: 0, q: "", category: "" },
    pages: { items: [], total: 0, stats: {}, q: "" },
  };

  var ROLE_LABELS = { admin: "مدیر", editor: "ویرایشگر", support: "پشتیبان" };
  var ROLE_PERMS = {
    admin: ["content:read", "content:write", "content:tasks", "shop:read", "shop:write", "payments:refund", "entities:write", "report:read", "audit:read", "backup", "users"],
    editor: ["content:read", "content:write", "content:tasks", "shop:read", "report:read"],
    support: ["content:read", "shop:read", "report:read"],
  };

  var POST_CATEGORIES = {
    khanevadeh: "خانواده",
    keifari: "کیفری",
    hoghoghi: "حقوقی",
    melki: "ملکی",
  };

  function can(permission) {
    var role = state.user && state.user.role;
    return (ROLE_PERMS[role] || []).indexOf(permission) !== -1;
  }

  /* ---------- ابزارهای کوچک ---------- */

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null && text !== "") node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function faNum(value) {
    try {
      return Number(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(value);
    }
  }

  function moneyIRR(amount) {
    return faNum(amount || 0) + " ریال";
  }

  function faDate(iso) {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("fa-IR", { dateStyle: "long" }).format(new Date(iso));
    } catch (error) {
      return String(iso).slice(0, 10);
    }
  }

  function showStatus(text, isError) {
    var node = doc.getElementById("admin-status");
    if (!node) return;
    node.textContent = text || "";
    node.style.color = isError ? "var(--vk-seal)" : "";
  }

  function makeInput(type, id, value, placeholder) {
    var input = doc.createElement("input");
    input.className = "vk-filter__input";
    input.type = type || "text";
    if (id) input.id = id;
    input.value = value == null ? "" : String(value);
    if (placeholder) input.placeholder = placeholder;
    return input;
  }

  function makeTextarea(id, value, rows, placeholder) {
    var input = doc.createElement("textarea");
    input.className = "vk-filter__input";
    if (id) input.id = id;
    input.rows = rows || 3;
    input.value = value == null ? "" : String(value);
    if (placeholder) input.placeholder = placeholder;
    return input;
  }

  function makeSelect(id, options, value) {
    var select = doc.createElement("select");
    select.className = "vk-filter__input";
    if (id) select.id = id;
    (options || []).forEach(function (option) {
      var opt = doc.createElement("option");
      if (typeof option === "string") {
        opt.value = option;
        opt.textContent = option;
      } else {
        opt.value = option.value;
        opt.textContent = option.label;
      }
      if (value != null && value === opt.value) opt.selected = true;
      select.appendChild(opt);
    });
    return select;
  }

  function formField(labelText, control, hint) {
    var box = el("div", "vk-field vk-field--full");
    var label = el("label", "", labelText);
    if (control.id) label.setAttribute("for", control.id);
    box.appendChild(label);
    box.appendChild(control);
    if (hint) box.appendChild(el("p", "vk-admin__hint", hint));
    return box;
  }

  function openEditorShell(titleText) {
    var form = doc.getElementById("admin-form");
    clear(form);
    form.appendChild(el("p", "vk-admin__edittitle", titleText));
    var editor = doc.getElementById("admin-editor");
    editor.hidden = false;
    try {
      editor.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      /* بدون اسکرول هم کار می‌کند */
    }
    return form;
  }

  function closeEditor() {
    doc.getElementById("admin-editor").hidden = true;
    state.saveHandler = null;
    state.editing = null;
  }

  /* ---------- ارتباط با سرور ---------- */

  async function api(path, options) {
    options = options || {};
    var headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    var method = (options.method || "GET").toUpperCase();
    if (state.csrf && method !== "GET" && method !== "HEAD") headers["X-CSRF-Token"] = state.csrf;
    var response;
    try {
      response = await fetch(path, Object.assign({ credentials: "same-origin" }, options, { headers: headers }));
    } catch (error) {
      return { ok: false, status: 0, body: { error: "network", message: "ارتباط با سرور برقرار نشد." } };
    }
    var body = {};
    try {
      body = await response.json();
    } catch (error) {
      body = {};
    }
    if (response.status === 401 && state.user) {
      state.user = null;
      state.csrf = "";
      showLogin("نشست شما منقضی شده است؛ دوباره وارد شوید.");
    }
    return { ok: response.ok, status: response.status, body: body };
  }

  function errorMessage(result, fallback) {
    return (result && result.body && result.body.message) || fallback || "عملیات انجام نشد.";
  }

  /* ---------- ورود و نشست ---------- */

  function showLogin(message) {
    doc.getElementById("admin-boot").hidden = true;
    doc.getElementById("admin-app").hidden = true;
    doc.getElementById("admin-logout").hidden = true;
    doc.getElementById("admin-user-badge").hidden = true;
    doc.getElementById("admin-login").hidden = false;
    var status = doc.getElementById("admin-login-status");
    status.textContent = message || "";
    var username = doc.getElementById("login-username");
    if (username && !username.value) username.focus();
  }

  function enterApp(user) {
    state.user = user;
    doc.getElementById("admin-boot").hidden = true;
    doc.getElementById("admin-login").hidden = true;
    doc.getElementById("admin-app").hidden = false;
    doc.getElementById("admin-logout").hidden = false;
    var badge = doc.getElementById("admin-user-badge");
    badge.hidden = false;
    badge.textContent = (user.username || "") + " — " + (user.roleLabel || ROLE_LABELS[user.role] || user.role);
    buildNav();
    state.view = "dashboard";
    render();
  }

  function initLogin() {
    doc.getElementById("admin-login-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var username = doc.getElementById("login-username").value.trim();
      var password = doc.getElementById("login-password").value;
      var status = doc.getElementById("admin-login-status");
      if (!username || !password) {
        status.textContent = "نام کاربری و رمز عبور را وارد کنید.";
        return;
      }
      status.textContent = "در حال ورود…";
      api("/api/admin/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username, password: password }),
      }).then(function (result) {
        if (!result.ok) {
          status.textContent = errorMessage(result, "ورود ناموفق بود.");
          if (result.status === 503) {
            status.textContent = "حساب مدیر هنوز تنظیم نشده است؛ رمز ADMIN_PASSWORD را در تنظیمات سرور ثبت کنید.";
          }
          return;
        }
        state.csrf = result.body.csrfToken || "";
        doc.getElementById("login-password").value = "";
        status.textContent = "";
        enterApp(result.body.user);
      });
    });

    doc.getElementById("admin-logout").addEventListener("click", function () {
      api("/api/admin/auth/logout", { method: "POST" }).then(function () {
        state.user = null;
        state.csrf = "";
        showLogin("از پنل خارج شدید.");
      });
    });

    api("/api/admin/session").then(function (result) {
      if (result.ok) {
        state.csrf = result.body.csrfToken || "";
        enterApp(result.body.user);
      } else {
        showLogin("");
      }
    });
  }

  /* ---------- ناوبری ---------- */

  var ENTITIES = {
    categories: {
      label: "دسته‌ها",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "نامک", type: "text" },
        { label: "توضیح", type: "textarea" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    knowledge: {
      label: "مخزن دانش",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "خلاصه", type: "textarea" },
        { label: "نام منبع", type: "text" },
        { label: "نشانی منبع", type: "text" },
        { label: "حوزه حقوقی", type: "text" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
        { label: "آخرین بازبینی (YYYY-MM-DD)", type: "text" },
      ],
    },
    templates: {
      label: "قالب‌های قرارداد",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "دسته", type: "select", options: ["قراردادهای ملکی", "قراردادهای تجاری", "اوراق قضایی"] },
        { label: "توضیح", type: "textarea" },
        { label: "نسخه", type: "text" },
        { label: "نام فایل", type: "text" },
        { label: "وضعیت", type: "select", options: ["draft", "approved", "archived"] },
      ],
    },
    services: {
      label: "خدمات",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "نوع", type: "select", options: ["تنظیم سند", "بررسی سند", "سایر"] },
        { label: "توضیح", type: "textarea" },
        { label: "مدل قیمت", type: "select", options: ["fixed", "quote"] },
        { label: "مبلغ (تومان)", type: "number" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    consultations: {
      label: "مشاوره‌ها",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "شیوه", type: "select", options: ["تلفنی", "تصویری", "متنی", "سازمانی"] },
        { label: "مدت (دقیقه)", type: "number" },
        { label: "مبلغ (تومان)", type: "number" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    customers: {
      label: "مشتریان",
      fields: [
        { label: "نام", type: "text" },
        { label: "شماره تماس", type: "text" },
        { label: "رایانامه", type: "text" },
        { label: "نوع", type: "select", options: ["حقیقی", "سازمانی"] },
        { label: "یادداشت", type: "textarea" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    organizations: {
      label: "سازمان‌ها",
      fields: [
        { label: "نام سازمان", type: "text" },
        { label: "رابط تماس", type: "text" },
        { label: "شماره تماس", type: "text" },
        { label: "رایانامه", type: "text" },
        { label: "تعداد کاربر", type: "number" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    library: {
      label: "کتابخانه",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "پدیدآور", type: "text" },
        { label: "نوع", type: "select", options: ["کتاب الکترونیکی", "راهنما"] },
        { label: "مبلغ (تومان)", type: "number" },
        { label: "نام فایل", type: "text" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    courses: {
      label: "دوره‌ها",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "تعداد درس", type: "number" },
        { label: "مدت (دقیقه)", type: "number" },
        { label: "مبلغ (تومان)", type: "number" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    tools: {
      label: "ابزارها",
      fields: [
        { label: "عنوان", type: "text" },
        { label: "نشانی", type: "text" },
        { label: "توضیح", type: "textarea" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    discounts: {
      label: "تخفیف‌ها",
      fields: [
        { label: "کد تخفیف", type: "text" },
        { label: "درصد", type: "number" },
        { label: "مبلغ ثابت (ریال)", type: "number" },
        { label: "شروع (YYYY-MM-DD)", type: "text" },
        { label: "پایان (YYYY-MM-DD)", type: "text" },
        { label: "سقف استفاده", type: "number" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
    roles: {
      label: "نقش‌ها",
      fields: [
        { label: "عنوان نقش", type: "text" },
        { label: "مجوزها (با ویرگول)", type: "textarea" },
        { label: "اعضا (با ویرگول)", type: "textarea" },
        { label: "وضعیت", type: "select", options: ["active", "inactive", "draft", "approved", "archived"] },
      ],
    },
  };

  var SPECIAL = { products: "محصولات", payments: "پرداخت‌ها", invoices: "فاکتورها" };

  var TEXT = {
    statusLabels: {
      paid: "پرداخت‌شده",
      pending: "در انتظار پرداخت",
      failed: "ناموفق",
      refunded: "بازگشت‌شده",
      verifying: "در حال تأیید",
      active: "فعال",
      inactive: "غیرفعال",
      draft: "پیش‌نویس",
      approved: "تأییدشده",
      archived: "بایگانی",
    },
    confirmDelete: "این عملیات حساس است و رکورد برای همیشه حذف می‌شود و در لاگ ثبت می‌گردد. ادامه می‌دهید؟",
    confirmPublish: "انتشار محصول یعنی فروش عمومی با قیمت ثبت‌شده؛ این عملیات در لاگ ثبت می‌شود. ادامه می‌دهید؟",
    confirmUnpublish: "برداشتن محصول از ویترین در لاگ ثبت می‌شود. ادامه می‌دهید؟",
    confirmRefund: "بازگشت وجه وضعیت پرداخت را به «بازگشت‌شده» تغییر می‌دهد و در لاگ ثبت می‌شود. مطمئن هستید؟",
    noRecords: "رکوردی ثبت نشده است.",
  };

  var VIEW_META = {
    dashboard: { title: "داشبورد مدیریت", subtitle: "خلاصه‌ی وضعیت سایت، محتوا و فروشگاه" },
    posts: { title: "ماده‌های قانونی", subtitle: "جستجو، ویرایش و ایجاد ماده‌های قانونی سایت" },
    pages: { title: "صفحه‌ها و سئو", subtitle: "عنوان و توضیح متای صفحه‌های ریشه‌ی سایت" },
    tasks: { title: "ابزارهای بازسازی", subtitle: "اجرای ساخت صفحه‌ها، مرجع قوانین، مخزن دانش و بررسی سایت" },
    products: { title: "محصولات فروشگاه", subtitle: "قیمت، فایل و انتشار محصولات تأییدشده‌ی کاتالوگ" },
    payments: { title: "پرداخت‌ها", subtitle: "سفارش‌ها و وضعیت تراکنش‌ها" },
    invoices: { title: "فاکتورها", subtitle: "فهرست فاکتورهای صادرشده" },
    report: { title: "گزارش فروش و عملکرد", subtitle: "خلاصه‌ی فروش، محصولات و محتوا" },
    audit: { title: "لاگ عملیات", subtitle: "رویدادهای حساس پنل مدیریت" },
    backup: { title: "پشتیبان‌گیری و بازیابی", subtitle: "دریافت نسخه‌ی پشتیبان داده‌ها و بازگردانی آن" },
    users: { title: "کاربران پنل", subtitle: "مدیریت حساب‌های مدیریتی و نقش‌ها" },
    account: { title: "حساب من", subtitle: "تغییر رمز عبور و مشخصات نشست" },
  };

  function navGroups() {
    var groups = [];
    var main = [
      { id: "dashboard", label: "داشبورد" },
      { id: "posts", label: "ماده‌های قانونی" },
      { id: "pages", label: "صفحه‌ها و سئو" },
    ];
    if (can("content:tasks")) main.push({ id: "tasks", label: "ابزارهای بازسازی" });
    groups.push({ title: "مدیریت سایت", id: "admin-nav-main", items: main });

    if (can("shop:read")) {
      groups.push({
        title: "فروشگاه",
        id: "admin-nav-shop",
        items: [
          { id: "products", label: "محصولات" },
          { id: "payments", label: "پرداخت‌ها" },
          { id: "invoices", label: "فاکتورها" },
        ],
      });
    }

    var data = [];
    if (can("entities:write")) {
      Object.keys(ENTITIES).forEach(function (name) {
        data.push({ id: name, label: ENTITIES[name].label });
      });
    }
    if (can("report:read")) data.push({ id: "report", label: "گزارش فروش و عملکرد" });
    if (can("audit:read")) data.push({ id: "audit", label: "لاگ عملیات" });
    if (can("backup")) data.push({ id: "backup", label: "پشتیبان‌گیری" });
    if (can("users")) data.push({ id: "users", label: "کاربران پنل" });
    data.push({ id: "account", label: "حساب من" });
    groups.push({ title: "داده‌ها و گزارش", id: "admin-nav-data", items: data });
    return groups;
  }

  function buildNav() {
    navGroups().forEach(function (group) {
      var list = doc.getElementById(group.id);
      if (!list) return;
      clear(list);
      group.items.forEach(function (item) {
        var li = el("li");
        var button = el("button", "vk-admin__link", item.label);
        button.type = "button";
        button.setAttribute("data-admin-view", item.id);
        button.addEventListener("click", function () {
          state.view = item.id;
          render();
        });
        li.appendChild(button);
        list.appendChild(li);
      });
    });
  }

  /* ---------- داشبورد ---------- */

  function statCard(label, value, hint) {
    var card = el("article", "vk-admin__stat");
    card.appendChild(el("p", "vk-admin__stat-label", label));
    card.appendChild(el("p", "vk-admin__stat-value", value));
    if (hint) card.appendChild(el("p", "vk-admin__stat-hint", hint));
    return card;
  }

  async function renderDashboard() {
    var view = doc.getElementById("admin-view");
    clear(view);
    view.appendChild(el("p", "vk-contact__note", "در حال بارگذاری…"));
    var result = await api("/api/admin/overview");
    clear(view);
    if (!result.ok) {
      view.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت اطلاعات داشبورد ممکن نشد.")));
      return;
    }
    var d = result.body || {};
    var content = d.content || {};
    var products = d.products || {};
    var sales = d.sales || {};
    var system = d.system || {};

    var grid = el("div", "vk-admin__stats");
    grid.appendChild(statCard("ماده‌های قانونی (JSON)", faNum(content.posts || 0), "صفحه‌ی ghanoon: " + faNum(content.ghanoonPages || 0)));
    grid.appendChild(statCard("صفحه‌های سایت", faNum(content.pages || 0), "صفحه‌ی مرجع قوانین: " + faNum(content.laws || 0)));
    grid.appendChild(statCard("محصولات منتشرشده", faNum(products.published || 0), "تأییدشده در کاتالوگ: " + faNum(products.verified || 0)));
    grid.appendChild(statCard("سفارش‌ها", faNum(sales.orders || 0), "پرداخت‌شده: " + faNum(sales.paid || 0)));
    grid.appendChild(statCard("درآمد فروش", moneyIRR(sales.revenueIRR || 0), "بر پایه‌ی سفارش‌های پرداخت‌شده"));
    grid.appendChild(statCard("کاربران پنل", faNum(system.users || 0), system.authConfigured ? "ورود فعال است" : "رمز مدیر تنظیم نشده"));
    view.appendChild(grid);

    var systemCard = el("div", "vk-panel vk-admin__section");
    systemCard.appendChild(el("h2", "vk-admin__section-title", "وضعیت سامانه"));
    var list = el("ul", "vk-admin__checklist");
    function item(text, ok) {
      var li = el("li", ok ? "" : "vk-admin__checklist-bad", (ok ? "✔ " : "✖ ") + text);
      list.appendChild(li);
    }
    item("ذخیره‌سازی داده‌ی پنل قابل نوشتن است", !!system.dataWritable);
    item("حساب مدیر پیکربندی شده است", !!system.authConfigured);
    item("دستیار هوش مصنوعی فعال است", !!system.aiEnabled);
    item("موتور اجرا: Node.js — نسخه‌ی سامانه: " + (system.version || "—"), true);
    systemCard.appendChild(list);
    view.appendChild(systemCard);

    var quick = el("div", "vk-panel vk-admin__section");
    quick.appendChild(el("h2", "vk-admin__section-title", "دسترسی سریع"));
    var actions = el("div", "vk-hero__actions");
    function quickButton(label, viewId) {
      var button = el("button", "vk-btn vk-btn--ghost", label);
      button.type = "button";
      button.addEventListener("click", function () {
        state.view = viewId;
        render();
      });
      actions.appendChild(button);
    }
    quickButton("ماده‌های قانونی", "posts");
    quickButton("صفحه‌ها و سئو", "pages");
    if (can("content:tasks")) quickButton("ابزارهای بازسازی", "tasks");
    if (can("shop:read")) quickButton("پرداخت‌ها", "payments");
    var siteLink = el("a", "vk-btn vk-btn--ghost", "مشاهده‌ی سایت");
    siteLink.href = "index.html";
    actions.appendChild(siteLink);
    quick.appendChild(actions);
    view.appendChild(quick);
  }

  /* ---------- ماده‌های قانونی ---------- */

  function renderPostsView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var toolbar = el("div", "vk-admin__toolbar");
    var search = makeInput("search", "posts-search", state.posts.q, "جستجو در عنوان، قانون، ماده یا نشانی…");
    search.setAttribute("aria-label", "جستجوی ماده‌ها");
    var categoryOptions = [{ value: "", label: "همه‌ی دسته‌ها" }];
    Object.keys(POST_CATEGORIES).forEach(function (key) {
      categoryOptions.push({ value: key, label: POST_CATEGORIES[key] });
    });
    var category = makeSelect("posts-category", categoryOptions, state.posts.category);
    category.setAttribute("aria-label", "دسته‌بندی");
    var searchBtn = el("button", "vk-btn vk-btn--ghost", "جستجو");
    searchBtn.type = "button";
    var resetBtn = el("button", "vk-btn vk-btn--ghost", "پاک‌کردن");
    resetBtn.type = "button";
    toolbar.appendChild(search);
    toolbar.appendChild(category);
    toolbar.appendChild(searchBtn);
    toolbar.appendChild(resetBtn);
    if (can("content:write")) {
      var addBtn = el("button", "vk-btn vk-btn--gold", "ماده‌ی تازه");
      addBtn.type = "button";
      addBtn.addEventListener("click", function () {
        openPostEditor(null);
      });
      toolbar.appendChild(addBtn);
    }
    view.appendChild(toolbar);

    var meta = el("p", "vk-contact__note", "برای شروع تایپ کنید یا دکمه‌ی جستجو را بزنید.");
    view.appendChild(meta);
    var tableBox = el("div", "vk-admin__tablebox");
    view.appendChild(tableBox);
    var pager = el("div", "vk-admin__pager");
    view.appendChild(pager);

    function submitSearch() {
      state.posts.q = search.value.trim();
      state.posts.category = category.value;
      state.posts.page = 1;
      loadPosts();
    }
    searchBtn.addEventListener("click", submitSearch);
    search.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        submitSearch();
      }
    });
    category.addEventListener("change", submitSearch);
    resetBtn.addEventListener("click", function () {
      state.posts.q = "";
      state.posts.category = "";
      state.posts.page = 1;
      renderPostsView();
    });

    async function loadPosts() {
      clear(tableBox);
      tableBox.appendChild(el("p", "vk-contact__note", "در حال بارگذاری…"));
      var params = new URLSearchParams();
      params.set("page", String(state.posts.page));
      params.set("limit", "25");
      if (state.posts.q) params.set("q", state.posts.q);
      if (state.posts.category) params.set("category", state.posts.category);
      var result = await api("/api/admin/content/posts?" + params.toString());
      clear(tableBox);
      clear(pager);
      if (!result.ok) {
        tableBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت فهرست ماده‌ها ممکن نشد.")));
        return;
      }
      var data = result.body || {};
      state.posts.items = data.items || [];
      state.posts.total = data.total || 0;
      state.posts.pages = data.pages || 1;
      state.posts.page = data.page || 1;
      meta.textContent = state.posts.total
        ? faNum(state.posts.total) + " ماده — صفحه‌ی " + faNum(state.posts.page) + " از " + faNum(state.posts.pages)
        : "ماده‌ای با این شرایط پیدا نشد.";

      var wrap = el("div", "vk-admin__tablewrap");
      var table = el("table", "vk-admin__table");
      var thead = doc.createElement("thead");
      var headRow = doc.createElement("tr");
      ["عنوان", "قانون و ماده", "دسته", "تاریخ انتشار", "صفحه", "عملیات"].forEach(function (column) {
        var th = doc.createElement("th");
        th.textContent = column;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = doc.createElement("tbody");
      state.posts.items.forEach(function (row) {
        var tr = doc.createElement("tr");
        var tdTitle = doc.createElement("td");
        tdTitle.appendChild(el("strong", "", row.title || row.slug));
        var slugLine = el("div", "vk-admin__muted", row.slug);
        tdTitle.appendChild(slugLine);
        tr.appendChild(tdTitle);
        var tdLaw = doc.createElement("td");
        tdLaw.textContent = (row.law || "") + " — " + (row.article || "");
        tr.appendChild(tdLaw);
        var tdCat = doc.createElement("td");
        tdCat.textContent = row.categoryLabel || POST_CATEGORIES[row.category] || row.category || "—";
        tr.appendChild(tdCat);
        var tdDate = doc.createElement("td");
        tdDate.textContent = row.publishDate || "—";
        tr.appendChild(tdDate);
        var tdPage = doc.createElement("td");
        tdPage.appendChild(el("span", "vk-shop-badge " + (row.hasPage ? "vk-shop-badge--paid" : "vk-shop-badge--failed"), row.hasPage ? "دارد" : "ندارد"));
        tr.appendChild(tdPage);
        var tdActions = doc.createElement("td");
        tdActions.className = "vk-admin__row-actions";
        var editBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "ویرایش");
        editBtn.type = "button";
        editBtn.addEventListener("click", function () {
          openPostEditor(row.slug);
        });
        tdActions.appendChild(editBtn);
        if (row.hasPage) {
          var viewLink = el("a", "vk-btn vk-btn--ghost vk-admin__mini", "مشاهده");
          viewLink.href = "ghanoon/" + encodeURIComponent(row.slug) + ".html";
          viewLink.target = "_blank";
          viewLink.rel = "noopener";
          tdActions.appendChild(viewLink);
        }
        if (can("content:tasks") && row.hasPage) {
          var rebuildBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "بازسازی");
          rebuildBtn.type = "button";
          rebuildBtn.addEventListener("click", async function () {
            rebuildBtn.disabled = true;
            showStatus("در حال بازسازی صفحه‌ی " + row.slug + "…");
            var task = await runTask("rebuild-pages", { slug: row.slug });
            rebuildBtn.disabled = false;
            if (task.ok && task.body && task.body.ok) {
              showStatus("صفحه‌ی " + row.slug + " بازسازی شد.");
            } else {
              showStatus("بازسازی انجام نشد: " + taskOutputSummary(task), true);
            }
          });
          tdActions.appendChild(rebuildBtn);
        }
        tr.appendChild(tdActions);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      tableBox.appendChild(wrap);

      var prev = el("button", "vk-btn vk-btn--ghost", "صفحه‌ی قبل");
      prev.type = "button";
      prev.disabled = state.posts.page <= 1;
      prev.addEventListener("click", function () {
        state.posts.page -= 1;
        loadPosts();
      });
      var next = el("button", "vk-btn vk-btn--ghost", "صفحه‌ی بعد");
      next.type = "button";
      next.disabled = state.posts.page >= state.posts.pages;
      next.addEventListener("click", function () {
        state.posts.page += 1;
        loadPosts();
      });
      pager.appendChild(prev);
      pager.appendChild(next);
    }

    loadPosts();
  }

  async function runTask(taskId, body) {
    return api("/api/admin/content/tasks/" + encodeURIComponent(taskId) + "/run", {
      method: "POST",
      body: JSON.stringify(body || {}),
    });
  }

  function taskOutputSummary(result) {
    if (!result || !result.ok) return errorMessage(result, "خطا در ارتباط با سرور");
    var body = result.body || {};
    var output = (body.stderr || body.stdout || "").trim();
    if (body.ok) return "انجام شد.";
    return "کد خروج " + (body.code != null ? body.code : "?") + (output ? " — " + output.split("\n")[0].slice(0, 160) : "");
  }

  function faqEditorRow(faqRows, faqBox, question, answer) {
    var row = el("div", "vk-admin__faqrow");
    var q = makeInput("text", "", question || "", "پرسش");
    var a = makeTextarea("", answer || "", 2, "پاسخ");
    var remove = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف");
    remove.type = "button";
    remove.addEventListener("click", function () {
      if (row.parentNode) row.parentNode.removeChild(row);
      var index = faqRows.indexOf(entry);
      if (index !== -1) faqRows.splice(index, 1);
    });
    row.appendChild(q);
    row.appendChild(a);
    row.appendChild(remove);
    var entry = { row: row, q: q, a: a };
    faqRows.push(entry);
    faqBox.appendChild(row);
  }

  async function openPostEditor(slug) {
    var post;
    var hasPage = false;
    if (slug) {
      showStatus("در حال دریافت ماده…");
      var result = await api("/api/admin/content/posts/" + encodeURIComponent(slug));
      if (!result.ok) {
        showStatus(errorMessage(result, "دریافت ماده ممکن نشد."), true);
        return;
      }
      post = result.body.post || {};
      hasPage = !!result.body.hasPage;
      showStatus("");
    } else {
      post = {
        slug: "",
        title: "",
        law: "",
        article: "",
        topic: "",
        category: "hoghoghi",
        publishDate: new Date().toISOString().slice(0, 10),
        metaDescription: "",
        cardSummary: "",
        articleText: "",
        simple: ["", ""],
        points: ["", ""],
        exampleTitle: "",
        exampleText: "",
        faq: [{ q: "", a: "" }, { q: "", a: "" }],
        keywords: "",
        imageCaption: "",
      };
    }
    var isNew = !slug;
    state.editing = { type: "post", slug: slug || null };
    var form = openEditorShell(isNew ? "ماده‌ی قانونی تازه" : "ویرایش ماده‌ی " + slug);

    var slugInput = makeInput("text", "post-slug", post.slug || "", "مثلاً qm-1082");
    if (!isNew) slugInput.readOnly = true;
    var titleInput = makeInput("text", "post-title", post.title || "");
    var lawInput = makeInput("text", "post-law", post.law || "", "مثلاً قانون مدنی");
    var articleInput = makeInput("text", "post-article", post.article || "", "مثلاً ماده ۱۰۸۲");
    var topicInput = makeInput("text", "post-topic", post.topic || "");
    var categorySelect = makeSelect("post-category", Object.keys(POST_CATEGORIES).map(function (key) {
      return { value: key, label: POST_CATEGORIES[key] };
    }), post.category || "hoghoghi");
    var dateInput = makeInput("text", "post-date", post.publishDate || "", "YYYY-MM-DD");
    var metaInput = makeTextarea("post-meta", post.metaDescription || "", 2);
    var summaryInput = makeTextarea("post-summary", post.cardSummary || "", 2);
    var articleTextInput = makeTextarea("post-article-text", post.articleText || "", 5);
    var simpleInput = makeTextarea("post-simple", (post.simple || []).join("\n"), 5, "هر خط یک بند");
    var pointsInput = makeTextarea("post-points", (post.points || []).join("\n"), 4, "هر خط یک نکته");
    var exampleTitleInput = makeInput("text", "post-example-title", post.exampleTitle || "");
    var exampleTextInput = makeTextarea("post-example-text", post.exampleText || "", 4);
    var keywordsInput = makeInput("text", "post-keywords", post.keywords || "");
    var captionInput = makeInput("text", "post-caption", post.imageCaption || "");

    form.appendChild(formField("نشانی ماده (slug لاتین)", slugInput, isNew ? "فقط حروف کوچک لاتین، رقم و خط تیره؛ پس از ذخیره قابل تغییر نیست." : "نشانی یکتای صفحه و نام فایل JSON."));
    form.appendChild(formField("عنوان", titleInput));
    form.appendChild(formField("نام قانون", lawInput));
    form.appendChild(formField("شماره ماده", articleInput));
    form.appendChild(formField("موضوع", topicInput));
    form.appendChild(formField("دسته‌بندی", categorySelect));
    form.appendChild(formField("تاریخ انتشار (میلادی YYYY-MM-DD)", dateInput));
    form.appendChild(formField("توضیح متا (meta description)", metaInput));
    form.appendChild(formField("خلاصه‌ی کارت", summaryInput));
    form.appendChild(formField("متن ماده", articleTextInput));
    form.appendChild(formField("توضیح ساده (هر خط یک بند)", simpleInput));
    form.appendChild(formField("نکته‌ها (هر خط یک نکته)", pointsInput));
    form.appendChild(formField("عنوان نمونه", exampleTitleInput));
    form.appendChild(formField("متن نمونه", exampleTextInput));

    var faqBox = el("div", "vk-admin__faqbox");
    var faqRows = [];
    form.appendChild(formField("پرسش‌های متداول", faqBox));
    (post.faq && post.faq.length ? post.faq : [{ q: "", a: "" }, { q: "", a: "" }]).forEach(function (entry) {
      faqEditorRow(faqRows, faqBox, entry.q || "", entry.a || "");
    });
    var addFaq = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "افزودن پرسش");
    addFaq.type = "button";
    addFaq.addEventListener("click", function () {
      faqEditorRow(faqRows, faqBox, "", "");
    });
    faqBox.appendChild(addFaq);

    form.appendChild(formField("کلیدواژه‌ها (با ویرگول)", keywordsInput));
    form.appendChild(formField("عنوان تصویر", captionInput));

    var rebuildLabel = el("label", "vk-admin__check");
    var rebuildCheck = doc.createElement("input");
    rebuildCheck.type = "checkbox";
    rebuildCheck.id = "post-rebuild";
    rebuildCheck.checked = true;
    rebuildLabel.appendChild(rebuildCheck);
    rebuildLabel.appendChild(doc.createTextNode(" بازسازی صفحه‌ی این ماده پس از ذخیره"));
    var rebuildBox = el("div", "vk-field vk-field--full");
    rebuildBox.appendChild(rebuildLabel);
    if (!can("content:tasks")) rebuildBox.hidden = true;
    form.appendChild(rebuildBox);

    state.saveHandler = async function () {
      var payload = {
        title: titleInput.value.trim(),
        law: lawInput.value.trim(),
        article: articleInput.value.trim(),
        topic: topicInput.value.trim(),
        category: categorySelect.value,
        publishDate: dateInput.value.trim(),
        metaDescription: metaInput.value.trim(),
        cardSummary: summaryInput.value.trim(),
        articleText: articleTextInput.value.trim(),
        simple: simpleInput.value.split("\n").map(function (line) { return line.trim(); }).filter(Boolean),
        points: pointsInput.value.split("\n").map(function (line) { return line.trim(); }).filter(Boolean),
        exampleTitle: exampleTitleInput.value.trim(),
        exampleText: exampleTextInput.value.trim(),
        keywords: keywordsInput.value.trim(),
        imageCaption: captionInput.value.trim(),
        faq: faqRows.map(function (entry) {
          return { q: entry.q.value.trim(), a: entry.a.value.trim() };
        }).filter(function (entry) { return entry.q || entry.a; }),
      };
      var targetSlug = slug;
      if (isNew) payload.slug = slugInput.value.trim().toLowerCase();
      showStatus("در حال ذخیره…");
      var result = isNew
        ? await api("/api/admin/content/posts", { method: "POST", body: JSON.stringify(payload) })
        : await api("/api/admin/content/posts/" + encodeURIComponent(slug), { method: "PUT", body: JSON.stringify(payload) });
      if (!result.ok) {
        showStatus(errorMessage(result, "ذخیره‌سازی انجام نشد."), true);
        return;
      }
      targetSlug = (result.body.post && result.body.post.slug) || payload.slug || slug;
      var message = "ماده ذخیره شد.";
      if (rebuildCheck.checked && can("content:tasks")) {
        showStatus("ذخیره شد؛ در حال بازسازی صفحه…");
        var task = await runTask("rebuild-pages", { slug: targetSlug });
        if (task.ok && task.body && task.body.ok) {
          message = "ماده ذخیره و صفحه‌ی آن بازسازی شد.";
        } else {
          showStatus("ماده ذخیره شد اما بازسازی صفحه انجام نشد: " + taskOutputSummary(task), true);
          closeEditor();
          renderPostsView();
          return;
        }
      }
      showStatus(message);
      closeEditor();
      if (isNew) {
        state.posts.q = targetSlug;
        state.posts.page = 1;
      }
      renderPostsView();
    };
  }

  /* ---------- صفحه‌ها و سئو ---------- */

  function renderPagesView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var toolbar = el("div", "vk-admin__toolbar");
    var search = makeInput("search", "pages-search", state.pages.q, "جستجو در نام، عنوان یا توضیح صفحه…");
    search.setAttribute("aria-label", "جستجوی صفحه‌ها");
    var searchBtn = el("button", "vk-btn vk-btn--ghost", "جستجو");
    searchBtn.type = "button";
    toolbar.appendChild(search);
    toolbar.appendChild(searchBtn);
    view.appendChild(toolbar);
    var statsLine = el("p", "vk-contact__note", "");
    view.appendChild(statsLine);
    var tableBox = el("div", "vk-admin__tablebox");
    view.appendChild(tableBox);

    async function loadPages() {
      clear(tableBox);
      tableBox.appendChild(el("p", "vk-contact__note", "در حال بارگذاری…"));
      var result = await api("/api/admin/content/pages?q=" + encodeURIComponent(state.pages.q));
      clear(tableBox);
      if (!result.ok) {
        tableBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت فهرست صفحه‌ها ممکن نشد.")));
        return;
      }
      var data = result.body || {};
      state.pages.items = data.items || [];
      state.pages.total = data.total || 0;
      state.pages.stats = data.stats || {};
      var stats = state.pages.stats;
      statsLine.textContent =
        "همه‌ی صفحه‌های ریشه: " + faNum(stats.pages || 0) +
        " — بدون توضیح متا: " + faNum(stats.missingDescription || 0) +
        " — بدون canonical: " + faNum(stats.missingCanonical || 0) +
        " — noindex: " + faNum(stats.noindex || 0);

      var wrap = el("div", "vk-admin__tablewrap");
      var table = el("table", "vk-admin__table");
      var thead = doc.createElement("thead");
      var headRow = doc.createElement("tr");
      ["صفحه", "توضیح متا", "وضعیت", "عملیات"].forEach(function (column) {
        var th = doc.createElement("th");
        th.textContent = column;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = doc.createElement("tbody");
      state.pages.items.forEach(function (row) {
        var tr = doc.createElement("tr");
        var tdName = doc.createElement("td");
        tdName.appendChild(el("strong", "", row.name));
        var titleLine = el("div", "vk-admin__muted", row.title || "—");
        tdName.appendChild(titleLine);
        tr.appendChild(tdName);
        var tdDesc = doc.createElement("td");
        tdDesc.textContent = row.description || "—";
        tr.appendChild(tdDesc);
        var tdStatus = doc.createElement("td");
        if (row.noindex) tdStatus.appendChild(el("span", "vk-shop-badge", "noindex"));
        else if (!row.description) tdStatus.appendChild(el("span", "vk-shop-badge vk-shop-badge--failed", "بدون توضیح"));
        else if (!row.canonical) tdStatus.appendChild(el("span", "vk-shop-badge vk-shop-badge--failed", "بدون canonical"));
        else tdStatus.appendChild(el("span", "vk-shop-badge vk-shop-badge--paid", "کامل"));
        tr.appendChild(tdStatus);
        var tdActions = doc.createElement("td");
        tdActions.className = "vk-admin__row-actions";
        if (row.editable && can("content:write")) {
          var edit = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "ویرایش عنوان/توضیح");
          edit.type = "button";
          edit.addEventListener("click", function () {
            openPageEditor(row);
          });
          tdActions.appendChild(edit);
        }
        var viewLink = el("a", "vk-btn vk-btn--ghost vk-admin__mini", "مشاهده");
        viewLink.href = row.name;
        viewLink.target = "_blank";
        viewLink.rel = "noopener";
        tdActions.appendChild(viewLink);
        tr.appendChild(tdActions);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      tableBox.appendChild(wrap);
    }

    function submit() {
      state.pages.q = search.value.trim();
      loadPages();
    }
    searchBtn.addEventListener("click", submit);
    search.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        submit();
      }
    });

    loadPages();
  }

  function openPageEditor(row) {
    state.editing = { type: "page", name: row.name };
    var form = openEditorShell("ویرایش متای صفحه: " + row.name);
    var nameInput = makeInput("text", "page-name", row.name);
    nameInput.readOnly = true;
    var titleInput = makeInput("text", "page-title", row.title || "");
    var descInput = makeTextarea("page-desc", row.description || "", 3);
    form.appendChild(formField("نام فایل صفحه", nameInput, "نام فایل قابل تغییر نیست."));
    form.appendChild(formField("عنوان صفحه (title)", titleInput));
    form.appendChild(formField("توضیح متا (meta description)", descInput));

    state.saveHandler = async function () {
      showStatus("در حال ذخیره…");
      var result = await api("/api/admin/content/pages/" + encodeURIComponent(row.name), {
        method: "PUT",
        body: JSON.stringify({ title: titleInput.value.trim(), description: descInput.value.trim() }),
      });
      if (!result.ok) {
        showStatus(errorMessage(result, "ذخیره‌سازی انجام نشد."), true);
        return;
      }
      showStatus("عنوان و توضیح صفحه ذخیره شد.");
      closeEditor();
      renderPagesView();
    };
  }

  /* ---------- ابزارهای بازسازی ---------- */

  function renderTasksView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    view.appendChild(el("p", "vk-contact__note", "در حال دریافت فهرست ابزارها…"));
    api("/api/admin/content/tasks").then(function (result) {
      clear(view);
      if (!result.ok) {
        view.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت ابزارها ممکن نشد.")));
        return;
      }
      var items = (result.body && result.body.items) || [];
      items.forEach(function (task) {
        var card = el("article", "vk-panel vk-admin__task");
        card.appendChild(el("h2", "vk-admin__section-title", task.label));
        card.appendChild(el("p", "vk-contact__note", task.description));
        if (task.lastRun) {
          card.appendChild(el("p", "vk-admin__muted", "آخرین اجرا: " + faDate(task.lastRun.at) + " — " + (task.lastRun.ok ? "موفق" : "ناموفق") + " (" + faNum(task.lastRun.durationMs || 0) + " میلی‌ثانیه)"));
        }
        var controls = el("div", "vk-admin__toolbar");
        var slugInput = null;
        if (task.acceptsSlug) {
          slugInput = makeInput("text", "", "", "نشانی ماده (اختیاری؛ خالی = همه‌ی ماده‌ها)");
          slugInput.setAttribute("aria-label", "نشانی ماده برای " + task.label);
          controls.appendChild(slugInput);
        }
        var runBtn = el("button", "vk-btn vk-btn--gold", "اجرا");
        runBtn.type = "button";
        controls.appendChild(runBtn);
        card.appendChild(controls);
        var output = el("pre", "vk-admin__pre", "");
        output.hidden = true;
        card.appendChild(output);
        runBtn.addEventListener("click", async function () {
          runBtn.disabled = true;
          output.hidden = false;
          output.textContent = "در حال اجرا…";
          showStatus("در حال اجرای: " + task.label);
          var body = slugInput && slugInput.value.trim() ? { slug: slugInput.value.trim() } : {};
          var runResult = await runTask(task.id, body);
          runBtn.disabled = false;
          if (!runResult.ok) {
            output.textContent = errorMessage(runResult, "اجرای ابزار ممکن نشد.");
            showStatus(errorMessage(runResult, "اجرای ابزار ممکن نشد."), true);
            return;
          }
          var data = runResult.body || {};
          var text = "";
          if (data.stdout) text += data.stdout.trim() + "\n";
          if (data.stderr) text += data.stderr.trim() + "\n";
          if (!text) text = "(بدون خروجی)";
          output.textContent = "کد خروج: " + data.code + " — مدت: " + faNum(data.durationMs || 0) + " میلی‌ثانیه\n" + text;
          showStatus(data.ok ? "ابزار با موفقیت اجرا شد." : "ابزار با خطا تمام شد (کد " + data.code + ").", !data.ok);
        });
      });
      if (!items.length) view.appendChild(el("p", "vk-maraje__warn", "ابزاری برای این نسخه ثبت نشده است."));
    });
  }

  /* ---------- فروشگاه و موجودیت‌های عمومی ---------- */

  function recordTitle(record) {
    return record.title || record.name || record.label || record["عنوان"] || record["نام"] || record["نام سازمان"] || record["عنوان نقش"] || record.id || "";
  }

  function fieldInput(field, value) {
    if (field.type === "textarea") return makeTextarea("", value, 3);
    if (field.type === "select") {
      return makeSelect("", (field.options || []).map(function (option) {
        return { value: option, label: TEXT.statusLabels[option] || option };
      }), value);
    }
    return makeInput(field.type === "number" ? "number" : "text", "", value);
  }

  function openGenericEditor(record) {
    var entity = state.entity;
    var schema = ENTITIES[entity];
    state.editing = { type: "entity", record: record || null };
    var form = openEditorShell(record ? "ویرایش رکورد" : "رکورد جدید");
    var values = record || {};
    var inputs = {};
    schema.fields.forEach(function (field) {
      var key = field.label.replace(/\s*\(.*\)$/, "");
      var value = values[key] != null ? values[key] : values[field.label];
      var input = fieldInput(field, value);
      input.setAttribute("data-field", field.label);
      inputs[field.label] = input;
      form.appendChild(formField(field.label, input));
    });

    state.saveHandler = async function () {
      var body = {};
      var hasTitle = false;
      schema.fields.forEach(function (field) {
        var value = inputs[field.label].value;
        if (field.type === "number") value = value === "" ? null : Number(value);
        body[field.label] = value;
        var bare = field.label.replace(/\s*\(.*\)$/, "");
        if (bare !== field.label) body[bare] = value;
        if (bare === "عنوان" || bare === "نام" || bare === "نام سازمان" || bare === "عنوان نقش" || bare === "کد تخفیف") {
          hasTitle = hasTitle || !!value;
        }
      });
      if (!hasTitle) {
        showStatus("عنوان یا نام رکورد لازم است.", true);
        return;
      }
      var result = record
        ? await api("/api/admin/" + entity + "/" + encodeURIComponent(record.id), { method: "PUT", body: JSON.stringify(body) })
        : await api("/api/admin/" + entity, { method: "POST", body: JSON.stringify(body) });
      if (!result.ok) {
        showStatus(errorMessage(result, "ذخیره‌سازی انجام نشد."), true);
        return;
      }
      showStatus("ذخیره شد.");
      closeEditor();
      loadEntity();
    };
  }

  function openProductEditor(row) {
    state.editing = { type: "product", id: row.id };
    var form = openEditorShell(row.title || "ویرایش محصول");
    var currency = makeSelect("prod-currency", [
      { value: "IRT", label: "تومان (IRT)" },
      { value: "IRR", label: "ریال (IRR)" },
    ], row.price && row.price.currency ? row.price.currency : "IRT");
    var amount = makeInput("number", "prod-amount", row.price ? row.price.amount : "");
    var file = makeInput("text", "prod-file", row.file || "", "مثلاً contract-residential-lease.html");
    form.appendChild(formField("واحد پول", currency));
    form.appendChild(formField("مبلغ", amount));
    form.appendChild(formField("نام فایل در data/shop/files", file));

    state.saveHandler = async function () {
      var body = {
        price: { amount: amount.value === "" ? 0 : Number(amount.value), currency: currency.value },
        file: file.value.trim(),
      };
      var result = await api("/api/admin/products/" + encodeURIComponent(row.id), { method: "PUT", body: JSON.stringify(body) });
      if (!result.ok) {
        showStatus(errorMessage(result, "ذخیره‌سازی انجام نشد."), true);
        return;
      }
      if (!row.published) {
        if (!window.confirm(TEXT.confirmPublish)) {
          showStatus("ذخیره شد.");
          loadEntity();
          return;
        }
        var publishResult = await api("/api/admin/products/" + encodeURIComponent(row.id), {
          method: "PUT",
          body: JSON.stringify(Object.assign({}, body, { published: true })),
        });
        showStatus(publishResult.ok ? "محصول ذخیره و منتشر شد." : errorMessage(publishResult, "انتشار انجام نشد."), !publishResult.ok);
        loadEntity();
        return;
      }
      showStatus("محصول ذخیره شد.");
      loadEntity();
    };

    if (row.published) {
      var unpublish = el("button", "vk-btn vk-btn--ghost", "برداشتن از ویترین");
      unpublish.type = "button";
      unpublish.addEventListener("click", async function () {
        if (!window.confirm(TEXT.confirmUnpublish)) return;
        var result = await api("/api/admin/products/" + encodeURIComponent(row.id), {
          method: "PUT",
          body: JSON.stringify({ published: false }),
        });
        showStatus(result.ok ? "از ویترین برداشته شد." : errorMessage(result, "انجام نشد."), !result.ok);
        closeEditor();
        loadEntity();
      });
      form.appendChild(unpublish);
    }
  }

  function renderGenericTable() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var entity = state.entity;
    var items = state.items || [];
    var search = doc.getElementById("admin-search");
    var filter = doc.getElementById("admin-filter");
    var toolbar = doc.getElementById("admin-toolbar");
    toolbar.hidden = false;
    doc.getElementById("admin-add").hidden = !(ENTITIES[entity] && can("entities:write"));
    doc.getElementById("admin-csv").hidden = false;

    while (filter.options.length > 1) filter.remove(1);
    var statuses = {};
    items.forEach(function (row) {
      if (row.status) statuses[row.status] = true;
    });
    Object.keys(statuses).sort().forEach(function (status) {
      var option = doc.createElement("option");
      option.value = status;
      option.textContent = TEXT.statusLabels[status] || status;
      filter.appendChild(option);
    });

    var query = (search.value || "").trim().toLowerCase();
    var statusFilter = filter.value;
    var rows = items.filter(function (row) {
      if (query && JSON.stringify(row).toLowerCase().indexOf(query) === -1) return false;
      if (statusFilter && row.status !== statusFilter) return false;
      return true;
    });

    var wrap = el("div", "vk-admin__tablewrap");
    var table = el("table", "vk-admin__table");
    var thead = doc.createElement("thead");
    var headRow = doc.createElement("tr");
    var columns =
      entity === "products"
        ? ["عنوان", "دسته", "وضعیت کاتالوگ", "قیمت", "انتشار", "فایل", "عملیات"]
        : entity === "payments" || entity === "invoices"
        ? ["کد", "خریدار", "مبلغ", "وضعیت", "تاریخ", "عملیات"]
        : ["عنوان", "وضعیت", "شناسه", "عملیات"];
    columns.forEach(function (column) {
      var th = doc.createElement("th");
      th.textContent = column;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = doc.createElement("tbody");
    rows.forEach(function (row) {
      var tr = doc.createElement("tr");
      function cell(text) {
        var td = doc.createElement("td");
        td.textContent = text == null ? "—" : String(text);
        return td;
      }
      if (entity === "products") {
        tr.appendChild(cell(row.title));
        tr.appendChild(cell(row.category));
        tr.appendChild(cell(row.status));
        tr.appendChild(cell(row.price ? faNum(row.price.amount) + " " + (row.price.currency === "IRR" ? "ریال" : "تومان") : "—"));
        var pub = doc.createElement("td");
        pub.appendChild(el("span", "vk-shop-badge " + (row.published ? "vk-shop-badge--paid" : "vk-shop-badge--failed"), row.published ? "منتشرشده" : "منتشرنشده"));
        if (!row.published && row.publishedReason === "price_not_approved") pub.appendChild(doc.createTextNode(" (قیمت تأیید نشده)"));
        if (!row.published && row.publishedReason === "file_missing") pub.appendChild(doc.createTextNode(" (فایل نیست)"));
        tr.appendChild(pub);
        tr.appendChild(cell(row.fileExists ? "موجود" : "—"));
        var actions = doc.createElement("td");
        if (can("shop:write")) {
          var edit = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "ویرایش فروش");
          edit.type = "button";
          edit.addEventListener("click", function () {
            openProductEditor(row);
          });
          actions.appendChild(edit);
        }
        tr.appendChild(actions);
      } else if (entity === "payments" || entity === "invoices") {
        tr.appendChild(cell(row.code));
        tr.appendChild(cell(row.buyerName + (row.buyerPhone ? " — " + row.buyerPhone : "")));
        tr.appendChild(cell(moneyIRR(row.totalIRR)));
        var statusTd = doc.createElement("td");
        statusTd.appendChild(el("span", "vk-shop-badge vk-shop-badge--" + row.status, TEXT.statusLabels[row.status] || row.status));
        tr.appendChild(statusTd);
        tr.appendChild(cell(faDate(row.createdAt)));
        var payActions = doc.createElement("td");
        if (entity === "payments" && row.status === "paid" && can("payments:refund")) {
          var refund = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "بازگشت وجه");
          refund.type = "button";
          refund.addEventListener("click", async function () {
            if (!window.confirm(TEXT.confirmRefund)) return;
            var result = await api("/api/admin/payments/" + encodeURIComponent(row.code), {
              method: "POST",
              body: JSON.stringify({ action: "refund" }),
            });
            showStatus(result.ok ? "بازگشت وجه ثبت شد." : errorMessage(result, "انجام نشد."), !result.ok);
            loadEntity();
          });
          payActions.appendChild(refund);
        } else if (entity === "invoices") {
          var link = el("a", "vk-btn vk-btn--ghost vk-admin__mini", "فاکتور");
          link.href = "shop-invoice.html?code=" + encodeURIComponent(row.code);
          link.target = "_blank";
          link.rel = "noopener";
          payActions.appendChild(link);
        }
        tr.appendChild(payActions);
      } else {
        tr.appendChild(cell(recordTitle(row)));
        tr.appendChild(cell(TEXT.statusLabels[row.status] || row.status || "—"));
        tr.appendChild(cell(row.id));
        var recActions = doc.createElement("td");
        recActions.className = "vk-admin__row-actions";
        if (can("entities:write")) {
          var editBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "ویرایش");
          editBtn.type = "button";
          editBtn.addEventListener("click", function () {
            openGenericEditor(row);
          });
          recActions.appendChild(editBtn);
          var delBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف");
          delBtn.type = "button";
          delBtn.addEventListener("click", async function () {
            if (!window.confirm(TEXT.confirmDelete)) return;
            var result = await api("/api/admin/" + entity + "/" + encodeURIComponent(row.id), { method: "DELETE" });
            showStatus(result.ok ? "حذف شد." : errorMessage(result, "حذف انجام نشد."), !result.ok);
            loadEntity();
          });
          recActions.appendChild(delBtn);
        }
        tr.appendChild(recActions);
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    view.appendChild(wrap);
    if (!rows.length) view.appendChild(el("p", "vk-maraje__warn", TEXT.noRecords));
  }

  function loadEntity() {
    var entity = state.entity;
    api("/api/admin/" + entity).then(function (result) {
      if (!result.ok) {
        showStatus(errorMessage(result, "دریافت داده ممکن نشد."), true);
        return;
      }
      state.items = result.body.items || [];
      renderGenericTable();
    });
  }

  function csvEscape(value) {
    var text = value == null ? "" : String(value);
    if (/[",\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function exportCsv() {
    var rows = state.items || [];
    if (!rows.length) {
      showStatus(TEXT.noRecords, true);
      return;
    }
    var keys = [];
    rows.forEach(function (row) {
      Object.keys(row).forEach(function (key) {
        if (keys.indexOf(key) === -1) keys.push(key);
      });
    });
    var lines = [keys.map(csvEscape).join(",")];
    rows.forEach(function (row) {
      lines.push(keys.map(function (key) {
        var value = row[key];
        if (Array.isArray(value) || (value && typeof value === "object")) value = JSON.stringify(value);
        return csvEscape(value);
      }).join(","));
    });
    var blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var link = doc.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = state.entity + ".csv";
    doc.body.appendChild(link);
    link.click();
    doc.body.removeChild(link);
  }

  /* ---------- گزارش و لاگ ---------- */

  async function renderReport() {
    var view = doc.getElementById("admin-view");
    clear(view);
    view.appendChild(el("p", "vk-contact__note", "در حال بارگذاری گزارش…"));
    var result = await api("/api/admin/report");
    clear(view);
    if (!result.ok) {
      view.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت گزارش ممکن نشد.")));
      return;
    }
    var sales = result.body.sales || {};
    var content = (result.body.overview && result.body.overview.content) || {};
    var products = (result.body.overview && result.body.overview.products) || {};
    var card = el("article", "vk-panel vk-admin__report");
    card.appendChild(el("h2", "vk-admin__section-title", "گزارش فروش و عملکرد"));
    card.appendChild(el("p", "vk-contact__note", "برای گرفتن PDF، همین گزارش را چاپ کنید و مقصد را «ذخیره به‌صورت PDF» بگذارید."));

    function statRow(label, value) {
      var row = el("p", "vk-maraje__meta");
      row.appendChild(el("strong", "", label + ": "));
      row.appendChild(doc.createTextNode(value));
      card.appendChild(row);
    }
    statRow("سفارش‌ها", faNum(sales.orders || 0));
    statRow("پرداخت‌شده", faNum(sales.paid || 0));
    statRow("در انتظار پرداخت", faNum(sales.pending || 0));
    statRow("ناموفق", faNum(sales.failed || 0));
    statRow("بازگشت‌شده", faNum(sales.refunded || 0));
    statRow("درآمد فروش", moneyIRR(sales.revenueIRR || 0));
    statRow("محصولات تأییدشده کاتالوگ", faNum(products.verified || 0));
    statRow("محصولات منتشرشده", faNum(products.published || 0));
    statRow("ماده‌های قانونی", faNum(content.posts || 0));

    var months = Object.keys(sales.byMonth || {}).sort();
    if (months.length) {
      card.appendChild(el("h3", "vk-shop-preview__title", "فروش به تفکیک ماه"));
      var table = el("table", "vk-admin__table");
      var thead = doc.createElement("thead");
      var headRow = doc.createElement("tr");
      ["ماه", "درآمد (ریال)"].forEach(function (column) {
        var th = doc.createElement("th");
        th.textContent = column;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = doc.createElement("tbody");
      months.forEach(function (month) {
        var tr = doc.createElement("tr");
        var td1 = doc.createElement("td");
        td1.textContent = month;
        var td2 = doc.createElement("td");
        td2.textContent = moneyIRR(sales.byMonth[month]);
        tr.appendChild(td1);
        tr.appendChild(td2);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      card.appendChild(table);
    }
    var actions = el("div", "vk-hero__actions");
    var print = el("button", "vk-btn vk-btn--gold", "چاپ گزارش (PDF)");
    print.type = "button";
    print.addEventListener("click", function () {
      window.print();
    });
    actions.appendChild(print);
    card.appendChild(actions);
    view.appendChild(card);
  }

  async function renderAudit() {
    var view = doc.getElementById("admin-view");
    clear(view);
    view.appendChild(el("p", "vk-contact__note", "در حال بارگذاری لاگ…"));
    var result = await api("/api/admin/audit");
    clear(view);
    if (!result.ok) {
      view.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت لاگ ممکن نشد.")));
      return;
    }
    var entries = (result.body && result.body.entries) || [];
    if (!entries.length) {
      view.appendChild(el("p", "vk-maraje__warn", "هنوز عملیاتی ثبت نشده است."));
      return;
    }
    var wrap = el("div", "vk-panel");
    var list = el("ul", "vk-admin__audit");
    entries.forEach(function (entry) {
      var li = el("li", "vk-admin__audit-line");
      li.textContent =
        faDate(entry.ts) + " — " +
        (entry.actor || "—") + " — " +
        (entry.action || "?") +
        (entry.entity ? " / " + entry.entity : "") +
        (entry.id ? " / " + entry.id : "") +
        (entry.sensitive ? " — حساس" : "");
      list.appendChild(li);
    });
    wrap.appendChild(list);
    view.appendChild(wrap);
  }

  /* ---------- پشتیبان‌گیری ---------- */

  function renderBackupView() {
    var view = doc.getElementById("admin-view");
    clear(view);

    var exportCard = el("article", "vk-panel vk-admin__section");
    exportCard.appendChild(el("h2", "vk-admin__section-title", "دریافت نسخه‌ی پشتیبان"));
    exportCard.appendChild(el("p", "vk-contact__note", "همه‌ی موجودیت‌های مدیریتی، ویترین فروشگاه و سفارش‌ها در یک فایل JSON دریافت می‌شوند. کلیدهای خصوصی و رمزها در پشتیبان نیستند."));
    var exportBtn = el("button", "vk-btn vk-btn--gold", "دریافت فایل پشتیبان");
    exportBtn.type = "button";
    exportBtn.addEventListener("click", async function () {
      exportBtn.disabled = true;
      showStatus("در حال ساخت نسخه‌ی پشتیبان…");
      try {
        var response = await fetch("/api/admin/backup", { credentials: "same-origin" });
        if (!response.ok) {
          var body = {};
          try { body = await response.json(); } catch (error) { body = {}; }
          showStatus(body.message || "دریافت پشتیبان ممکن نشد.", true);
          exportBtn.disabled = false;
          return;
        }
        var blob = await response.blob();
        var disposition = response.headers.get("Content-Disposition") || "";
        var match = disposition.match(/filename="([^"]+)"/);
        var name = match ? match[1] : "vakil-backup.json";
        var link = doc.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name;
        doc.body.appendChild(link);
        link.click();
        doc.body.removeChild(link);
        showStatus("فایل پشتیبان دریافت شد.");
      } catch (error) {
        showStatus("دریافت پشتیبان ممکن نشد.", true);
      }
      exportBtn.disabled = false;
    });
    exportCard.appendChild(exportBtn);
    view.appendChild(exportCard);

    var restoreCard = el("article", "vk-panel vk-admin__section");
    restoreCard.appendChild(el("h2", "vk-admin__section-title", "بازیابی از فایل پشتیبان"));
    restoreCard.appendChild(el("p", "vk-maraje__warn", "بازیابی، داده‌های فعلی موجودیت‌ها، ویترین و سفارش‌ها را جایگزین می‌کند. پیش از جایگزینی، یک نسخه‌ی پشتیبان خودکار در سرور نگه داشته می‌شود."));
    var fileInput = doc.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".json,application/json";
    fileInput.id = "backup-file";
    fileInput.className = "vk-filter__input";
    var confirmInput = makeInput("text", "backup-confirm", "", "برای تأیید عبارت RESTORE را وارد کنید");
    var restoreBtn = el("button", "vk-btn vk-btn--ghost", "بازیابی");
    restoreBtn.type = "button";
    restoreBtn.addEventListener("click", async function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) {
        showStatus("ابتدا فایل پشتیبان را انتخاب کنید.", true);
        return;
      }
      if (confirmInput.value.trim() !== "RESTORE") {
        showStatus("برای بازیابی باید عبارت RESTORE را وارد کنید.", true);
        return;
      }
      if (!window.confirm("همه‌ی داده‌های موجودیت‌ها، ویترین و سفارش‌ها با فایل پشتیبان جایگزین می‌شود. مطمئن هستید؟")) return;
      restoreBtn.disabled = true;
      try {
        var text = await file.text();
        var bundle = JSON.parse(text);
        showStatus("در حال بازیابی…");
        var result = await api("/api/admin/backup/restore", {
          method: "POST",
          body: JSON.stringify({ confirm: "RESTORE", bundle: bundle }),
        });
        if (!result.ok) {
          showStatus(errorMessage(result, "بازیابی انجام نشد."), true);
        } else {
          var restored = result.body.restored || {};
          showStatus("بازیابی انجام شد: " + faNum(restored.entities || 0) + " موجودیت و " + faNum(restored.orders || 0) + " سفارش.");
          confirmInput.value = "";
          fileInput.value = "";
        }
      } catch (error) {
        showStatus("فایل پشتیبان قابل خواندن نیست.", true);
      }
      restoreBtn.disabled = false;
    });
    restoreCard.appendChild(formField("فایل پشتیبان (JSON)", fileInput));
    restoreCard.appendChild(formField("تأیید", confirmInput));
    restoreCard.appendChild(restoreBtn);
    view.appendChild(restoreCard);
  }

  /* ---------- کاربران پنل ---------- */

  async function renderUsersView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var addCard = el("div", "vk-panel vk-admin__section");
    addCard.appendChild(el("h2", "vk-admin__section-title", "افزودن کاربر"));
    var addRow = el("div", "vk-admin__toolbar");
    var usernameInput = makeInput("text", "", "", "نام کاربری لاتین");
    var passwordInput = makeInput("password", "", "", "رمز عبور (دست‌کم ۱۰ نویسه)");
    var roleSelect = makeSelect("", [
      { value: "editor", label: "ویرایشگر" },
      { value: "support", label: "پشتیبان" },
      { value: "admin", label: "مدیر" },
    ], "editor");
    var addBtn = el("button", "vk-btn vk-btn--gold", "افزودن");
    addBtn.type = "button";
    addRow.appendChild(usernameInput);
    addRow.appendChild(passwordInput);
    addRow.appendChild(roleSelect);
    addRow.appendChild(addBtn);
    addCard.appendChild(addRow);
    view.appendChild(addCard);

    var listBox = el("div", "vk-admin__tablebox");
    view.appendChild(listBox);
    listBox.appendChild(el("p", "vk-contact__note", "در حال بارگذاری…"));

    async function loadUsers() {
      clear(listBox);
      var result = await api("/api/admin/users");
      if (!result.ok) {
        listBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت کاربران ممکن نشد.")));
        return;
      }
      var items = result.body.items || [];
      var wrap = el("div", "vk-admin__tablewrap");
      var table = el("table", "vk-admin__table");
      var thead = doc.createElement("thead");
      var headRow = doc.createElement("tr");
      ["نام کاربری", "نقش", "رمز عبور تازه", "عملیات"].forEach(function (column) {
        var th = doc.createElement("th");
        th.textContent = column;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = doc.createElement("tbody");
      items.forEach(function (user) {
        var tr = doc.createElement("tr");
        var tdName = doc.createElement("td");
        tdName.textContent = user.username + (state.user && state.user.username === user.username ? " (شما)" : "");
        tr.appendChild(tdName);
        var tdRole = doc.createElement("td");
        var roleChoose = makeSelect("", [
          { value: "admin", label: "مدیر" },
          { value: "editor", label: "ویرایشگر" },
          { value: "support", label: "پشتیبان" },
        ], user.role);
        var saveRole = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "ذخیره نقش");
        saveRole.type = "button";
        saveRole.addEventListener("click", async function () {
          var result = await api("/api/admin/users/" + encodeURIComponent(user.username), {
            method: "PUT",
            body: JSON.stringify({ role: roleChoose.value }),
          });
          showStatus(result.ok ? "نقش ذخیره شد." : errorMessage(result, "ذخیره نقش ممکن نشد."), !result.ok);
          loadUsers();
        });
        tdRole.appendChild(roleChoose);
        tdRole.appendChild(saveRole);
        tr.appendChild(tdRole);
        var tdPass = doc.createElement("td");
        var passInput = makeInput("password", "", "", "رمز تازه");
        var setPass = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "تغییر رمز");
        setPass.type = "button";
        setPass.addEventListener("click", async function () {
          if (passInput.value.length < 10) {
            showStatus("رمز عبور باید دست‌کم ۱۰ نویسه باشد.", true);
            return;
          }
          var result = await api("/api/admin/users/" + encodeURIComponent(user.username), {
            method: "PUT",
            body: JSON.stringify({ password: passInput.value }),
          });
          showStatus(result.ok ? "رمز عبور تغییر کرد." : errorMessage(result, "تغییر رمز ممکن نشد."), !result.ok);
          if (result.ok) passInput.value = "";
        });
        tdPass.appendChild(passInput);
        tdPass.appendChild(setPass);
        tr.appendChild(tdPass);
        var tdActions = doc.createElement("td");
        var del = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف");
        del.type = "button";
        del.disabled = !!(state.user && state.user.username === user.username);
        del.addEventListener("click", async function () {
          if (!window.confirm("کاربر «" + user.username + "» حذف شود؟")) return;
          var result = await api("/api/admin/users/" + encodeURIComponent(user.username), { method: "DELETE" });
          showStatus(result.ok ? "کاربر حذف شد." : errorMessage(result, "حذف کاربر ممکن نشد."), !result.ok);
          loadUsers();
        });
        tdActions.appendChild(del);
        tr.appendChild(tdActions);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      listBox.appendChild(wrap);
    }

    addBtn.addEventListener("click", async function () {
      if (!usernameInput.value.trim() || passwordInput.value.length < 10) {
        showStatus("نام کاربری و رمز عبور دست‌کم ۱۰ نویسه لازم است.", true);
        return;
      }
      var result = await api("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          username: usernameInput.value.trim(),
          password: passwordInput.value,
          role: roleSelect.value,
        }),
      });
      if (!result.ok) {
        showStatus(errorMessage(result, "افزودن کاربر ممکن نشد."), true);
        return;
      }
      usernameInput.value = "";
      passwordInput.value = "";
      showStatus("کاربر افزوده شد.");
      loadUsers();
    });

    loadUsers();
  }

  /* ---------- حساب من ---------- */

  function renderAccountView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var info = el("div", "vk-panel vk-admin__section");
    info.appendChild(el("h2", "vk-admin__section-title", "مشخصات نشست"));
    info.appendChild(el("p", "vk-maraje__meta", "نام کاربری: " + (state.user.username || "")));
    info.appendChild(el("p", "vk-maraje__meta", "نقش: " + (state.user.roleLabel || ROLE_LABELS[state.user.role] || state.user.role)));
    view.appendChild(info);

    var card = el("div", "vk-panel vk-admin__section");
    card.appendChild(el("h2", "vk-admin__section-title", "تغییر رمز عبور"));
    var current = makeInput("password", "", "", "رمز عبور فعلی");
    var next = makeInput("password", "", "", "رمز عبور تازه (دست‌کم ۱۰ نویسه)");
    var again = makeInput("password", "", "", "تکرار رمز تازه");
    card.appendChild(formField("رمز عبور فعلی", current));
    card.appendChild(formField("رمز عبور تازه", next));
    card.appendChild(formField("تکرار رمز تازه", again));
    var submit = el("button", "vk-btn vk-btn--gold", "تغییر رمز");
    submit.type = "button";
    submit.addEventListener("click", async function () {
      if (!current.value || next.value.length < 10) {
        showStatus("رمز فعلی و رمز تازه‌ی دست‌کم ۱۰ نویسه لازم است.", true);
        return;
      }
      if (next.value !== again.value) {
        showStatus("رمز تازه و تکرار آن یکی نیستند.", true);
        return;
      }
      var result = await api("/api/admin/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current.value, newPassword: next.value }),
      });
      if (!result.ok) {
        showStatus(errorMessage(result, "تغییر رمز ممکن نشد."), true);
        return;
      }
      state.csrf = result.body.csrfToken || state.csrf;
      current.value = "";
      next.value = "";
      again.value = "";
      showStatus("رمز عبور تغییر کرد و نشست تازه شد.");
    });
    card.appendChild(submit);
    view.appendChild(card);
  }

  /* ---------- مسیریابی نماها ---------- */

  function setHeading(viewId) {
    var meta = VIEW_META[viewId];
    var title = doc.getElementById("admin-title");
    var subtitle = doc.getElementById("admin-subtitle");
    if (meta) {
      title.textContent = meta.title;
      subtitle.textContent = meta.subtitle;
    } else if (ENTITIES[viewId]) {
      title.textContent = ENTITIES[viewId].label;
      subtitle.textContent = "مدیریت رکوردهای «" + ENTITIES[viewId].label + "»";
    } else {
      title.textContent = viewId;
      subtitle.textContent = "";
    }
  }

  function render() {
    var view = state.view;
    if (!(SPECIAL[view] || ENTITIES[view])) state.entity = "";
    doc.querySelectorAll("[data-admin-view]").forEach(function (button) {
      button.setAttribute("aria-current", button.getAttribute("data-admin-view") === view ? "page" : "false");
    });
    closeEditor();
    setHeading(view);
    showStatus("");
    var toolbar = doc.getElementById("admin-toolbar");
    var viewNode = doc.getElementById("admin-view");

    if (view === "dashboard") {
      toolbar.hidden = true;
      renderDashboard();
      return;
    }
    if (view === "posts") {
      toolbar.hidden = true;
      renderPostsView();
      return;
    }
    if (view === "pages") {
      toolbar.hidden = true;
      renderPagesView();
      return;
    }
    if (view === "tasks") {
      toolbar.hidden = true;
      renderTasksView();
      return;
    }
    if (view === "report") {
      toolbar.hidden = true;
      renderReport();
      return;
    }
    if (view === "audit") {
      toolbar.hidden = true;
      renderAudit();
      return;
    }
    if (view === "backup") {
      toolbar.hidden = true;
      renderBackupView();
      return;
    }
    if (view === "users") {
      toolbar.hidden = true;
      renderUsersView();
      return;
    }
    if (view === "account") {
      toolbar.hidden = true;
      renderAccountView();
      return;
    }

    /* نمای جدول عمومی: محصولات، پرداخت‌ها، فاکتورها و موجودیت‌ها */
    var search = doc.getElementById("admin-search");
    var filter = doc.getElementById("admin-filter");
    search.value = "";
    filter.value = "";
    state.entity = view;
    state.items = [];
    clear(viewNode);
    toolbar.hidden = false;
    loadEntity();
  }

  /* ---------- رویدادهای سراسری ---------- */

  doc.getElementById("admin-search").addEventListener("input", function () {
    if (state.entity) renderGenericTable();
  });
  doc.getElementById("admin-filter").addEventListener("change", function () {
    if (state.entity) renderGenericTable();
  });
  doc.getElementById("admin-add").addEventListener("click", function () {
    if (ENTITIES[state.entity]) openGenericEditor(null);
  });
  doc.getElementById("admin-csv").addEventListener("click", exportCsv);
  doc.getElementById("admin-save").addEventListener("click", function () {
    if (typeof state.saveHandler === "function") state.saveHandler();
  });
  doc.getElementById("admin-cancel").addEventListener("click", closeEditor);

  initLogin();
})();
