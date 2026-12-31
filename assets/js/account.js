/* حساب کاربری مشتریان سایت دفتر وکالت خلیلی — بدون کتابخانه‌ی بیرونی
 * ورود/ثبت‌نام/بازیابی رمز با ایمیل و نمایش سفارش‌ها، فایل‌ها و فاکتورها.
 * همه‌ی درخواست‌ها به همان مبدأ (سرور اختصاصی) و با کوکی HttpOnly ارسال می‌شوند.
 */

(function () {
  "use strict";

  var doc = document;
  var state = {
    user: null,
    csrf: "",
    resetToken: "",
    orders: [],
  };

  var STATUS_LABELS = {
    paid: "پرداخت‌شده",
    pending: "در انتظار پرداخت",
    failed: "ناموفق",
    cancelled: "لغو‌شده",
    refunded: "بازگشت‌شده",
  };

  function $(id) {
    return doc.getElementById(id);
  }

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
      return Number(value || 0).toLocaleString("fa-IR");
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
      return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
    } catch (error) {
      return String(iso).slice(0, 16);
    }
  }

  function setStatus(id, text, isError) {
    var node = $(id);
    if (!node) return;
    node.textContent = text || "";
    node.style.color = isError ? "var(--vk-seal)" : "";
  }

  async function api(path, options) {
    options = options || {};
    var headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    var method = (options.method || "GET").toUpperCase();
    if (options.body) headers["Content-Type"] = "application/json";
    if (state.csrf && method !== "GET" && method !== "HEAD") headers["X-CSRF-Token"] = state.csrf;
    var response;
    try {
      response = await fetch(path, Object.assign({ credentials: "same-origin" }, options, { headers: headers }));
    } catch (error) {
      return { ok: false, status: 0, body: { message: "ارتباط با سرور برقرار نشد؛ اتصال خود را بررسی کنید." } };
    }
    var body = {};
    try {
      body = await response.json();
    } catch (error) {
      body = {};
    }
    return { ok: response.ok, status: response.status, body: body };
  }

  function messageOf(result, fallback) {
    return (result && result.body && result.body.message) || fallback || "عملیات انجام نشد.";
  }

  function hideAllPanels() {
    ["account-login-panel", "account-register-panel", "account-forgot-panel", "account-reset-panel"].forEach(function (id) {
      $(id).hidden = true;
    });
  }

  function setTabsVisible(visible) {
    var tabs = doc.querySelector(".vk-account__tabs");
    if (tabs) tabs.hidden = !visible;
  }

  function showGuest(panelId, message, isError) {
    $("account-guest").hidden = false;
    $("account-app").hidden = true;
    hideAllPanels();
    $(panelId).hidden = false;
    var isLoginOrRegister = panelId === "account-login-panel" || panelId === "account-register-panel";
    setTabsVisible(isLoginOrRegister);
    if (isLoginOrRegister) {
      var activeTab = panelId === "account-login-panel" ? "login" : "register";
      $("account-tab-login").classList.toggle("vk-account__tab--active", activeTab === "login");
      $("account-tab-register").classList.toggle("vk-account__tab--active", activeTab === "register");
      $("account-tab-login").setAttribute("aria-selected", activeTab === "login" ? "true" : "false");
      $("account-tab-register").setAttribute("aria-selected", activeTab === "register" ? "true" : "false");
    }
    setStatus("account-guest-status", message || "", isError);
  }

  function showApp() {
    $("account-guest").hidden = true;
    $("account-app").hidden = false;
    $("account-name").textContent = state.user ? state.user.name : "";
    $("account-email").textContent = state.user ? state.user.email : "";
    $("account-phone").textContent = state.user ? state.user.phone : "";
    setStatus("account-app-status", "");
    loadOrders();
  }

  function resetToGuest(message) {
    state.user = null;
    state.csrf = "";
    state.orders = [];
    clear($("account-orders"));
    showGuest("account-login-panel", message || "", false);
  }

  function fileLink(item) {
    var link = el("a", "vk-btn vk-btn--gold vk-account__download", "دانلود فایل");
    link.href = item.url;
    link.setAttribute("download", "");
    return link;
  }

  function renderOrders() {
    var container = $("account-orders");
    clear(container);
    if (!state.orders.length) {
      var empty = el("div", "vk-panel vk-maraje__warn");
      empty.appendChild(el("p", "", "هنوز خریدی در حساب شما ثبت نشده است."));
      var shopLink = el("a", "vk-btn vk-btn--gold", "رفتن به فروشگاه");
      shopLink.href = "shop.html";
      empty.appendChild(shopLink);
      container.appendChild(empty);
      return;
    }
    state.orders.forEach(function (order) {
      var card = el("article", "vk-panel vk-account__order");
      var head = el("div", "vk-account__order-head");
      var title = el("div");
      title.appendChild(el("strong", "", "سفارش " + order.code));
      title.appendChild(el("div", "vk-admin__muted", faDate(order.createdAt)));
      head.appendChild(title);
      var badge = el("span", "vk-shop-badge vk-shop-badge--" + order.status, STATUS_LABELS[order.status] || order.status);
      head.appendChild(badge);
      card.appendChild(head);

      var meta = el("p", "vk-account__meta");
      meta.appendChild(el("span", "", "مبلغ کل: "));
      meta.appendChild(el("strong", "", moneyIRR(order.totalIRR)));
      if (order.paidAt) meta.appendChild(doc.createTextNode(" — پرداخت: " + faDate(order.paidAt)));
      if (order.refId) meta.appendChild(doc.createTextNode(" — کد پیگیری: " + order.refId));
      card.appendChild(meta);

      var list = el("ul", "vk-account__items");
      (order.items || []).forEach(function (item) {
        var li = el("li", "vk-account__item");
        var info = el("div");
        info.appendChild(el("strong", "", item.title || item.id));
        info.appendChild(el("div", "vk-admin__muted", item.price ? faNum(item.price.amount) + " " + (item.price.currency === "IRR" ? "ریال" : "تومان") : ""));
        li.appendChild(info);
        var downloads = (order.downloads || []).filter(function (download) {
          return download.id === item.id;
        });
        downloads.forEach(function (download) {
          li.appendChild(fileLink(download));
        });
        list.appendChild(li);
      });
      card.appendChild(list);

      var actions = el("div", "vk-hero__actions vk-account__actions");
      if (order.invoiceUrl) {
        var invoice = el("a", "vk-btn vk-btn--ghost", "مشاهده‌ی فاکتور");
        invoice.href = order.invoiceUrl;
        actions.appendChild(invoice);
      }
      var refresh = el("button", "vk-btn vk-btn--ghost", "دریافت لینک تازه‌ی دانلود");
      refresh.type = "button";
      refresh.addEventListener("click", function () {
        loadOrders("لینک‌های دانلود تازه شد.");
      });
      actions.appendChild(refresh);
      card.appendChild(actions);

      if (order.status !== "paid") {
        card.appendChild(el("p", "vk-admin__muted", "پس از تکمیل پرداخت، لینک دانلود فایل‌ها در همین بخش نمایش داده می‌شود."));
      }
      container.appendChild(card);
    });
  }

  async function loadOrders(successMessage) {
    setStatus("account-app-status", "در حال دریافت خریدها…");
    var result = await api("/api/account/orders");
    if (result.status === 401) {
      resetToGuest("نشست شما منقضی شده است؛ دوباره وارد شوید.");
      return;
    }
    if (!result.ok) {
      setStatus("account-app-status", messageOf(result, "دریافت خریدها ممکن نشد."), true);
      return;
    }
    state.orders = (result.body && result.body.orders) || [];
    renderOrders();
    setStatus("account-app-status", successMessage || (state.orders.length ? faNum(state.orders.length) + " سفارش در حساب شما ثبت شده است." : ""), false);
  }

  function bindTabs() {
    $("account-tab-login").addEventListener("click", function () {
      showGuest("account-login-panel");
    });
    $("account-tab-register").addEventListener("click", function () {
      showGuest("account-register-panel");
    });
  }

  function bindLogin() {
    $("account-login-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var email = $("account-login-email").value.trim();
      var password = $("account-login-password").value;
      if (!email || !password) {
        setStatus("account-guest-status", "رایانامه و رمز عبور را وارد کنید.", true);
        return;
      }
      var button = $("account-login-submit");
      button.disabled = true;
      setStatus("account-guest-status", "در حال ورود…");
      var result = await api("/api/account/login", {
        method: "POST",
        body: JSON.stringify({ email: email, password: password }),
      });
      button.disabled = false;
      if (!result.ok) {
        setStatus("account-guest-status", messageOf(result, "ورود ناموفق بود."), true);
        return;
      }
      state.user = result.body.user;
      state.csrf = result.body.csrfToken || "";
      $("account-login-password").value = "";
      showApp();
    });
  }

  function bindRegister() {
    $("account-register-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var name = $("account-register-name").value.trim();
      var phone = $("account-register-phone").value.trim();
      var email = $("account-register-email").value.trim();
      var password = $("account-register-password").value;
      var password2 = $("account-register-password2").value;
      if (!name || !phone || !email) {
        setStatus("account-guest-status", "نام، شماره تماس و رایانامه را کامل وارد کنید.", true);
        return;
      }
      if (password.length < 10) {
        setStatus("account-guest-status", "رمز عبور باید دست‌کم ۱۰ نویسه باشد.", true);
        return;
      }
      if (password !== password2) {
        setStatus("account-guest-status", "رمز عبور و تکرار آن یکی نیستند.", true);
        return;
      }
      var button = $("account-register-submit");
      button.disabled = true;
      setStatus("account-guest-status", "در حال ساخت حساب…");
      var result = await api("/api/account/register", {
        method: "POST",
        body: JSON.stringify({ name: name, phone: phone, email: email, password: password }),
      });
      button.disabled = false;
      if (!result.ok) {
        setStatus("account-guest-status", messageOf(result, "ثبت‌نام انجام نشد."), true);
        return;
      }
      state.user = result.body.user;
      state.csrf = result.body.csrfToken || "";
      $("account-register-password").value = "";
      $("account-register-password2").value = "";
      showApp();
    });
  }

  function bindForgot() {
    $("account-forgot-open").addEventListener("click", function () {
      var email = $("account-login-email").value.trim();
      if (email) $("account-forgot-email").value = email;
      showGuest("account-forgot-panel");
    });
    $("account-forgot-back").addEventListener("click", function () {
      showGuest("account-login-panel");
    });
    $("account-forgot-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var email = $("account-forgot-email").value.trim();
      if (!email) {
        setStatus("account-guest-status", "نشانی رایانامه را وارد کنید.", true);
        return;
      }
      var button = $("account-forgot-submit");
      button.disabled = true;
      setStatus("account-guest-status", "در حال ارسال…");
      var result = await api("/api/account/forgot", {
        method: "POST",
        body: JSON.stringify({ email: email }),
      });
      button.disabled = false;
      if (!result.ok) {
        setStatus("account-guest-status", messageOf(result, "ارسال پیوند بازیابی ممکن نشد."), true);
        return;
      }
      setStatus("account-guest-status", result.body.message || "اگر این رایانامه ثبت شده باشد، پیوند بازیابی ارسال می‌شود.", false);
    });
  }

  function bindReset() {
    $("account-reset-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var password = $("account-reset-password").value;
      var password2 = $("account-reset-password2").value;
      if (password.length < 10) {
        setStatus("account-guest-status", "رمز عبور تازه باید دست‌کم ۱۰ نویسه باشد.", true);
        return;
      }
      if (password !== password2) {
        setStatus("account-guest-status", "رمز عبور تازه و تکرار آن یکی نیستند.", true);
        return;
      }
      var button = $("account-reset-submit");
      button.disabled = true;
      setStatus("account-guest-status", "در حال تغییر رمز…");
      var result = await api("/api/account/reset", {
        method: "POST",
        body: JSON.stringify({ token: state.resetToken, newPassword: password }),
      });
      button.disabled = false;
      if (!result.ok) {
        setStatus("account-guest-status", messageOf(result, "پیوند بازیابی نامعتبر یا منقضی شده است."), true);
        return;
      }
      state.resetToken = "";
      $("account-reset-password").value = "";
      $("account-reset-password2").value = "";
      try {
        history.replaceState({}, "", "account.html");
      } catch (error) {
        /* بدون تغییر نشانی هم کار می‌کند */
      }
      showGuest("account-login-panel", result.body.message || "رمز عبور تغییر کرد؛ اکنون وارد شوید.", false);
    });
  }

  function bindApp() {
    $("account-refresh").addEventListener("click", function () {
      loadOrders("خریدها به‌روزرسانی شد.");
    });
    $("account-logout").addEventListener("click", async function () {
      var result = await api("/api/account/logout", { method: "POST" });
      resetToGuest(result.ok ? "از حساب خارج شدید." : messageOf(result, ""));
    });
  }

  async function init() {
    bindTabs();
    bindLogin();
    bindRegister();
    bindForgot();
    bindReset();
    bindApp();

    var params = new URLSearchParams(window.location.search);
    state.resetToken = params.get("reset") || "";
    if (state.resetToken) {
      showGuest("account-reset-panel");
      return;
    }

    var session = await api("/api/account/session");
    if (session.ok && session.body.authenticated) {
      state.user = session.body.user;
      state.csrf = session.body.csrfToken || "";
      showApp();
      return;
    }
    showGuest("account-login-panel");
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
