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
    serviceOrders: { items: [], q: "", status: "", code: "" },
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

  function faDateTime(iso) {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
    } catch (error) {
      return String(iso);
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

  function setTwoFactorField(visible) {
    var field = doc.getElementById("login-two-factor");
    if (field) field.hidden = !visible;
  }

  function showLogin(message) {
    doc.getElementById("admin-boot").hidden = true;
    doc.getElementById("admin-app").hidden = true;
    doc.getElementById("admin-logout").hidden = true;
    doc.getElementById("admin-user-badge").hidden = true;
    doc.getElementById("admin-login").hidden = false;
    setTwoFactorField(false);
    var codeInput = doc.getElementById("login-code");
    if (codeInput) codeInput.value = "";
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
      var codeInput = doc.getElementById("login-code");
      var code = codeInput ? codeInput.value.trim() : "";
      var status = doc.getElementById("admin-login-status");
      if (!username || !password) {
        status.textContent = "نام کاربری و رمز عبور را وارد کنید.";
        return;
      }
      status.textContent = "در حال ورود…";
      api("/api/admin/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username, password: password, code: code }),
      }).then(function (result) {
        if (!result.ok) {
          if (result.body && result.body.twoFactorRequired) {
            setTwoFactorField(true);
            if (codeInput) {
              codeInput.value = "";
              try {
                codeInput.focus();
              } catch (error) {
                /* تمرکز اختیاری است. */
              }
            }
          }
          status.textContent = errorMessage(result, "ورود ناموفق بود.");
          if (result.status === 503) {
            status.textContent = "حساب مدیر هنوز تنظیم نشده است؛ رمز ADMIN_PASSWORD را در تنظیمات سرور ثبت کنید.";
          }
          return;
        }
        state.csrf = result.body.csrfToken || "";
        doc.getElementById("login-password").value = "";
        if (codeInput) codeInput.value = "";
        setTwoFactorField(false);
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

  var SPECIAL = { products: "محصولات", payments: "پرداخت‌ها", invoices: "فاکتورها", nobat: "نوبت‌ها", contracts: "قراردادساز", serviceOrders: "سفارش خدمات" };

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
    confirmNobatApprove: "تأیید نوبت یعنی این زمان برای مشتری قطعی می‌شود و عملیات در لاگ ثبت می‌گردد. ادامه می‌دهید؟",
    confirmNobatCancel: "لغو نوبت این زمان را برای مشتریان دیگر آزاد می‌کند و در لاگ ثبت می‌شود. ادامه می‌دهید؟",
    confirmContractTemplateDelete: "حذف قالب فقط قالب را از فهرست قراردادساز برمی‌دارد و پیش‌نویس‌های ساخته‌شده دست‌نخورده می‌مانند. ادامه می‌دهید؟",
    confirmContractReviewConfirm: "تأیید پرداخت، سفارش بازبینی را «پرداخت‌شده» ثبت می‌کند و در لاگ می‌آید. ادامه می‌دهید؟",
    confirmContractReviewCancel: "لغو سفارش بازبینی آن را «لغوشده» ثبت می‌کند و در لاگ می‌آید. ادامه می‌دهید؟",
    noRecords: "رکوردی ثبت نشده است.",
  };

  var NOBAT_STATUS = {
    pending: "در انتظار تأیید دفتر",
    approved: "تأییدشده",
    canceled: "لغوشده",
  };

  var CONTRACT_REVIEW_STATUS = {
    awaiting_payment: "در انتظار پرداخت",
    pending: "در انتظار تأیید پرداخت",
    paid: "پرداخت‌شده",
    canceled: "لغوشده",
    failed: "پرداخت ناموفق",
  };

  var CONTRACT_STEPS = [
    { value: "parties", label: "اطلاعات طرفین" },
    { value: "subject", label: "موضوع قرارداد" },
    { value: "special", label: "شروط اختصاصی" },
  ];

  var CONTRACT_FIELD_TYPES = [
    { value: "text", label: "متن کوتاه" },
    { value: "textarea", label: "متن بلند" },
    { value: "number", label: "عدد" },
    { value: "select", label: "انتخابی" },
    { value: "checkbox", label: "بله / خیر" },
  ];

  var VIEW_META = {
    dashboard: { title: "داشبورد مدیریت", subtitle: "خلاصه‌ی وضعیت سایت، محتوا و فروشگاه" },
    posts: { title: "ماده‌های قانونی", subtitle: "جستجو، ویرایش و ایجاد ماده‌های قانونی سایت" },
    pages: { title: "صفحه‌ها و سئو", subtitle: "عنوان و توضیح متای صفحه‌های ریشه‌ی سایت" },
    tasks: { title: "ابزارهای بازسازی", subtitle: "اجرای ساخت صفحه‌ها، مرجع قوانین، مخزن دانش و بررسی سایت" },
    products: { title: "محصولات فروشگاه", subtitle: "قیمت، فایل و انتشار محصولات تأییدشده‌ی کاتالوگ" },
    payments: { title: "پرداخت‌ها", subtitle: "سفارش‌ها و وضعیت تراکنش‌ها" },
    invoices: { title: "فاکتورها", subtitle: "فهرست فاکتورهای صادرشده" },
    "site-users": { title: "کاربران سایت", subtitle: "حساب‌های کاربری مشتریان و خریدهایشان" },
    nobat: { title: "نوبت‌های مشاوره", subtitle: "تأیید یا لغو نوبت‌های ثبت‌شده در صفحه‌ی رزرو نوبت" },
    serviceOrders: { title: "سفارش خدمات حقوقی", subtitle: "برآورد قیمت، مدارک خصوصی، ارجاع به کارشناس، پیام‌ها و تحویل نتیجه" },
    contracts: { title: "قراردادساز مرحله‌ای", subtitle: "قالب‌های قرارداد، پیش‌نویس‌ها و سفارش‌های بازبینی تخصصی" },
    media: { title: "کتابخانه‌ی رسانه", subtitle: "بارگذاری، مشاهده و حذف تصاویر سایت" },
    settings: { title: "تنظیمات سراسری سایت", subtitle: "شماره‌ی تماس و شبکه‌های اجتماعی در همه‌ی صفحه‌ها" },
    report: { title: "گزارش فروش و عملکرد", subtitle: "خلاصه‌ی فروش، محصولات و محتوا" },
    audit: { title: "لاگ عملیات", subtitle: "رویدادهای حساس پنل مدیریت" },
    backup: { title: "پشتیبان‌گیری و بازیابی", subtitle: "دریافت نسخه‌ی پشتیبان داده‌ها و بازگردانی آن" },
    users: { title: "کاربران پنل", subtitle: "مدیریت حساب‌های مدیریتی و نقش‌ها" },
    account: { title: "حساب من", subtitle: "تغییر رمز عبور، احراز دو مرحله‌ای و نشست‌های فعال" },
  };

  function navGroups() {
    var groups = [];
    var main = [
      { id: "dashboard", label: "داشبورد" },
      { id: "posts", label: "ماده‌های قانونی" },
      { id: "pages", label: "صفحه‌ها و سئو" },
      { id: "contracts", label: "قراردادساز" },
      { id: "media", label: "کتابخانه‌ی رسانه" },
      { id: "settings", label: "تنظیمات سایت" },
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
          { id: "site-users", label: "کاربران سایت" },
          { id: "nobat", label: "نوبت‌ها" },
          { id: "serviceOrders", label: "سفارش خدمات" },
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
      option.textContent = entity === "nobat" ? (NOBAT_STATUS[status] || status) : (TEXT.statusLabels[status] || status);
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
      entity === "nobat"
        ? ["کد", "مشتری", "زمان", "موضوع", "وضعیت", "عملیات"]
        : entity === "products"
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
      if (entity === "nobat") {
        tr.appendChild(cell(row.code));
        tr.appendChild(cell(row.name + (row.phone ? " — " + row.phone : "")));
        tr.appendChild(cell((row.dateLabel || "") + " — ساعت " + String(row.time || "").replace(/\d/g, function (digit) { return "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]; })));
        tr.appendChild(cell(row.subject));
        var nobatStatusTd = doc.createElement("td");
        nobatStatusTd.appendChild(el("span", "vk-shop-badge vk-shop-badge--" + (row.status || "pending"), NOBAT_STATUS[row.status] || row.status || "—"));
        if (row.reminderDue) nobatStatusTd.appendChild(doc.createTextNode(" "));
        if (row.reminderDue) nobatStatusTd.appendChild(el("span", "vk-shop-badge vk-shop-badge--failed", "یادآوری"));
        tr.appendChild(nobatStatusTd);
        var nobatActions = doc.createElement("td");
        nobatActions.className = "vk-admin__row-actions";
        if (row.status === "pending" && can("shop:write")) {
          var approveBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "تأیید");
          approveBtn.type = "button";
          approveBtn.addEventListener("click", async function () {
            if (!window.confirm(TEXT.confirmNobatApprove)) return;
            approveBtn.disabled = true;
            var result = await api("/api/admin/nobat/" + encodeURIComponent(row.code), {
              method: "POST",
              body: JSON.stringify({ action: "approve" }),
            });
            showStatus(result.ok ? "نوبت تأیید شد." : errorMessage(result, "تأیید انجام نشد."), !result.ok);
            loadEntity();
          });
          nobatActions.appendChild(approveBtn);
        }
        if ((row.status === "pending" || row.status === "approved") && can("shop:write")) {
          var cancelBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "لغو نوبت");
          cancelBtn.type = "button";
          cancelBtn.addEventListener("click", async function () {
            if (!window.confirm(TEXT.confirmNobatCancel)) return;
            cancelBtn.disabled = true;
            var result = await api("/api/admin/nobat/" + encodeURIComponent(row.code), {
              method: "POST",
              body: JSON.stringify({ action: "cancel" }),
            });
            showStatus(result.ok ? "نوبت لغو شد." : errorMessage(result, "لغو انجام نشد."), !result.ok);
            loadEntity();
          });
          nobatActions.appendChild(cancelBtn);
        }
        tr.appendChild(nobatActions);
      } else if (entity === "products") {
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

  /* ---------- کاربران سایت (حساب‌های مشتریان) ---------- */

  function renderSiteUsersView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var toolbar = el("div", "vk-admin__toolbar");
    var search = makeInput("search", "site-users-search", "", "جستجو در نام، رایانامه، شماره تماس یا شناسه…");
    search.setAttribute("aria-label", "جستجوی کاربران سایت");
    var searchBtn = el("button", "vk-btn vk-btn--ghost", "جستجو");
    searchBtn.type = "button";
    toolbar.appendChild(search);
    toolbar.appendChild(searchBtn);
    view.appendChild(toolbar);
    var meta = el("p", "vk-contact__note", "");
    view.appendChild(meta);
    var tableBox = el("div", "vk-admin__tablebox");
    view.appendChild(tableBox);
    var detailBox = el("div", "");
    view.appendChild(detailBox);

    function loadDetail(user) {
      clear(detailBox);
      detailBox.appendChild(el("p", "vk-contact__note", "در حال دریافت خریدها…"));
      api("/api/admin/site-users/" + encodeURIComponent(user.id)).then(function (result) {
        clear(detailBox);
        if (!result.ok) {
          detailBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت خریدهای کاربر ممکن نشد.")));
          return;
        }
        var data = result.body || {};
        var detailUser = data.user || user;
        var orders = data.orders || [];
        var header = el("h2", "vk-admin__section-title", "خریدهای " + (detailUser.name || detailUser.email));
        detailBox.appendChild(header);
        detailBox.appendChild(
          el(
            "p",
            "vk-contact__note",
            "رایانامه: " + (detailUser.email || "—") + " — شماره تماس: " + (detailUser.phone || "—") + " — عضویت: " + faDate(detailUser.createdAt)
          )
        );
        if (!orders.length) {
          detailBox.appendChild(el("p", "vk-maraje__warn", "این کاربر هنوز خریدی انجام نداده است."));
          return;
        }
        orders.forEach(function (order) {
          var card = el("article", "vk-panel vk-admin__section");
          card.appendChild(el("h3", "vk-shop-preview__title", "سفارش " + order.code));
          card.appendChild(
            el(
              "p",
              "vk-maraje__meta",
              "وضعیت: " + (TEXT.statusLabels[order.status] || order.status) +
              " — مبلغ: " + moneyIRR(order.totalIRR || 0) +
              " — تاریخ ثبت: " + faDate(order.createdAt) +
              (order.paidAt ? " — پرداخت: " + faDate(order.paidAt) : "") +
              (order.refId ? " — کد پیگیری: " + order.refId : "")
            )
          );
          if (order.buyer) {
            card.appendChild(
              el(
                "p",
                "vk-admin__muted",
                "خریدار: " + (order.buyer.name || "—") + " — " + (order.buyer.phone || "—") + " — " + (order.buyer.email || "—")
              )
            );
          }
          var items = order.items || [];
          if (items.length) {
            var list = el("ul", "vk-account__items");
            items.forEach(function (item) {
              var row = el("li", "vk-account__item");
              row.appendChild(el("span", "", item.title || item.id));
              var price = item.price
                ? faNum(item.price.amount || 0) + " " + (item.price.currency === "IRR" ? "ریال" : "تومان")
                : "";
              if (price) row.appendChild(el("span", "vk-admin__muted", price));
              list.appendChild(row);
            });
            card.appendChild(list);
          }
          if (order.invoiceUrl) {
            var link = el("a", "vk-btn vk-btn--ghost vk-admin__mini", "مشاهده‌ی فاکتور");
            link.href = order.invoiceUrl;
            link.target = "_blank";
            link.rel = "noopener";
            card.appendChild(link);
          }
          detailBox.appendChild(card);
        });
      });
    }

    function loadList() {
      clear(tableBox);
      clear(detailBox);
      tableBox.appendChild(el("p", "vk-contact__note", "در حال بارگذاری…"));
      api("/api/admin/site-users?q=" + encodeURIComponent(search.value.trim())).then(function (result) {
        clear(tableBox);
        if (!result.ok) {
          tableBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت کاربران سایت ممکن نشد.")));
          return;
        }
        var items = (result.body && result.body.items) || [];
        meta.textContent = items.length
          ? faNum(items.length) + " کاربر ثبت‌شده — برای دیدن خریدهای هر کاربر دکمه‌ی «مشاهده‌ی خریدها» را بزنید."
          : "کاربری با این مشخصات پیدا نشد.";
        if (!items.length) return;
        var wrap = el("div", "vk-admin__tablewrap");
        var table = el("table", "vk-admin__table");
        var thead = doc.createElement("thead");
        var headRow = doc.createElement("tr");
        ["نام", "رایانامه", "شماره تماس", "خریدها", "مجموع خرید", "تاریخ عضویت", "عملیات"].forEach(function (column) {
          var th = doc.createElement("th");
          th.textContent = column;
          headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);
        var tbody = doc.createElement("tbody");
        items.forEach(function (user) {
          var tr = doc.createElement("tr");
          function cell(text) {
            var td = doc.createElement("td");
            td.textContent = text == null ? "—" : String(text);
            return td;
          }
          tr.appendChild(cell(user.name));
          var emailTd = cell(user.email);
          emailTd.setAttribute("dir", "ltr");
          tr.appendChild(emailTd);
          var phoneTd = cell(user.phone);
          phoneTd.setAttribute("dir", "ltr");
          tr.appendChild(phoneTd);
          tr.appendChild(cell(faNum(user.orderCount || 0) + " سفارش (" + faNum(user.paidCount || 0) + " پرداخت‌شده)"));
          tr.appendChild(cell(moneyIRR(user.totalPaidIRR || 0)));
          tr.appendChild(cell(faDate(user.createdAt)));
          var actions = doc.createElement("td");
          var button = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "مشاهده‌ی خریدها");
          button.type = "button";
          button.addEventListener("click", function () {
            loadDetail(user);
            try {
              detailBox.scrollIntoView({ behavior: "smooth", block: "start" });
            } catch (error) {
              /* بدون اسکرول هم کار می‌کند */
            }
          });
          actions.appendChild(button);
          tr.appendChild(actions);
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        tableBox.appendChild(wrap);
      });
    }

    searchBtn.addEventListener("click", loadList);
    search.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        loadList();
      }
    });
    loadList();
  }

  /* ---------- حساب من ---------- */

  function renderTwoFactorSetup(card, setup) {
    clear(card);
    card.appendChild(el("h2", "vk-admin__section-title", "فعال‌سازی احراز دو مرحله‌ای"));
    card.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "کلید زیر را در برنامه‌ی احراز دو مرحله‌ای (TOTP، ۶ رقم، ۳۰ ثانیه) اضافه کنید؛ سپس کد نمایش‌داده‌شده را برای تأیید وارد کنید."
      )
    );
    var secretInput = makeInput("text", "admin-2fa-secret", setup.secret || "");
    secretInput.readOnly = true;
    secretInput.dir = "ltr";
    card.appendChild(formField("کلید مخفی (Secret)", secretInput));
    var uriInput = makeInput("text", "admin-2fa-uri", setup.otpauthUri || "");
    uriInput.readOnly = true;
    uriInput.dir = "ltr";
    card.appendChild(formField("نشانی otpauth", uriInput));
    var recoveryInput = makeInput("text", "admin-2fa-recovery", setup.recoveryCode || "");
    recoveryInput.readOnly = true;
    recoveryInput.dir = "ltr";
    card.appendChild(
      formField(
        "کد بازیابی",
        recoveryInput,
        "این کد فقط یک‌بار نمایش داده می‌شود و برای ورود در صورت نداشتن دسترسی به برنامه‌ی احراز به کار می‌رود؛ آن را در جای امن نگه دارید."
      )
    );
    var codeInput = makeInput("text", "admin-2fa-code", "", "کد ۶ رقمی برنامه");
    codeInput.dir = "ltr";
    codeInput.inputMode = "numeric";
    codeInput.autocomplete = "one-time-code";
    card.appendChild(formField("کد تأیید", codeInput));
    var enableBtn = el("button", "vk-btn vk-btn--gold", "فعال‌سازی");
    enableBtn.type = "button";
    enableBtn.addEventListener("click", async function () {
      var code = codeInput.value.trim();
      if (!code) {
        showStatus("کد ۶ رقمی برنامه‌ی احراز دو مرحله‌ای را وارد کنید.", true);
        return;
      }
      enableBtn.disabled = true;
      var result = await api("/api/admin/auth/2fa/enable", {
        method: "POST",
        body: JSON.stringify({ code: code }),
      });
      if (!result.ok) {
        enableBtn.disabled = false;
        showStatus(errorMessage(result, "فعال‌سازی احراز دو مرحله‌ای ممکن نشد."), true);
        return;
      }
      if (result.body && result.body.user) state.user = result.body.user;
      showStatus("احراز دو مرحله‌ای فعال شد؛ از این پس هنگام ورود کد لازم است.");
      renderAccountView();
    });
    card.appendChild(enableBtn);
  }

  function renderTwoFactorCard(card) {
    clear(card);
    card.appendChild(el("h2", "vk-admin__section-title", "احراز دو مرحله‌ای (TOTP)"));
    if (state.user && state.user.twoFactorEnabled) {
      card.appendChild(
        el(
          "p",
          "vk-admin__hint",
          "احراز دو مرحله‌ای برای این حساب فعال است؛ هنگام ورود، کد ۶ رقمی برنامه‌ی احراز دو مرحله‌ای یا کد بازیابی لازم است."
        )
      );
      return;
    }
    card.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "با فعال‌سازی احراز دو مرحله‌ای، هنگام ورود علاوه بر رمز عبور یک کد ۶ رقمی از برنامه‌ی احراز (مانند Google Authenticator) یا کد بازیابی لازم است."
      )
    );
    var startBtn = el("button", "vk-btn vk-btn--gold", "شروع فعال‌سازی");
    startBtn.type = "button";
    startBtn.addEventListener("click", async function () {
      startBtn.disabled = true;
      var result = await api("/api/admin/auth/2fa/setup", { method: "POST", body: JSON.stringify({}) });
      if (!result.ok) {
        startBtn.disabled = false;
        showStatus(errorMessage(result, "شروع فعال‌سازی ممکن نشد."), true);
        return;
      }
      renderTwoFactorSetup(card, result.body || {});
    });
    card.appendChild(startBtn);
  }

  async function loadSessions(card, note) {
    var result = await api("/api/admin/auth/sessions");
    if (!result.ok) {
      note.textContent = errorMessage(result, "فهرست نشست‌ها در دسترس نیست.");
      return;
    }
    var items = Array.isArray(result.body && result.body.items) ? result.body.items : [];
    var oldBox = card.querySelector(".vk-admin__tablebox");
    if (oldBox) oldBox.parentNode.removeChild(oldBox);
    note.textContent = items.length
      ? "نشست‌های فعال حساب شما؛ نشست‌های دیگر را می‌توانید باطل کنید."
      : "نشست فعالی ثبت نشده است.";
    if (!items.length) return;
    var box = el("div", "vk-admin__tablebox");
    var wrap = el("div", "vk-admin__tablewrap");
    var table = el("table", "vk-admin__table");
    var thead = doc.createElement("thead");
    var headRow = doc.createElement("tr");
    ["دستگاه / مرورگر", "نشانی IP", "زمان ورود", "آخرین فعالیت", "وضعیت"].forEach(function (title) {
      var th = doc.createElement("th");
      th.textContent = title;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = doc.createElement("tbody");
    items.forEach(function (item) {
      var tr = doc.createElement("tr");
      var tdUA = doc.createElement("td");
      var ua = item.userAgent || "";
      tdUA.textContent = ua ? (ua.length > 90 ? ua.slice(0, 90) + "…" : ua) : "نامشخص";
      if (ua) tdUA.title = ua;
      tr.appendChild(tdUA);
      var tdIp = doc.createElement("td");
      tdIp.textContent = item.ip || "—";
      tr.appendChild(tdIp);
      var tdCreated = doc.createElement("td");
      tdCreated.textContent = faDateTime(item.createdAt);
      tr.appendChild(tdCreated);
      var tdSeen = doc.createElement("td");
      tdSeen.textContent = faDateTime(item.lastSeenAt);
      tr.appendChild(tdSeen);
      var tdAction = doc.createElement("td");
      if (item.current) {
        tdAction.appendChild(el("span", "vk-shop-badge", "نشست فعلی"));
      } else {
        var revoke = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "باطل‌کردن");
        revoke.type = "button";
        revoke.addEventListener("click", async function () {
          if (!window.confirm("این نشست باطل شود؟")) return;
          revoke.disabled = true;
          var revokeResult = await api("/api/admin/auth/sessions/" + encodeURIComponent(item.id), {
            method: "DELETE",
          });
          if (!revokeResult.ok) {
            revoke.disabled = false;
            showStatus(errorMessage(revokeResult, "باطل‌کردن نشست ممکن نشد."), true);
            return;
          }
          showStatus("نشست باطل شد.");
          loadSessions(card, note);
        });
        tdAction.appendChild(revoke);
      }
      tr.appendChild(tdAction);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    box.appendChild(wrap);
    card.appendChild(box);
  }

  function renderAccountView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var info = el("div", "vk-panel vk-admin__section");
    info.appendChild(el("h2", "vk-admin__section-title", "مشخصات نشست"));
    info.appendChild(el("p", "vk-maraje__meta", "نام کاربری: " + (state.user.username || "")));
    info.appendChild(el("p", "vk-maraje__meta", "نقش: " + (state.user.roleLabel || ROLE_LABELS[state.user.role] || state.user.role)));
    info.appendChild(el("p", "vk-maraje__meta", "احراز دو مرحله‌ای: " + (state.user.twoFactorEnabled ? "فعال" : "غیرفعال")));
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
      if (result.body && result.body.user) state.user = result.body.user;
      current.value = "";
      next.value = "";
      again.value = "";
      showStatus("رمز عبور تغییر کرد و نشست تازه شد.");
    });
    card.appendChild(submit);
    view.appendChild(card);

    var twoFactorCard = el("div", "vk-panel vk-admin__section");
    renderTwoFactorCard(twoFactorCard);
    view.appendChild(twoFactorCard);

    var sessionsCard = el("div", "vk-panel vk-admin__section");
    sessionsCard.appendChild(el("h2", "vk-admin__section-title", "نشست‌های فعال"));
    var sessionsNote = el("p", "vk-admin__hint", "در حال بارگذاری نشست‌های فعال…");
    sessionsCard.appendChild(sessionsNote);
    view.appendChild(sessionsCard);
    loadSessions(sessionsCard, sessionsNote);
  }

  /* ---------- قراردادساز: قالب‌ها، پیش‌نویس‌ها و بازبینی تخصصی ---------- */

  function contractStatusBadge(status) {
    var cls = "vk-shop-badge";
    if (status === "paid") cls += " vk-shop-badge--paid";
    else if (status === "failed" || status === "canceled") cls += " vk-shop-badge--failed";
    return el("span", cls, CONTRACT_REVIEW_STATUS[status] || status || "—");
  }

  function contractCell(text) {
    var td = doc.createElement("td");
    td.textContent = text == null ? "—" : String(text);
    return td;
  }

  function renderContractConfigCard(config, meta) {
    var card = el("div", "vk-panel vk-admin__section");
    card.appendChild(el("h2", "vk-admin__section-title", "هزینه‌ی بازبینی تخصصی"));
    card.appendChild(
      el("p", "vk-admin__hint", "مبلغ بازبینی تخصصی قرارداد (به ریال) که هنگام سفارش بازبینی از کاربر دریافت می‌شود؛ صفر یعنی هزینه تعیین نشده است.")
    );
    var input = makeInput("number", "contract-fee", config.reviewFeeIRR || 0);
    input.min = "0";
    input.step = "1";
    input.setAttribute("dir", "ltr");
    card.appendChild(formField("هزینه‌ی بازبینی (ریال)", input));
    if (meta && meta.gatewayConfigured === false) {
      card.appendChild(
        el("p", "vk-admin__hint", "درگاه پرداخت زرین‌پال پیکربندی نشده است؛ سفارش‌های بازبینی «در انتظار پرداخت» ثبت می‌شوند و پرداخت را می‌توانید از همین صفحه دستی تأیید کنید.")
      );
    }
    if (can("entities:write")) {
      var save = el("button", "vk-btn vk-btn--gold", "ذخیره‌ی هزینه");
      save.type = "button";
      save.addEventListener("click", async function () {
        save.disabled = true;
        var result = await api("/api/admin/contracts/config", {
          method: "PUT",
          body: JSON.stringify({ reviewFeeIRR: Number(input.value) }),
        });
        save.disabled = false;
        showStatus(result.ok ? "هزینه‌ی بازبینی ذخیره شد." : errorMessage(result, "ذخیره‌ی هزینه انجام نشد."), !result.ok);
        if (result.ok) renderContractsView();
      });
      card.appendChild(save);
    }
    return card;
  }

  function renderContractTemplatesCard(templates) {
    var card = el("div", "vk-panel vk-admin__section");
    card.appendChild(el("h2", "vk-admin__section-title", "قالب‌های قرارداد"));
    card.appendChild(
      el("p", "vk-admin__hint", "قالب‌ها فیلدهای فرم و بندهای متن قرارداد را تعیین می‌کنند و در صفحه‌ی قراردادساز سایت به کاربر نشان داده می‌شوند؛ فقط قالب‌های فعال نمایش داده می‌شوند.")
    );
    if (can("entities:write")) {
      var add = el("button", "vk-btn vk-btn--gold", "قالب جدید");
      add.type = "button";
      add.addEventListener("click", function () {
        openContractTemplateEditor(null);
      });
      card.appendChild(add);
    }
    if (!templates.length) {
      card.appendChild(el("p", "vk-maraje__warn", "هنوز قالب قراردادی تعریف نشده است."));
      return card;
    }
    var wrap = el("div", "vk-admin__tablewrap");
    var table = el("table", "vk-admin__table");
    var thead = doc.createElement("thead");
    var headRow = doc.createElement("tr");
    ["عنوان", "شناسه", "فیلدها", "بندها", "وضعیت", "عملیات"].forEach(function (column) {
      var th = doc.createElement("th");
      th.textContent = column;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = doc.createElement("tbody");
    templates.forEach(function (template) {
      var tr = doc.createElement("tr");
      tr.appendChild(contractCell(template.title));
      var idTd = doc.createElement("td");
      idTd.setAttribute("dir", "ltr");
      idTd.textContent = template.id;
      tr.appendChild(idTd);
      tr.appendChild(contractCell(faNum((template.fields || []).length)));
      tr.appendChild(contractCell(faNum((template.clauses || []).length)));
      var statusTd = doc.createElement("td");
      statusTd.appendChild(
        el(
          "span",
          "vk-shop-badge" + (template.active === false ? " vk-shop-badge--failed" : " vk-shop-badge--paid"),
          template.active === false ? "غیرفعال" : "فعال"
        )
      );
      tr.appendChild(statusTd);
      var actions = doc.createElement("td");
      actions.className = "vk-admin__row-actions";
      if (can("entities:write")) {
        var edit = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "ویرایش");
        edit.type = "button";
        edit.addEventListener("click", function () {
          openContractTemplateEditor(template);
        });
        actions.appendChild(edit);
        var remove = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف");
        remove.type = "button";
        remove.addEventListener("click", async function () {
          if (!window.confirm(TEXT.confirmContractTemplateDelete)) return;
          remove.disabled = true;
          var result = await api("/api/admin/contracts/templates/" + encodeURIComponent(template.id), { method: "DELETE" });
          showStatus(result.ok ? "قالب قرارداد حذف شد." : errorMessage(result, "حذف انجام نشد."), !result.ok);
          if (result.ok) renderContractsView();
          else remove.disabled = false;
        });
        actions.appendChild(remove);
      }
      tr.appendChild(actions);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
    return card;
  }

  function renderContractDraftsCard(drafts) {
    var card = el("div", "vk-panel vk-admin__section");
    card.appendChild(el("h2", "vk-admin__section-title", "پیش‌نویس‌های ذخیره‌شده"));
    card.appendChild(
      el("p", "vk-admin__hint", "پیش‌نویس‌های کاربران در صفحه‌ی قراردادساز؛ متن هر پیش‌نویس فقط در پنل مدیریت دیده می‌شود و بدون شناسه‌ی دسترسی در سایت در دسترس نیست.")
    );
    if (!drafts.length) {
      card.appendChild(el("p", "vk-maraje__warn", "هنوز پیش‌نویسی ذخیره نشده است."));
      return card;
    }
    var wrap = el("div", "vk-admin__tablewrap");
    var table = el("table", "vk-admin__table");
    var thead = doc.createElement("thead");
    var headRow = doc.createElement("tr");
    ["کد سند", "قالب", "بازبینی", "آخرین تغییر", "عملیات"].forEach(function (column) {
      var th = doc.createElement("th");
      th.textContent = column;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var detail = el("div", "vk-admin__section");
    detail.hidden = true;
    var tbody = doc.createElement("tbody");
    drafts.forEach(function (row) {
      var tr = doc.createElement("tr");
      var codeTd = doc.createElement("td");
      codeTd.setAttribute("dir", "ltr");
      codeTd.textContent = row.code;
      tr.appendChild(codeTd);
      tr.appendChild(contractCell(row.templateTitle || row.templateId));
      var reviewTd = doc.createElement("td");
      if (row.reviewStatus) reviewTd.appendChild(contractStatusBadge(row.reviewStatus));
      else reviewTd.textContent = "—";
      tr.appendChild(reviewTd);
      tr.appendChild(contractCell(faDateTime(row.updatedAt)));
      var actions = doc.createElement("td");
      var viewBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "نمایش متن");
      viewBtn.type = "button";
      viewBtn.addEventListener("click", async function () {
        viewBtn.disabled = true;
        var result = await api("/api/admin/contracts/drafts/" + encodeURIComponent(row.code));
        viewBtn.disabled = false;
        if (!result.ok) {
          showStatus(errorMessage(result, "دریافت پیش‌نویس ممکن نشد."), true);
          return;
        }
        var draft = (result.body && result.body.draft) || {};
        clear(detail);
        detail.hidden = false;
        detail.appendChild(el("p", "vk-admin__edittitle", "پیش‌نویس " + draft.code + " — " + (draft.templateTitle || "")));
        detail.appendChild(el("p", "vk-admin__hint", "آخرین به‌روزرسانی: " + faDateTime(draft.updatedAt)));
        var textBox = el("div", "vk-panel");
        textBox.style.whiteSpace = "pre-wrap";
        textBox.style.lineHeight = "1.9";
        textBox.style.fontSize = "0.9rem";
        textBox.textContent = (draft.rendered && draft.rendered.text) || "";
        detail.appendChild(textBox);
        try {
          detail.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
          /* بدون اسکرول هم کار می‌کند */
        }
      });
      actions.appendChild(viewBtn);
      tr.appendChild(actions);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
    card.appendChild(detail);
    return card;
  }

  function renderContractReviewsCard(reviews) {
    var card = el("div", "vk-panel vk-admin__section");
    card.appendChild(el("h2", "vk-admin__section-title", "سفارش‌های بازبینی تخصصی"));
    card.appendChild(
      el("p", "vk-admin__hint", "سفارش‌های بازبینی ثبت‌شده از صفحه‌ی قراردادساز؛ پرداخت زرین‌پال سمت سرور تأیید می‌شود و در صورت نیاز می‌توانید پرداخت را دستی تأیید یا سفارش را لغو کنید.")
    );
    if (!reviews.length) {
      card.appendChild(el("p", "vk-maraje__warn", "هنوز سفارش بازبینی ثبت نشده است."));
      return card;
    }
    var editable = can("entities:write");
    var wrap = el("div", "vk-admin__tablewrap");
    var table = el("table", "vk-admin__table");
    var thead = doc.createElement("thead");
    var headRow = doc.createElement("tr");
    ["کد سفارش", "کد سند", "متقاضی", "مبلغ", "وضعیت", "تاریخ", "عملیات"].forEach(function (column) {
      var th = doc.createElement("th");
      th.textContent = column;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = doc.createElement("tbody");
    reviews.forEach(function (row) {
      var tr = doc.createElement("tr");
      var codeTd = doc.createElement("td");
      codeTd.setAttribute("dir", "ltr");
      codeTd.textContent = row.code;
      tr.appendChild(codeTd);
      var draftTd = doc.createElement("td");
      draftTd.setAttribute("dir", "ltr");
      draftTd.textContent = row.draftCode || "—";
      tr.appendChild(draftTd);
      tr.appendChild(contractCell(row.buyerName + (row.buyerPhone ? " — " + row.buyerPhone : "")));
      tr.appendChild(contractCell(moneyIRR(row.feeIRR)));
      var statusTd = doc.createElement("td");
      statusTd.appendChild(contractStatusBadge(row.status));
      tr.appendChild(statusTd);
      tr.appendChild(contractCell(faDateTime(row.createdAt)));
      var actions = doc.createElement("td");
      actions.className = "vk-admin__row-actions";
      if (editable && row.status !== "paid" && row.status !== "canceled") {
        var confirmBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "تأیید پرداخت");
        confirmBtn.type = "button";
        confirmBtn.addEventListener("click", async function () {
          if (!window.confirm(TEXT.confirmContractReviewConfirm)) return;
          confirmBtn.disabled = true;
          var result = await api("/api/admin/contracts/reviews/" + encodeURIComponent(row.code), {
            method: "POST",
            body: JSON.stringify({ action: "confirm" }),
          });
          showStatus(result.ok ? "پرداخت بازبینی تأیید شد." : errorMessage(result, "تأیید انجام نشد."), !result.ok);
          renderContractsView();
        });
        actions.appendChild(confirmBtn);
        var cancelBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "لغو");
        cancelBtn.type = "button";
        cancelBtn.addEventListener("click", async function () {
          if (!window.confirm(TEXT.confirmContractReviewCancel)) return;
          cancelBtn.disabled = true;
          var result = await api("/api/admin/contracts/reviews/" + encodeURIComponent(row.code), {
            method: "POST",
            body: JSON.stringify({ action: "cancel" }),
          });
          showStatus(result.ok ? "سفارش بازبینی لغو شد." : errorMessage(result, "لغو انجام نشد."), !result.ok);
          renderContractsView();
        });
        actions.appendChild(cancelBtn);
      }
      tr.appendChild(actions);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
    return card;
  }

  function openContractTemplateEditor(template) {
    var editingId = template ? template.id : "";
    state.editing = { type: "contract-template", id: editingId || null };
    var form = openEditorShell(template ? "ویرایش قالب قرارداد" : "قالب قرارداد جدید");

    var titleInput = makeInput("text", "contract-tpl-title", template ? template.title : "", "مثلاً قرارداد اجاره‌ی ملک مسکونی");
    form.appendChild(formField("عنوان قالب", titleInput));

    var idInput = makeInput("text", "contract-tpl-id", template ? template.id : "", "مثلاً lease-residential");
    idInput.setAttribute("dir", "ltr");
    if (template) idInput.disabled = true;
    form.appendChild(
      formField(
        "شناسه‌ی قالب (لاتین)",
        idInput,
        template ? "شناسه پس از ساخت تغییر نمی‌کند." : "با حرف کوچک لاتین شروع شود و فقط حروف کوچک لاتین، عدد و خط تیره داشته باشد."
      )
    );

    var descInput = makeTextarea("contract-tpl-desc", template ? template.description || "" : "", 2);
    form.appendChild(formField("توضیح کوتاه (روی کارت قالب در سایت)", descInput));

    var introInput = makeTextarea(
      "contract-tpl-intro",
      template ? template.intro || "" : "",
      4,
      "متن ابتدای قرارداد؛ می‌تواند از {{field_id}} استفاده کند."
    );
    form.appendChild(formField("مقدمه‌ی قرارداد", introInput));

    var activeSelect = makeSelect(
      "contract-tpl-active",
      [
        { value: "active", label: "فعال (در سایت نمایش داده شود)" },
        { value: "inactive", label: "غیرفعال" },
      ],
      template && template.active === false ? "inactive" : "active"
    );
    form.appendChild(formField("وضعیت نمایش", activeSelect));

    form.appendChild(el("p", "vk-admin__edittitle", "فیلدهای فرم"));
    form.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "فیلد «شروط اختصاصی» (با شناسه‌ی special_terms) همیشه در مرحله‌ی شروط اختصاصی قراردادساز هست؛ اگر خودتان فیلدی با همین شناسه بسازید همان استفاده می‌شود."
      )
    );
    var fieldsBox = el("div", "vk-admin__fieldrows");
    form.appendChild(fieldsBox);
    var fieldRows = [];

    function addFieldRow(field) {
      field = field || {};
      var row = el("div", "vk-panel");
      var labelInput = makeInput("text", "", field.label || "", "عنوان فیلد، مثلاً نام موجر");
      var idField = makeInput("text", "", field.id || "", "full_name");
      idField.setAttribute("dir", "ltr");
      var stepSelect = makeSelect("", CONTRACT_STEPS, field.step || "parties");
      var typeSelect = makeSelect("", CONTRACT_FIELD_TYPES, field.type || "text");
      var requiredSelect = makeSelect(
        "",
        [
          { value: "no", label: "اختیاری" },
          { value: "yes", label: "الزامی" },
        ],
        field.required ? "yes" : "no"
      );
      var optionsInput = makeInput("text", "", (field.options || []).join("، "), "فقط برای فیلد انتخابی: گزینه‌ها را با ویرگول جدا کنید");
      var placeholderInput = makeInput("text", "", field.placeholder || "", "متن راهنمای داخل فیلد");
      var hintInput = makeInput("text", "", field.hint || "", "توضیح کوتاه زیر فیلد");
      row.appendChild(formField("عنوان فیلد", labelInput));
      row.appendChild(formField("شناسه‌ی فیلد (لاتین، برای {{…}})", idField));
      row.appendChild(formField("مرحله", stepSelect));
      row.appendChild(formField("نوع", typeSelect));
      row.appendChild(formField("الزام", requiredSelect));
      row.appendChild(formField("گزینه‌ها", optionsInput));
      row.appendChild(formField("متن راهنما", placeholderInput));
      row.appendChild(formField("توضیح زیر فیلد", hintInput));
      var entry = {
        labelInput: labelInput,
        idInput: idField,
        stepSelect: stepSelect,
        typeSelect: typeSelect,
        requiredSelect: requiredSelect,
        optionsInput: optionsInput,
        placeholderInput: placeholderInput,
        hintInput: hintInput,
      };
      var remove = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف فیلد");
      remove.type = "button";
      remove.addEventListener("click", function () {
        var index = fieldRows.indexOf(entry);
        if (index !== -1) fieldRows.splice(index, 1);
        fieldsBox.removeChild(row);
      });
      row.appendChild(remove);
      fieldRows.push(entry);
      fieldsBox.appendChild(row);
    }

    (template && Array.isArray(template.fields) ? template.fields : []).forEach(addFieldRow);
    var addFieldBtn = el("button", "vk-btn vk-btn--ghost", "افزودن فیلد");
    addFieldBtn.type = "button";
    addFieldBtn.addEventListener("click", function () {
      addFieldRow(null);
    });
    form.appendChild(addFieldBtn);

    form.appendChild(el("p", "vk-admin__edittitle", "بندها و مواد قرارداد"));
    form.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "در متن بندها برای درج مقدار فیلدها از {{field_id}} استفاده کنید؛ مثلاً {{full_name}}. مقدار خالی با «………………» پر می‌شود و فیلد بله/خیر به «بله» یا «خیر» تبدیل می‌شود."
      )
    );
    var clausesBox = el("div", "vk-admin__fieldrows");
    form.appendChild(clausesBox);
    var clauseRows = [];

    function addClauseRow(clause) {
      clause = clause || {};
      var row = el("div", "vk-panel");
      var titleInput = makeInput("text", "", clause.title || "", "عنوان بند، مثلاً ماده ۱ — طرفین قرارداد");
      var cidInput = makeInput("text", "", clause.id || "", "clause_parties");
      cidInput.setAttribute("dir", "ltr");
      var textInput = makeTextarea("", clause.text || "", 5, "متن بند؛ مثلاً: این قرارداد بین {{full_name}} با کد ملی {{national_id}} منعقد می‌شود.");
      row.appendChild(formField("عنوان بند", titleInput));
      row.appendChild(formField("شناسه‌ی بند (لاتین)", cidInput));
      row.appendChild(formField("متن بند", textInput));
      var entry = { titleInput: titleInput, idInput: cidInput, textInput: textInput };
      var remove = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف بند");
      remove.type = "button";
      remove.addEventListener("click", function () {
        var index = clauseRows.indexOf(entry);
        if (index !== -1) clauseRows.splice(index, 1);
        clausesBox.removeChild(row);
      });
      row.appendChild(remove);
      clauseRows.push(entry);
      clausesBox.appendChild(row);
    }

    (template && Array.isArray(template.clauses) ? template.clauses : []).forEach(addClauseRow);
    var addClauseBtn = el("button", "vk-btn vk-btn--ghost", "افزودن بند");
    addClauseBtn.type = "button";
    addClauseBtn.addEventListener("click", function () {
      addClauseRow(null);
    });
    form.appendChild(addClauseBtn);

    state.saveHandler = async function () {
      var fields = fieldRows
        .map(function (row, index) {
          var givenId = row.idInput.value.trim();
          return {
            givenId: givenId,
            field: {
              id: givenId || "field_" + (index + 1),
              label: row.labelInput.value.trim(),
              step: row.stepSelect.value,
              type: row.typeSelect.value,
              required: row.requiredSelect.value === "yes",
              options: row.optionsInput.value
                .split(/[،,\n]/)
                .map(function (option) {
                  return option.trim();
                })
                .filter(Boolean),
              placeholder: row.placeholderInput.value.trim(),
              hint: row.hintInput.value.trim(),
            },
          };
        })
        .filter(function (entry) {
          return entry.givenId || entry.field.label;
        })
        .map(function (entry) {
          return entry.field;
        });
      var clauses = clauseRows
        .map(function (row) {
          return {
            id: row.idInput.value.trim(),
            title: row.titleInput.value.trim(),
            text: row.textInput.value,
          };
        })
        .filter(function (clause) {
          return clause.title || clause.text || clause.id;
        });
      var payload = {
        id: editingId || idInput.value.trim(),
        title: titleInput.value.trim(),
        description: descInput.value.trim(),
        intro: introInput.value,
        active: activeSelect.value === "active",
        fields: fields,
        clauses: clauses,
      };
      var result = editingId
        ? await api("/api/admin/contracts/templates/" + encodeURIComponent(editingId), {
            method: "PUT",
            body: JSON.stringify(payload),
          })
        : await api("/api/admin/contracts/templates", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      if (!result.ok) {
        var extra = "";
        if (result.body && Array.isArray(result.body.errors) && result.body.errors.length) {
          extra =
            " " +
            result.body.errors
              .slice(0, 3)
              .map(function (item) {
                return item.message;
              })
              .join(" ");
        }
        showStatus(errorMessage(result, "ذخیره‌ی قالب انجام نشد.") + extra, true);
        return;
      }
      closeEditor();
      showStatus(editingId ? "قالب قرارداد به‌روزرسانی شد." : "قالب قرارداد ساخته شد.");
      renderContractsView();
    };
  }

  async function renderContractsView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    view.appendChild(el("p", "vk-contact__note", "در حال بارگذاری قراردادساز…"));
    var results = await Promise.all([
      api("/api/admin/contracts/config"),
      api("/api/admin/contracts/templates"),
      api("/api/admin/contracts/drafts"),
      api("/api/admin/contracts/reviews"),
    ]);
    clear(view);
    var failed = results.filter(function (result) {
      return !result.ok;
    });
    if (failed.length) {
      view.appendChild(el("p", "vk-maraje__warn", errorMessage(failed[0], "دریافت داده‌ی قراردادساز ممکن نشد.")));
      return;
    }
    var config = (results[0].body && results[0].body.config) || {};
    var templates = (results[1].body && results[1].body.items) || [];
    var drafts = (results[2].body && results[2].body.items) || [];
    var reviews = (results[3].body && results[3].body.items) || [];

    view.appendChild(renderContractConfigCard(config, results[0].body));
    view.appendChild(renderContractTemplatesCard(templates));
    view.appendChild(renderContractDraftsCard(drafts));
    view.appendChild(renderContractReviewsCard(reviews));
  }

  /* ---------- سفارش خدمات حقوقی ---------- */

  var SERVICE_ORDER_STATUS = {
    new: "ثبت‌شده — در انتظار بررسی دفتر",
    quoted: "برآورد قیمت اعلام‌شده",
    in_progress: "در حال انجام",
    awaiting_documents: "در انتظار مدارک تکمیلی",
    delivered: "نتیجه تحویل شد",
    completed: "تکمیل‌شده",
    cancelled: "لغوشده",
  };

  var SERVICE_ORDER_CURRENCY = { IRR: "ریال", IRT: "تومان" };

  function serviceOrderBadgeClass(status) {
    if (status === "delivered" || status === "completed") return "vk-shop-badge vk-shop-badge--paid";
    if (status === "cancelled") return "vk-shop-badge vk-shop-badge--failed";
    return "vk-shop-badge";
  }

  function serviceOrderEstimate(estimate) {
    if (!estimate || !estimate.amount) return "پس از بررسی دفتر";
    return faNum(estimate.amount) + " " + (SERVICE_ORDER_CURRENCY[estimate.currency] || "تومان");
  }

  function serviceOrderFileSize(bytes) {
    if (bytes == null) return "—";
    if (bytes < 1024) return faNum(bytes) + " بایت";
    return faNum(Math.round(bytes / 1024)) + " کیلوبایت";
  }

  function serviceOrderFilePayload(file, done) {
    if (!file) {
      done("فایلی انتخاب نشده است.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      done("حجم هر فایل حداکثر ۱۰ مگابایت است.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      done(null, { name: file.name, type: file.type || "", dataBase64: String(reader.result || "") });
    };
    reader.onerror = function () {
      done("خواندن فایل ممکن نشد.");
    };
    reader.readAsDataURL(file);
  }

  async function serviceOrderRequest(code, payload) {
    return api("/api/admin/service-orders/" + encodeURIComponent(code), {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  function renderServiceOrdersView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var toolbar = el("div", "vk-admin__toolbar");
    var search = makeInput("search", "service-orders-search", state.serviceOrders.q, "جستجو در کد، نام، تلفن، خدمت یا موضوع…");
    search.setAttribute("aria-label", "جستجوی سفارش خدمات");
    var statusOptions = [{ value: "", label: "همه‌ی وضعیت‌ها" }];
    Object.keys(SERVICE_ORDER_STATUS).forEach(function (key) {
      statusOptions.push({ value: key, label: SERVICE_ORDER_STATUS[key] });
    });
    var statusSelect = makeSelect("service-orders-status", statusOptions, state.serviceOrders.status);
    statusSelect.setAttribute("aria-label", "فیلتر وضعیت");
    var refresh = el("button", "vk-btn vk-btn--ghost", "تازه‌سازی");
    refresh.type = "button";
    toolbar.appendChild(search);
    toolbar.appendChild(statusSelect);
    toolbar.appendChild(refresh);
    view.appendChild(toolbar);
    view.appendChild(
      el(
        "p",
        "vk-contact__note",
        "سفارش‌های خدمات ثبت‌شده در سایت؛ مدارک در فضای خصوصی سرور نگه داشته می‌شوند و دانلود فقط با لینک زمان‌دار و برای مالک سفارش یا دفتر ممکن است."
      )
    );
    var tableBox = el("div", "vk-admin__tablebox");
    view.appendChild(tableBox);

    function paint() {
      clear(tableBox);
      var query = (search.value || "").trim().toLowerCase();
      var statusFilter = statusSelect.value;
      state.serviceOrders.q = query;
      state.serviceOrders.status = statusFilter;
      var rows = (state.serviceOrders.items || []).filter(function (row) {
        if (statusFilter && row.status !== statusFilter) return false;
        if (query && JSON.stringify(row).toLowerCase().indexOf(query) === -1) return false;
        return true;
      });
      if (!rows.length) {
        tableBox.appendChild(el("p", "vk-maraje__warn", "سفارشی با این شرایط ثبت نشده است."));
        return;
      }
      var wrap = el("div", "vk-admin__tablewrap");
      var table = el("table", "vk-admin__table");
      var thead = doc.createElement("thead");
      var headRow = doc.createElement("tr");
      ["کد", "مشتری (مالک)", "خدمت", "وضعیت", "برآورد قیمت", "کارشناس", "مدارک", "تاریخ", "عملیات"].forEach(function (column) {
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
          td.textContent = text == null || text === "" ? "—" : String(text);
          return td;
        }
        tr.appendChild(cell(row.code));
        tr.appendChild(cell((row.buyerName || "") + (row.buyerPhone ? " — " + row.buyerPhone : "")));
        tr.appendChild(cell(row.serviceTitle));
        var statusTd = doc.createElement("td");
        statusTd.appendChild(el("span", serviceOrderBadgeClass(row.status), SERVICE_ORDER_STATUS[row.status] || row.statusLabel || row.status));
        tr.appendChild(statusTd);
        tr.appendChild(cell(row.estimate ? serviceOrderEstimate(row.estimate) : "—"));
        tr.appendChild(cell(row.expertName || "—"));
        tr.appendChild(cell(faNum(row.documentsCount || 0) + (row.resultCount ? " (نتیجه: " + faNum(row.resultCount) + ")" : "")));
        tr.appendChild(cell(faDateTime(row.updatedAt || row.createdAt)));
        var actions = doc.createElement("td");
        var open = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "جزئیات و مدیریت");
        open.type = "button";
        open.addEventListener("click", function () {
          openServiceOrder(row.code);
        });
        actions.appendChild(open);
        tr.appendChild(actions);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      tableBox.appendChild(wrap);
    }

    async function load() {
      clear(tableBox);
      tableBox.appendChild(el("p", "vk-contact__note", "در حال بارگذاری…"));
      var result = await api("/api/admin/service-orders");
      if (!result.ok) {
        clear(tableBox);
        tableBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت سفارش‌ها ممکن نشد.")));
        return;
      }
      state.serviceOrders.items = (result.body && result.body.items) || [];
      paint();
    }

    search.addEventListener("input", paint);
    statusSelect.addEventListener("change", paint);
    refresh.addEventListener("click", load);
    load();
  }

  async function openServiceOrder(code) {
    showStatus("در حال دریافت سفارش…");
    var result = await api("/api/admin/service-orders/" + encodeURIComponent(code));
    if (!result.ok) {
      showStatus(errorMessage(result, "دریافت سفارش ممکن نشد."), true);
      return;
    }
    showStatus("");
    state.serviceOrders.code = code;
    renderServiceOrderDetail(result.body.order || {});
  }

  function renderServiceOrderDetail(order) {
    var view = doc.getElementById("admin-view");
    clear(view);
    var back = el("button", "vk-btn vk-btn--ghost", "بازگشت به فهرست سفارش‌ها");
    back.type = "button";
    back.addEventListener("click", renderServiceOrdersView);
    view.appendChild(back);

    var available = order.availableActions || {};

    async function act(payload, successText) {
      showStatus("در حال انجام…");
      var result = await serviceOrderRequest(order.code, payload);
      if (!result.ok) {
        showStatus(errorMessage(result, "عملیات انجام نشد."), true);
        return;
      }
      renderServiceOrderDetail(result.body.order || {});
      showStatus(successText || "انجام شد.");
    }

    function panel(title) {
      var card = el("section", "vk-panel vk-admin__section");
      if (title) card.appendChild(el("h2", "vk-admin__section-title", title));
      view.appendChild(card);
      return card;
    }

    function metaRow(container, label, value) {
      if (value == null || value === "") return;
      var row = el("p", "vk-maraje__meta");
      row.appendChild(el("strong", "", label + ": "));
      row.appendChild(el("span", "", String(value)));
      container.appendChild(row);
    }

    /* مشخصات سفارش و مالک آن */
    var info = panel((order.service && order.service.title) || "سفارش خدمات");
    var headLine = el("p", "vk-maraje__meta");
    headLine.appendChild(el("strong", "", "کد: "));
    headLine.appendChild(el("span", "", order.code));
    headLine.appendChild(document.createTextNode(" — "));
    headLine.appendChild(el("span", serviceOrderBadgeClass(order.status), SERVICE_ORDER_STATUS[order.status] || order.statusLabel || order.status));
    info.appendChild(headLine);
    metaRow(info, "مالک سفارش (مشتری)", order.buyer && order.buyer.name);
    metaRow(info, "شماره تماس مالک", order.buyer && order.buyer.phone);
    metaRow(info, "رایانامه", order.buyer && order.buyer.email);
    metaRow(info, "موضوع", order.subject);
    if (order.description) info.appendChild(el("p", "", order.description));
    metaRow(info, "تاریخ ثبت", faDateTime(order.createdAt));
    metaRow(info, "آخرین به‌روزرسانی", faDateTime(order.updatedAt));
    metaRow(info, "تاریخ تحویل", faDateTime(order.deliveredAt));
    metaRow(info, "تاریخ تکمیل", faDateTime(order.completedAt));
    metaRow(info, "تاریخ لغو", faDateTime(order.cancelledAt));
    metaRow(info, "دسته خدمت", order.service && order.service.category);

    /* برآورد قیمت */
    var quoteCard = panel("برآورد قیمت");
    if (order.estimate) {
      metaRow(quoteCard, "برآورد فعلی", serviceOrderEstimate(order.estimate));
      if (order.estimate.note) metaRow(quoteCard, "یادداشت", order.estimate.note);
      metaRow(quoteCard, "مبنا", order.estimate.source === "service_price" ? "قیمت اعلام‌شده‌ی خدمت" : "اعلام دفتر");
      metaRow(quoteCard, "زمان اعلام", faDateTime(order.estimate.setAt));
      metaRow(quoteCard, "اعلام‌کننده", order.estimate.setBy);
    } else {
      quoteCard.appendChild(el("p", "vk-contact__note", "هنوز برآورد قیمتی اعلام نشده است."));
    }
    if (available.quote) {
      var quoteAmount = makeInput("number", "service-quote-amount", order.estimate ? order.estimate.amount : "", "مبلغ به عدد");
      quoteAmount.min = "1";
      var quoteCurrency = makeSelect(
        "service-quote-currency",
        [
          { value: "IRT", label: "تومان (IRT)" },
          { value: "IRR", label: "ریال (IRR)" },
        ],
        order.estimate ? order.estimate.currency : "IRT"
      );
      var quoteNote = makeInput("text", "service-quote-note", order.estimate ? order.estimate.note || "" : "", "یادداشت برآورد (اختیاری)");
      quoteCard.appendChild(formField("مبلغ برآورد", quoteAmount, "مبلغ را به عدد صحیح وارد کنید؛ پس از اعلام، سفارش در وضعیت «برآورد قیمت» قرار می‌گیرد."));
      quoteCard.appendChild(formField("واحد پول", quoteCurrency));
      quoteCard.appendChild(formField("یادداشت برآورد", quoteNote));
      var quoteBtn = el("button", "vk-btn vk-btn--gold", "اعلام برآورد قیمت");
      quoteBtn.type = "button";
      quoteBtn.addEventListener("click", function () {
        var amount = Number(quoteAmount.value);
        if (!Number.isInteger(amount) || amount <= 0) {
          showStatus("مبلغ برآورد باید عدد صحیح مثبت باشد.", true);
          return;
        }
        act({ action: "quote", amount: amount, currency: quoteCurrency.value, note: quoteNote.value.trim() }, "برآورد قیمت اعلام شد.");
      });
      quoteCard.appendChild(quoteBtn);
    }

    /* ارجاع به کارشناس */
    var expertCard = panel("ارجاع به کارشناس");
    if (order.expert) {
      metaRow(expertCard, "کارشناس", order.expert.name);
      metaRow(expertCard, "راه تماس", order.expert.contact);
      metaRow(expertCard, "توضیح", order.expert.note);
      metaRow(expertCard, "ارجاع‌دهنده", order.expert.assignedBy);
      metaRow(expertCard, "زمان ارجاع", faDateTime(order.expert.assignedAt));
    } else {
      expertCard.appendChild(el("p", "vk-contact__note", "هنوز کارشناسی برای این سفارش تعیین نشده است."));
    }
    if (available.assign) {
      var expertName = makeInput("text", "service-expert-name", order.expert ? order.expert.name || "" : "", "نام کارشناس");
      var expertContact = makeInput("text", "service-expert-contact", order.expert ? order.expert.contact || "" : "", "راه تماس یا تخصص (اختیاری)");
      var expertNote = makeInput("text", "service-expert-note", order.expert ? order.expert.note || "" : "", "توضیح قابل نمایش به مشتری (اختیاری)");
      expertCard.appendChild(formField("نام کارشناس", expertName));
      expertCard.appendChild(formField("راه تماس / تخصص", expertContact));
      expertCard.appendChild(formField("توضیح", expertNote));
      var assignBtn = el("button", "vk-btn vk-btn--gold", "ارجاع به کارشناس");
      assignBtn.type = "button";
      assignBtn.addEventListener("click", function () {
        if (expertName.value.trim().length < 2) {
          showStatus("نام کارشناس را بنویسید.", true);
          return;
        }
        act(
          {
            action: "assign",
            expertName: expertName.value.trim(),
            expertContact: expertContact.value.trim(),
            expertNote: expertNote.value.trim(),
          },
          "سفارش به کارشناس ارجاع شد."
        );
      });
      expertCard.appendChild(assignBtn);
    }

    /* گردش وضعیت */
    var statusCard = panel("گردش وضعیت");
    var statusButtons = el("div", "vk-hero__actions");

    if (available.start) {
      var startBtn = el("button", "vk-btn vk-btn--gold", "شروع انجام");
      startBtn.type = "button";
      startBtn.addEventListener("click", function () {
        act({ action: "start" }, "سفارش در حال انجام شد.");
      });
      statusButtons.appendChild(startBtn);
    }
    if (available.complete) {
      var completeBtn = el("button", "vk-btn vk-btn--gold", "تأیید تکمیل سفارش");
      completeBtn.type = "button";
      completeBtn.addEventListener("click", function () {
        act({ action: "complete" }, "سفارش تکمیل شد.");
      });
      statusButtons.appendChild(completeBtn);
    }
    if (available.cancel) {
      var cancelBtn = el("button", "vk-btn vk-btn--ghost", "لغو سفارش");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", function () {
        if (!window.confirm("سفارش لغو شود؟ این عملیات در لاگ ثبت می‌شود.")) return;
        act({ action: "cancel" }, "سفارش لغو شد.");
      });
      statusButtons.appendChild(cancelBtn);
    }
    if (statusButtons.firstChild) statusCard.appendChild(statusButtons);

    if (available.requestDocuments) {
      var requestNote = makeTextarea("service-request-note", "", 2, "مدارک یا اطلاعات تکمیلی مورد نیاز را بنویسید…");
      statusCard.appendChild(formField("درخواست مدارک تکمیلی", requestNote, "این متن به‌عنوان پیام برای مشتری ثبت و وضعیت به «در انتظار مدارک تکمیلی» تغییر می‌کند."));
      var requestBtn = el("button", "vk-btn vk-btn--ghost", "درخواست مدارک تکمیلی");
      requestBtn.type = "button";
      requestBtn.addEventListener("click", function () {
        if (requestNote.value.trim().length < 3) {
          showStatus("متن درخواست مدارک را بنویسید.", true);
          return;
        }
        act({ action: "request_documents", note: requestNote.value.trim() }, "درخواست مدارک ثبت شد.");
      });
      statusCard.appendChild(requestBtn);
    }

    if (available.deliver || order.status === "in_progress" || order.status === "awaiting_documents") {
      var deliverNote = makeInput("text", "service-deliver-note", "", "توضیح تحویل نتیجه (اختیاری)");
      statusCard.appendChild(
        formField(
          "تحویل نتیجه",
          deliverNote,
          order.hasResultDocument
            ? "فایل نتیجه بارگذاری شده است؛ با تحویل نتیجه، مشتری آن را همراه پیام می‌بیند."
            : "ابتدا در بخش «بارگذاری فایل نتیجه» فایل را بارگذاری کنید."
        )
      );
      var deliverBtn = el("button", "vk-btn vk-btn--gold", "تحویل نتیجه");
      deliverBtn.type = "button";
      deliverBtn.disabled = !available.deliver;
      deliverBtn.addEventListener("click", function () {
        act({ action: "deliver", note: deliverNote.value.trim() }, "نتیجه‌ی کار به مشتری تحویل شد.");
      });
      statusCard.appendChild(deliverBtn);
    }

    if (!statusButtons.firstChild && !available.requestDocuments && !available.deliver && order.status !== "in_progress" && order.status !== "awaiting_documents") {
      statusCard.appendChild(el("p", "vk-contact__note", "این سفارش در وضعیت نهایی است و عملیات وضعیتی ندارد."));
    }

    /* بارگذاری فایل نتیجه */
    if (available.uploadResult) {
      var resultCard = panel("بارگذاری فایل نتیجه");
      var resultInput = doc.createElement("input");
      resultInput.type = "file";
      resultInput.className = "vk-filter__input";
      resultInput.id = "service-result-file";
      resultInput.accept = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx,.txt";
      resultCard.appendChild(formField("فایل نتیجه", resultInput, "حداکثر ۱۰ مگابایت؛ فایل در فضای خصوصی سرور نگه داشته می‌شود و مشتری آن را با لینک زمان‌دار دریافت می‌کند."));
      var resultBtn = el("button", "vk-btn vk-btn--gold", "بارگذاری فایل نتیجه");
      resultBtn.type = "button";
      resultBtn.addEventListener("click", function () {
        var file = resultInput.files && resultInput.files[0];
        serviceOrderFilePayload(file, async function (error, payload) {
          if (error) {
            showStatus(error, true);
            return;
          }
          resultBtn.disabled = true;
          showStatus("در حال بارگذاری فایل نتیجه…");
          var response = await api("/api/admin/service-orders/" + encodeURIComponent(order.code) + "/documents", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          resultBtn.disabled = false;
          if (!response.ok) {
            showStatus(errorMessage(response, "بارگذاری فایل نتیجه انجام نشد."), true);
            return;
          }
          renderServiceOrderDetail(response.body.order || order);
          showStatus("فایل نتیجه بارگذاری شد.");
        });
      });
      resultCard.appendChild(resultBtn);
    }

    /* مدارک */
    var docsCard = panel("مدارک سفارش");
    var docs = order.documents || [];
    if (!docs.length) {
      docsCard.appendChild(el("p", "vk-contact__note", "هنوز مدرکی بارگذاری نشده است."));
    } else {
      var docsWrap = el("div", "vk-admin__tablewrap");
      var docsTable = el("table", "vk-admin__table");
      var docsHead = doc.createElement("thead");
      var docsHeadRow = doc.createElement("tr");
      ["فایل", "نوع", "بارگذارنده", "حجم", "زمان بارگذاری", "دانلود"].forEach(function (column) {
        var th = doc.createElement("th");
        th.textContent = column;
        docsHeadRow.appendChild(th);
      });
      docsHead.appendChild(docsHeadRow);
      docsTable.appendChild(docsHead);
      var docsBody = doc.createElement("tbody");
      docs.forEach(function (docRow) {
        var tr = doc.createElement("tr");
        var nameTd = doc.createElement("td");
        nameTd.textContent = docRow.name || "—";
        tr.appendChild(nameTd);
        var kindTd = doc.createElement("td");
        kindTd.textContent = docRow.kindLabel || docRow.kind || "—";
        tr.appendChild(kindTd);
        var byTd = doc.createElement("td");
        byTd.textContent = (docRow.uploadedByLabel || "—") + (docRow.actor ? " — " + docRow.actor : "");
        tr.appendChild(byTd);
        var sizeTd = doc.createElement("td");
        sizeTd.textContent = serviceOrderFileSize(docRow.size);
        tr.appendChild(sizeTd);
        var atTd = doc.createElement("td");
        atTd.textContent = faDateTime(docRow.uploadedAt);
        tr.appendChild(atTd);
        var dlTd = doc.createElement("td");
        if (docRow.downloadUrl) {
          var link = el("a", "vk-btn vk-btn--ghost vk-admin__mini", "دانلود");
          link.href = docRow.downloadUrl;
          dlTd.appendChild(link);
        }
        tr.appendChild(dlTd);
        docsBody.appendChild(tr);
      });
      docsTable.appendChild(docsBody);
      docsWrap.appendChild(docsTable);
      docsCard.appendChild(docsWrap);
      docsCard.appendChild(el("p", "vk-shop-preview-none", "لینک‌های دانلود حدود ۱۵ دقیقه اعتبار دارند؛ با بازکردن دوباره‌ی همین سفارش لینک تازه بگیرید."));
    }

    /* پیام‌ها */
    var messagesCard = panel("پیام‌ها با مشتری");
    var messages = order.messages || [];
    if (!messages.length) {
      messagesCard.appendChild(el("p", "vk-contact__note", "هنوز پیامی ثبت نشده است."));
    } else {
      messages.forEach(function (message) {
        var row = el("div", "vk-shop-order");
        row.appendChild(
          el("strong", "", (message.authorLabel || (message.author === "office" ? "دفتر" : "مشتری")) + (message.name ? " — " + message.name : ""))
        );
        row.appendChild(el("p", "vk-contact__note", faDateTime(message.at) + (message.actor ? " — " + message.actor : "")));
        row.appendChild(el("p", "", message.text));
        messagesCard.appendChild(row);
      });
    }
    if (available.message) {
      var messageInput = makeTextarea("service-admin-message", "", 3, "پاسخ خود را برای مشتری بنویسید…");
      messagesCard.appendChild(formField("پیام تازه", messageInput));
      var messageBtn = el("button", "vk-btn vk-btn--gold", "ارسال پیام");
      messageBtn.type = "button";
      messageBtn.addEventListener("click", function () {
        var text = messageInput.value.trim();
        if (!text) {
          showStatus("متن پیام را بنویسید.", true);
          return;
        }
        act({ action: "message", text: text }, "پیام ارسال شد.");
      });
      messagesCard.appendChild(messageBtn);
    }

    /* تاریخچه */
    var historyCard = panel("تاریخچه‌ی سفارش");
    var history = order.history || [];
    if (!history.length) {
      historyCard.appendChild(el("p", "vk-contact__note", "رویدادی ثبت نشده است."));
    } else {
      var list = el("ul", "vk-admin__audit");
      history.slice().reverse().forEach(function (entry) {
        var line = el("li", "vk-admin__audit-line");
        line.textContent =
          faDateTime(entry.at) +
          " — " +
          (entry.actor || entry.by || "—") +
          " — " +
          (entry.actionLabel || entry.action || "?") +
          (entry.fromLabel || entry.toLabel ? " (" + (entry.fromLabel || "—") + " ← " + (entry.toLabel || "—") + ")" : "") +
          (entry.note ? " — " + entry.note : "");
        list.appendChild(line);
      });
      historyCard.appendChild(list);
    }
  }

  /* ---------- کتابخانه‌ی رسانه ---------- */

  function mediaFilePayload(file, done) {
    if (!file) {
      done("ابتدا یک تصویر انتخاب کنید.");
      return;
    }
    if (!/^image\/(?:jpeg|png|webp|gif)$/i.test(file.type || "") && file.type !== "") {
      done("فقط تصاویر JPG، PNG، WebP یا GIF مجاز هستند.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      done("حجم تصویر حداکثر ۵ مگابایت است.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      done(null, { name: file.name, type: file.type || "", dataBase64: String(reader.result || "") });
    };
    reader.onerror = function () {
      done("خواندن فایل تصویر ممکن نشد.");
    };
    reader.readAsDataURL(file);
  }

  function copyTextValue(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return false;
        }
      );
    }
    return Promise.resolve(false);
  }

  function renderMediaView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    var canWrite = can("content:write");

    if (canWrite) {
      var uploadCard = el("div", "vk-panel vk-admin__section");
      uploadCard.appendChild(el("h2", "vk-admin__section-title", "بارگذاری تصویر تازه"));
      var fileInput = doc.createElement("input");
      fileInput.type = "file";
      fileInput.className = "vk-filter__input";
      fileInput.id = "media-upload-file";
      fileInput.accept = "image/jpeg,image/png,image/webp,image/gif";
      uploadCard.appendChild(
        formField(
          "فایل تصویر",
          fileInput,
          "فقط JPG، PNG، WebP یا GIF؛ حداکثر ۵ مگابایت. پسوند، نوع اعلام‌شده و محتوای فایل در سرور بررسی می‌شود."
        )
      );
      var uploadBtn = el("button", "vk-btn vk-btn--gold", "بارگذاری تصویر");
      uploadBtn.type = "button";
      uploadBtn.addEventListener("click", function () {
        var file = fileInput.files && fileInput.files[0];
        mediaFilePayload(file, async function (error, payload) {
          if (error) {
            showStatus(error, true);
            return;
          }
          uploadBtn.disabled = true;
          showStatus("در حال بارگذاری تصویر…");
          var result = await api("/api/admin/media", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          uploadBtn.disabled = false;
          if (!result.ok) {
            showStatus(errorMessage(result, "بارگذاری تصویر انجام نشد."), true);
            return;
          }
          fileInput.value = "";
          showStatus("تصویر بارگذاری شد.");
          loadMedia();
        });
      });
      uploadCard.appendChild(uploadBtn);
      view.appendChild(uploadCard);
    }

    var listCard = el("div", "vk-panel vk-admin__section");
    listCard.appendChild(el("h2", "vk-admin__section-title", "تصاویر کتابخانه"));
    listCard.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "تصاویر از نشانی /media/… فقط‌خواندنی هستند و می‌توانید نشانی آن‌ها را برای استفاده در صفحه‌ها کپی کنید. حذف تصویر در لاگ عملیات ثبت می‌شود."
      )
    );
    var listBox = el("div", "vk-admin__tablebox");
    listCard.appendChild(listBox);
    view.appendChild(listCard);

    async function loadMedia() {
      clear(listBox);
      listBox.appendChild(el("p", "vk-contact__note", "در حال بارگذاری تصاویر…"));
      var result = await api("/api/admin/media");
      clear(listBox);
      if (!result.ok) {
        listBox.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت تصاویر ممکن نشد.")));
        return;
      }
      var items = (result.body && result.body.items) || [];
      if (!items.length) {
        listBox.appendChild(el("p", "vk-maraje__warn", "هنوز تصویری بارگذاری نشده است."));
        return;
      }
      var grid = el("div", "vk-media-grid");
      items.forEach(function (item) {
        var card = el("article", "vk-media-card");
        var img = doc.createElement("img");
        img.src = item.url;
        img.alt = item.name || "تصویر کتابخانه";
        img.loading = "lazy";
        img.decoding = "async";
        card.appendChild(img);

        var meta = el("div", "vk-media-card__meta");
        meta.appendChild(el("strong", "", item.name || item.id));
        meta.appendChild(el("p", "vk-admin__muted", serviceOrderFileSize(item.size) + " — " + faDateTime(item.uploadedAt)));
        var urlInput = makeInput("text", "", item.url);
        urlInput.readOnly = true;
        urlInput.setAttribute("dir", "ltr");
        urlInput.setAttribute("aria-label", "نشانی تصویر");
        urlInput.addEventListener("focus", function () {
          urlInput.select();
        });
        meta.appendChild(urlInput);

        var actions = el("div", "vk-admin__row-actions");
        var viewLink = el("a", "vk-btn vk-btn--ghost vk-admin__mini", "مشاهده");
        viewLink.href = item.url;
        viewLink.target = "_blank";
        viewLink.rel = "noopener";
        actions.appendChild(viewLink);
        var copyBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "کپی نشانی");
        copyBtn.type = "button";
        copyBtn.addEventListener("click", async function () {
          var fullUrl = window.location.origin + item.url;
          var copied = await copyTextValue(fullUrl);
          if (!copied) {
            urlInput.focus();
            urlInput.select();
            try {
              copied = doc.execCommand("copy");
            } catch (error) {
              copied = false;
            }
          }
          showStatus(copied ? "نشانی تصویر کپی شد." : "کپی شدن ممکن نشد؛ نشانی را دستی بردارید.", !copied);
        });
        actions.appendChild(copyBtn);
        if (canWrite) {
          var delBtn = el("button", "vk-btn vk-btn--ghost vk-admin__mini", "حذف");
          delBtn.type = "button";
          delBtn.addEventListener("click", async function () {
            if (!window.confirm("تصویر «" + (item.name || item.id) + "» حذف شود؟ این عملیات در لاگ ثبت می‌شود.")) return;
            delBtn.disabled = true;
            var delResult = await api("/api/admin/media/" + encodeURIComponent(item.id), { method: "DELETE" });
            if (!delResult.ok) {
              delBtn.disabled = false;
              showStatus(errorMessage(delResult, "حذف تصویر انجام نشد."), true);
              return;
            }
            showStatus("تصویر حذف شد.");
            loadMedia();
          });
          actions.appendChild(delBtn);
        }
        meta.appendChild(actions);
        card.appendChild(meta);
        grid.appendChild(card);
      });
      listBox.appendChild(grid);
    }

    loadMedia();
  }

  /* ---------- تنظیمات سراسری سایت ---------- */

  async function renderSettingsView() {
    var view = doc.getElementById("admin-view");
    clear(view);
    view.appendChild(el("p", "vk-contact__note", "در حال دریافت تنظیمات سایت…"));
    var result = await api("/api/admin/settings");
    clear(view);
    if (!result.ok) {
      view.appendChild(el("p", "vk-maraje__warn", errorMessage(result, "دریافت تنظیمات سایت ممکن نشد.")));
      return;
    }
    var settings = (result.body && result.body.settings) || {};

    var card = el("div", "vk-panel vk-admin__section");
    card.appendChild(el("h2", "vk-admin__section-title", "اطلاعات تماس و شبکه‌های اجتماعی"));
    card.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "این مقادیر در همه‌ی صفحه‌های سایت اعمال می‌شوند: دکمه‌های تماس تلفنی، واتساپ، تلگرام، ایتا، بله و اینستاگرام. تغییرات پس از ذخیره، با بازشدن یا تازه‌سازی صفحه‌های سایت نمایان می‌شوند."
      )
    );

    var fields = [
      { key: "phone", label: "شماره‌ی تلفن دفتر", hint: "مثلاً ۰۹۱۵۱۱۹۵۱۹۷ یا +989151195197", type: "tel" },
      { key: "whatsapp", label: "واتساپ", hint: "شماره‌ی واتساپ (مثلاً 989151195197) یا نام کاربری (مثلاً halehkhalili)" },
      { key: "telegram", label: "تلگرام", hint: "نام کاربری (مثلاً channel) یا شماره با پیش‌شماره (مثلاً +989151195197)" },
      { key: "eitaa", label: "ایتا", hint: "نام کاربری یا شماره‌ی حساب/کانال در ایتا" },
      { key: "bale", label: "بله", hint: "نام کاربری یا شماره‌ی حساب/کانال در بله" },
      { key: "instagram", label: "اینستاگرام", hint: "نام کاربری اینستاگرام بدون @" },
    ];
    var inputs = {};
    fields.forEach(function (field) {
      var input = makeInput(field.type || "text", "settings-" + field.key, settings[field.key] || "");
      input.setAttribute("dir", "ltr");
      input.setAttribute("autocomplete", "off");
      input.setAttribute("spellcheck", "false");
      inputs[field.key] = input;
      card.appendChild(formField(field.label, input, field.hint));
    });

    card.appendChild(
      el(
        "p",
        "vk-admin__hint",
        "نشانی‌های فعلی: " +
          (settings.phoneTel || "—") +
          " · " +
          (settings.whatsappUrl || "—") +
          " · " +
          (settings.telegramUrl || "—") +
          " · " +
          (settings.instagramUrl || "—")
      )
    );
    if (settings.updatedAt) {
      card.appendChild(
        el(
          "p",
          "vk-admin__muted",
          "آخرین به‌روزرسانی: " + faDateTime(settings.updatedAt) + (settings.updatedBy ? " — " + settings.updatedBy : "")
        )
      );
    }

    if (can("content:write")) {
      var saveBtn = el("button", "vk-btn vk-btn--gold", "ذخیره‌ی تنظیمات");
      saveBtn.type = "button";
      saveBtn.addEventListener("click", async function () {
        var payload = {};
        fields.forEach(function (field) {
          payload[field.key] = inputs[field.key].value.trim();
        });
        saveBtn.disabled = true;
        showStatus("در حال ذخیره‌ی تنظیمات…");
        var saveResult = await api("/api/admin/settings", {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        saveBtn.disabled = false;
        if (!saveResult.ok) {
          showStatus(errorMessage(saveResult, "ذخیره‌ی تنظیمات انجام نشد."), true);
          return;
        }
        showStatus("تنظیمات سایت ذخیره شد و در صفحه‌های سایت اعمال می‌شود.");
        renderSettingsView();
      });
      card.appendChild(saveBtn);
    } else {
      card.appendChild(el("p", "vk-contact__note", "نقش شما فقط اجازه‌ی مشاهده‌ی تنظیمات را دارد."));
    }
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
    if (view === "contracts") {
      toolbar.hidden = true;
      renderContractsView();
      return;
    }
    if (view === "media") {
      toolbar.hidden = true;
      renderMediaView();
      return;
    }
    if (view === "settings") {
      toolbar.hidden = true;
      renderSettingsView();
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
    if (view === "serviceOrders") {
      toolbar.hidden = true;
      renderServiceOrdersView();
      return;
    }
    if (view === "site-users") {
      toolbar.hidden = true;
      renderSiteUsersView();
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
