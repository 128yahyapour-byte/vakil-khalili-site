/* سفارش و پیگیری خدمات حقوقی — منطق سمت مرورگر (بدون کتابخانه‌ی بیرونی)
 * سفارش در سرور ثبت می‌شود؛ دسترسی به هر سفارش با کد سفارش و شماره‌ی تماس
 * تأیید و توکن زمان‌دار آن در حافظه‌ی همین مرورگر نگه داشته می‌شود.
 * مدارک در فضای خصوصی سرور ذخیره و فقط با لینک زمان‌دار دانلود می‌شوند.
 */

(function () {
  "use strict";

  var doc = document;
  var TOKEN_PREFIX = "vk-service-token-";
  var MAX_FILE_BYTES = 10 * 1024 * 1024;

  var TEXT = {
    loading: "در حال بارگذاری…",
    noServices: "هنوز خدمت تأییدشده‌ای در فهرست خدمات نیست؛ لطفاً بعداً دوباره سر بزنید.",
    catalogError: "دریافت فهرست خدمات ممکن نشد؛ دوباره تلاش کنید.",
    pickService: "ابتدا خدمت مورد نظر را انتخاب کنید.",
    estimateFixed: "برآورد قیمت: ",
    estimateQuote: "برآورد قیمت: پس از بررسی درخواست توسط دفتر اعلام می‌شود.",
    estimatePendingOrder: "هنوز برآورد قیمت اعلام نشده است؛ پس از بررسی درخواست، برآورد در همین بخش نمایش داده می‌شود.",
    estimateNote: "یادداشت برآورد: ",
    estimateSource: "مبنای برآورد: قیمت اعلام‌شده‌ی خدمت",
    missingCodeOrPhone: "کد سفارش و شماره‌ی موبایل را کامل وارد کنید.",
    missingPhone: "شماره‌ی موبایل را وارد کنید.",
    noOrders: "سفارشی با این شماره پیدا نشد.",
    orderNotFound: "سفارش با این کد و شماره پیدا نشد.",
    orderOpen: "سفارش باز شد.",
    tokenExpired: "نشانی دسترسی منقضی شده است؛ دوباره با کد سفارش و شماره‌ی تماس وارد شوید.",
    fileTooBig: "حجم هر فایل حداکثر ۱۰ مگابایت است.",
    fileBadExt: "فرمت فایل مجاز نیست؛ فقط PDF، تصویر، Word، Excel یا متن.",
    filePicked: "فایل انتخاب نشد.",
    uploadDone: "مدرک بارگذاری شد.",
    messageSent: "پیام ارسال شد.",
    emptyMessage: "متن پیام را بنویسید.",
    actionDone: "انجام شد.",
    cancelled: "سفارش لغو شد.",
    cancelConfirm: "سفارش لغو شود؟ پس از لغو، امکان ادامه‌ی کار روی این سفارش نیست.",
    downloadNote: "لینک‌های دانلود حدود ۱۵ دقیقه اعتبار دارند؛ با بازکردن دوباره‌ی سفارش لینک تازه بگیرید.",
    statusLabels: {
      new: "ثبت‌شده — در انتظار بررسی دفتر",
      quoted: "برآورد قیمت اعلام‌شده",
      in_progress: "در حال انجام",
      awaiting_documents: "در انتظار مدارک تکمیلی",
      delivered: "نتیجه تحویل شد",
      completed: "تکمیل‌شده",
      cancelled: "لغوشده",
    },
    kindLabels: {
      customer: "مدرک مشتری",
      result: "نتیجه‌ی کار",
    },
    currency: {
      IRR: "ریال",
      IRT: "تومان",
    },
    allowedExt: [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".doc", ".docx", ".xls", ".xlsx", ".txt"],
  };

  var state = {
    services: [],
    currentCode: "",
  };

  /* ---------- ابزارها ---------- */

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

  function money(estimate) {
    if (!estimate || !estimate.amount) return "—";
    return faNum(estimate.amount) + " " + (TEXT.currency[estimate.currency] || "تومان");
  }

  function fileSize(bytes) {
    if (!bytes && bytes !== 0) return "—";
    if (bytes < 1024) return faNum(bytes) + " بایت";
    return faNum(Math.round(bytes / 1024)) + " کیلوبایت";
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

  function badgeClass(status) {
    if (status === "delivered" || status === "completed") return "vk-shop-badge vk-shop-badge--paid";
    if (status === "cancelled") return "vk-shop-badge vk-shop-badge--failed";
    return "vk-shop-badge";
  }

  function statusLabel(status, fallback) {
    return TEXT.statusLabels[status] || fallback || status || "—";
  }

  function api(path, options) {
    options = options || {};
    var headers = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    return window
      .fetch(path, {
        method: options.method || "GET",
        headers: headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      })
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return {};
          })
          .then(function (body) {
            return { ok: response.ok, status: response.status, body: body || {} };
          });
      })
      .catch(function () {
        return { ok: false, status: 0, body: { error: "network", message: "ارتباط با سرور برقرار نشد؛ اتصال خود را بررسی کنید." } };
      });
  }

  function errorMessage(result, fallback) {
    return (result && result.body && result.body.message) || fallback || "انجام نشد؛ دوباره تلاش کنید.";
  }

  function tokenFor(code) {
    try {
      return window.localStorage.getItem(TOKEN_PREFIX + code) || "";
    } catch (error) {
      return "";
    }
  }

  function saveToken(code, token) {
    try {
      window.localStorage.setItem(TOKEN_PREFIX + code, token);
    } catch (error) {
      /* بدون ذخیره هم تا پایان همین صفحه کار می‌کند */
    }
  }

  /* ---------- فهرست خدمات و فرم ثبت ---------- */

  function renderServiceInfo() {
    var select = doc.getElementById("service-order-service");
    var box = doc.getElementById("service-order-service-info");
    if (!select || !box) return;
    clear(box);
    var service = null;
    for (var i = 0; i < state.services.length; i += 1) {
      if (state.services[i].id === select.value) {
        service = state.services[i];
        break;
      }
    }
    if (!service) return;
    if (service.categoryLabel) box.appendChild(el("p", "vk-maraje__meta", service.categoryLabel));
    if (service.description) box.appendChild(el("p", "", service.description));
    if (service.limitations) box.appendChild(el("p", "vk-maraje__warn", service.limitations));
    box.appendChild(
      el(
        "p",
        "vk-shop-price",
        service.estimate ? TEXT.estimateFixed + money(service.estimate) : TEXT.estimateQuote
      )
    );
  }

  function fillServiceSelect() {
    var select = doc.getElementById("service-order-service");
    if (!select) return;
    clear(select);
    var placeholder = doc.createElement("option");
    placeholder.value = "";
    placeholder.textContent = state.services.length ? "یک خدمت انتخاب کنید…" : TEXT.noServices;
    select.appendChild(placeholder);
    state.services.forEach(function (service) {
      var option = doc.createElement("option");
      option.value = service.id;
      option.textContent = service.title + (service.categoryLabel ? " — " + service.categoryLabel : "");
      select.appendChild(option);
    });
  }

  function renderCatalog() {
    var list = doc.getElementById("services-list");
    if (!list) return;
    clear(list);
    list.appendChild(el("li", "vk-card", TEXT.loading));
    api("/api/services/catalog").then(function (result) {
      clear(list);
      var services = (result.body && result.body.services) || [];
      state.services = services;
      fillServiceSelect();
      renderServiceInfo();
      if (!result.ok) {
        list.appendChild(el("li", "vk-card", errorMessage(result, TEXT.catalogError)));
        return;
      }
      if (!services.length) {
        list.appendChild(el("li", "vk-card", TEXT.noServices));
        return;
      }
      services.forEach(function (service) {
        var card = el("li", "vk-card");
        card.appendChild(el("p", "vk-samaneha__group", service.categoryLabel || "خدمت حقوقی"));
        card.appendChild(el("h3", "", service.title));
        card.appendChild(el("p", "", service.description || ""));
        if (service.limitations) card.appendChild(el("p", "vk-contact__note", service.limitations));
        card.appendChild(
          el(
            "p",
            "vk-shop-price",
            service.estimate ? TEXT.estimateFixed + money(service.estimate) : TEXT.estimateQuote
          )
        );
        var button = el("button", "vk-btn vk-btn--ghost", "ثبت سفارش این خدمت");
        button.type = "button";
        button.addEventListener("click", function () {
          var select = doc.getElementById("service-order-service");
          if (select) {
            select.value = service.id;
            renderServiceInfo();
          }
          var section = doc.getElementById("services-order");
          if (section && section.scrollIntoView) {
            section.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
        card.appendChild(button);
        list.appendChild(card);
      });
    });
  }

  function initOrderForm() {
    var select = doc.getElementById("service-order-service");
    if (select) select.addEventListener("change", renderServiceInfo);

    var form = doc.getElementById("service-order-form");
    var status = doc.getElementById("service-order-status");
    if (!form) return;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var serviceId = select ? select.value : "";
      var name = doc.getElementById("service-order-name").value.trim();
      var phone = doc.getElementById("service-order-phone").value.trim();
      var email = doc.getElementById("service-order-email").value.trim();
      var subject = doc.getElementById("service-order-subject").value.trim();
      var description = doc.getElementById("service-order-description").value.trim();
      if (!serviceId) {
        status.textContent = TEXT.pickService;
        return;
      }
      if (!name || !phone || !subject || description.length < 10) {
        status.textContent = "نام، شماره‌ی تماس، موضوع و شرح درخواست (دست‌کم ۱۰ نویسه) را کامل کنید.";
        return;
      }
      var submit = doc.getElementById("service-order-submit");
      if (submit) submit.disabled = true;
      status.textContent = "در حال ثبت سفارش…";
      api("/api/services/orders", {
        method: "POST",
        body: {
          serviceId: serviceId,
          name: name,
          phone: phone,
          email: email,
          subject: subject,
          description: description,
        },
      }).then(function (result) {
        if (submit) submit.disabled = false;
        if (!result.ok) {
          status.textContent = errorMessage(result, "ثبت سفارش انجام نشد.");
          return;
        }
        status.textContent = "";
        saveToken(result.body.code, result.body.accessToken);
        showCreated(result.body.code, result.body.accessToken);
        renderOrder(result.body.order, "", false);
      });
    });

    var openBtn = doc.getElementById("service-order-open");
    if (openBtn) {
      openBtn.addEventListener("click", function () {
        var codeNode = doc.getElementById("service-order-code");
        var code = codeNode ? codeNode.textContent.trim() : "";
        var token = tokenFor(code);
        if (!code || !token) {
          var trackStatus = doc.getElementById("service-track-status");
          if (trackStatus) trackStatus.textContent = TEXT.missingCodeOrPhone;
          return;
        }
        loadOrder(code, token);
      });
    }
  }

  function showCreated(code, token) {
    var box = doc.getElementById("service-order-created");
    var codeNode = doc.getElementById("service-order-code");
    if (codeNode) codeNode.textContent = code;
    if (box) box.hidden = false;
    if (token) saveToken(code, token);
  }

  /* ---------- پیگیری و سفارش‌های من ---------- */

  function initTrackForm() {
    var form = doc.getElementById("service-track-form");
    if (!form) return;
    var status = doc.getElementById("service-track-status");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var codeNode = doc.getElementById("service-track-code");
      var phoneNode = doc.getElementById("service-track-phone");
      var code = codeNode ? codeNode.value.trim().toUpperCase() : "";
      var phone = phoneNode ? phoneNode.value.trim() : "";
      if (!code || !phone) {
        status.textContent = TEXT.missingCodeOrPhone;
        return;
      }
      status.textContent = "در حال بررسی…";
      api("/api/services/orders/" + encodeURIComponent(code) + "/access", {
        method: "POST",
        body: { phone: phone },
      }).then(function (result) {
        if (!result.ok) {
          status.textContent =
            result.status === 404 ? TEXT.orderNotFound : errorMessage(result, "دسترسی به سفارش ممکن نشد.");
          return;
        }
        status.textContent = TEXT.orderOpen;
        saveToken(result.body.code, result.body.accessToken);
        state.currentCode = result.body.code;
        renderOrder(result.body.order, "", false);
        scrollToOrder();
      });
    });
  }

  function initMyOrdersForm() {
    var form = doc.getElementById("services-my-form");
    if (!form) return;
    var status = doc.getElementById("services-my-status");
    var list = doc.getElementById("services-my-list");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var phoneNode = doc.getElementById("services-my-phone");
      var phone = phoneNode ? phoneNode.value.trim() : "";
      if (!phone) {
        status.textContent = TEXT.missingPhone;
        return;
      }
      clear(list);
      status.textContent = "در حال دریافت سفارش‌ها…";
      api("/api/services/my", { method: "POST", body: { phone: phone } }).then(function (result) {
        if (!result.ok) {
          status.textContent = errorMessage(result, "دریافت سفارش‌ها ممکن نشد.");
          return;
        }
        var orders = result.body.orders || [];
        if (!orders.length) {
          status.textContent = TEXT.noOrders;
          return;
        }
        status.textContent = faNum(orders.length) + " سفارش پیدا شد.";
        orders.forEach(function (row) {
          var card = el("div", "vk-shop-order");
          card.appendChild(el("strong", "", row.serviceTitle || "خدمت حقوقی"));
          var meta = el("p", "vk-maraje__meta");
          meta.appendChild(doc.createTextNode("کد: "));
          meta.appendChild(el("span", "", row.code));
          meta.appendChild(doc.createTextNode(" — " + faDate(row.createdAt) + " — "));
          meta.appendChild(el("span", badgeClass(row.status), statusLabel(row.status, row.statusLabel)));
          card.appendChild(meta);
          if (row.subject) card.appendChild(el("p", "vk-contact__note", row.subject));
          var priceLine = el(
            "p",
            "vk-samaneha__group",
            row.estimate ? TEXT.estimateFixed + money(row.estimate) : TEXT.estimateQuote
          );
          card.appendChild(priceLine);
          var open = el("button", "vk-btn vk-btn--ghost", "پیگیری این سفارش");
          open.type = "button";
          open.addEventListener("click", function () {
            api("/api/services/orders/" + encodeURIComponent(row.code) + "/access", {
              method: "POST",
              body: { phone: phone },
            }).then(function (access) {
              if (!access.ok) {
                status.textContent = errorMessage(access, TEXT.orderNotFound);
                return;
              }
              saveToken(access.body.code, access.body.accessToken);
              state.currentCode = access.body.code;
              renderOrder(access.body.order, "", false);
              scrollToOrder();
            });
          });
          card.appendChild(open);
          list.appendChild(card);
        });
      });
    });
  }

  function scrollToOrder() {
    var panel = doc.getElementById("service-order-panel");
    if (!panel) return;
    panel.hidden = false;
    try {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      /* اسکرول اختیاری است */
    }
  }

  function loadOrder(code, token) {
    if (!code || !token) return;
    api("/api/services/orders/" + encodeURIComponent(code) + "?token=" + encodeURIComponent(token)).then(function (result) {
      if (!result.ok) {
        var panel = doc.getElementById("service-order-panel");
        if (!panel) return;
        clear(panel);
        panel.hidden = false;
        panel.appendChild(
          el("div", "vk-panel", result.status === 401 ? TEXT.tokenExpired : errorMessage(result, TEXT.orderNotFound))
        );
        return;
      }
      state.currentCode = result.body.order.code;
      renderOrder(result.body.order, "", false);
    });
  }

  /* ---------- نمایش سفارش ---------- */

  function actionButton(label, className, handler) {
    var button = el("button", className, label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }

  function renderOrder(order, notice, isError) {
    var panel = doc.getElementById("service-order-panel");
    if (!panel || !order) return;
    clear(panel);
    panel.hidden = false;
    state.currentCode = order.code;
    var token = doc.getElementById("service-order-code");
    if (token && !token.textContent) token.textContent = order.code;
    try {
      var url = new URL(window.location.href);
      url.searchParams.set("code", order.code);
      window.history.replaceState(null, "", url.pathname + "?" + url.searchParams.toString());
    } catch (error) {
      /* تغییر نشانی اختیاری است */
    }

    var wrap = el("div", "vk-panel vk-shop-detail");
    var head = el("p", "vk-maraje__meta");
    head.appendChild(el("strong", "", "کد سفارش: "));
    head.appendChild(el("span", "", order.code));
    head.appendChild(doc.createTextNode(" — "));
    head.appendChild(el("span", badgeClass(order.status), statusLabel(order.status, order.statusLabel)));
    wrap.appendChild(head);

    if (notice) wrap.appendChild(el("p", isError ? "vk-maraje__warn" : "vk-contact__note", notice));
    if (order.status === "cancelled") {
      wrap.appendChild(el("p", "vk-maraje__warn", "این سفارش لغو شده است."));
    }

    function metaRow(label, value) {
      if (value == null || value === "") return;
      var row = el("p", "vk-maraje__meta");
      row.appendChild(el("strong", "", label + ": "));
      row.appendChild(el("span", "", String(value)));
      wrap.appendChild(row);
    }

    metaRow("خدمت", order.service && order.service.title);
    metaRow("موضوع", order.subject);
    metaRow("تاریخ ثبت", faDate(order.createdAt));
    metaRow("آخرین به‌روزرسانی", faDateTime(order.updatedAt));
    if (order.deliveredAt) metaRow("تاریخ تحویل نتیجه", faDate(order.deliveredAt));
    if (order.completedAt) metaRow("تاریخ تکمیل", faDate(order.completedAt));
    if (order.description) wrap.appendChild(el("p", "", order.description));

    var estimateBox = el("div", "vk-shop-order");
    estimateBox.appendChild(el("strong", "", "برآورد قیمت"));
    if (order.estimate) {
      estimateBox.appendChild(el("p", "vk-shop-price", money(order.estimate)));
      if (order.estimate.note) estimateBox.appendChild(el("p", "vk-contact__note", TEXT.estimateNote + order.estimate.note));
      if (order.estimate.source === "service_price") estimateBox.appendChild(el("p", "vk-contact__note", TEXT.estimateSource));
    } else {
      estimateBox.appendChild(el("p", "vk-contact__note", TEXT.estimatePendingOrder));
    }
    wrap.appendChild(estimateBox);

    if (order.expert) {
      var expertBox = el("div", "vk-shop-order");
      expertBox.appendChild(el("strong", "", "کارشناس بررسی‌کننده"));
      expertBox.appendChild(el("p", "vk-maraje__meta", order.expert.name || ""));
      if (order.expert.contact) expertBox.appendChild(el("p", "vk-contact__note", order.expert.contact));
      if (order.expert.note) expertBox.appendChild(el("p", "vk-contact__note", order.expert.note));
      wrap.appendChild(expertBox);
    }

    var actions = el("div", "vk-hero__actions");
    var available = order.availableActions || {};
    var panelStatus = el("p", "vk-shop-status", "");
    panelStatus.setAttribute("role", "status");
    panelStatus.setAttribute("aria-live", "polite");

    function doAction(action, body, successText) {
      panelStatus.textContent = "در حال انجام…";
      api("/api/services/orders/" + encodeURIComponent(order.code) + "/actions", {
        method: "POST",
        body: Object.assign({ token: tokenFor(order.code), action: action }, body || {}),
      }).then(function (result) {
        if (!result.ok) {
          panelStatus.textContent = errorMessage(result, "عملیات انجام نشد.");
          return;
        }
        renderOrder(result.body.order, successText || TEXT.actionDone, false);
      });
    }

    if (available.acceptQuote) {
      actions.appendChild(
        actionButton("تأیید برآورد قیمت و شروع کار", "vk-btn vk-btn--gold", function () {
          doAction("accept_quote", {}, "برآورد قیمت تأیید شد؛ سفارش در حال انجام قرار گرفت.");
        })
      );
    }
    if (available.confirmDelivery) {
      actions.appendChild(
        actionButton("تأیید دریافت نتیجه", "vk-btn vk-btn--gold", function () {
          doAction("confirm_delivery", {}, "دریافت نتیجه تأیید و سفارش تکمیل شد.");
        })
      );
    }
    if (available.cancel) {
      actions.appendChild(
        actionButton("لغو سفارش", "vk-btn vk-btn--ghost", function () {
          if (!window.confirm(TEXT.cancelConfirm)) return;
          doAction("cancel", {}, TEXT.cancelled);
        })
      );
    }
    if (actions.firstChild) wrap.appendChild(actions);
    wrap.appendChild(panelStatus);

    /* مدارک و نتیجه */
    wrap.appendChild(el("h3", "", "مدارک و فایل‌ها"));
    var docs = order.documents || [];
    if (!docs.length) {
      wrap.appendChild(el("p", "vk-contact__note", "هنوز فایلی بارگذاری نشده است."));
    } else {
      var docList = el("ul", "vk-shop-lines");
      docs.forEach(function (doc) {
        var li = el("li", "vk-shop-line");
        var title = el("span", "vk-shop-line__title", doc.name + " — " + (TEXT.kindLabels[doc.kind] || doc.kindLabel || ""));
        li.appendChild(title);
        li.appendChild(el("span", "vk-shop-line__note", fileSize(doc.size) + " — " + faDate(doc.uploadedAt)));
        if (doc.downloadUrl) {
          var link = el("a", "vk-btn vk-btn--ghost", "دانلود");
          link.href = doc.downloadUrl;
          li.appendChild(link);
        }
        docList.appendChild(li);
      });
      wrap.appendChild(docList);
      wrap.appendChild(el("p", "vk-shop-preview-none", TEXT.downloadNote));
    }

    if (available.uploadDocument) {
      var uploadBox = el("div", "vk-shop-order");
      uploadBox.appendChild(el("strong", "", "بارگذاری مدرک"));
      var fileInput = doc.createElement("input");
      fileInput.type = "file";
      fileInput.className = "vk-filter__input";
      fileInput.id = "service-document-file";
      fileInput.accept = TEXT.allowedExt.join(",");
      uploadBox.appendChild(fileInput);
      var uploadStatus = el("p", "vk-contact__note", "حداکثر ۱۰ مگابایت؛ فرمت‌های مجاز: PDF، تصویر، Word، Excel و متن.");
      uploadBox.appendChild(uploadStatus);
      var uploadBtn = actionButton("بارگذاری مدرک", "vk-btn vk-btn--gold", function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) {
          uploadStatus.textContent = TEXT.filePicked;
          return;
        }
        var lower = String(file.name || "").toLowerCase();
        var allowed = TEXT.allowedExt.some(function (ext) {
          return lower.slice(-ext.length) === ext;
        });
        if (!allowed) {
          uploadStatus.textContent = TEXT.fileBadExt;
          return;
        }
        if (file.size > MAX_FILE_BYTES) {
          uploadStatus.textContent = TEXT.fileTooBig;
          return;
        }
        uploadBtn.disabled = true;
        uploadStatus.textContent = "در حال بارگذاری…";
        var reader = new FileReader();
        reader.onload = function () {
          api("/api/services/orders/" + encodeURIComponent(order.code) + "/documents", {
            method: "POST",
            body: {
              token: tokenFor(order.code),
              name: file.name,
              type: file.type || "",
              dataBase64: String(reader.result || ""),
            },
          }).then(function (result) {
            uploadBtn.disabled = false;
            if (!result.ok) {
              uploadStatus.textContent = errorMessage(result, "بارگذاری مدرک انجام نشد.");
              return;
            }
            renderOrder(result.body.order, TEXT.uploadDone, false);
          });
        };
        reader.onerror = function () {
          uploadBtn.disabled = false;
          uploadStatus.textContent = "خواندن فایل ممکن نشد.";
        };
        reader.readAsDataURL(file);
      });
      uploadBox.appendChild(uploadBtn);
      wrap.appendChild(uploadBox);
    }

    /* پیام‌ها */
    wrap.appendChild(el("h3", "", "پیام‌ها"));
    var messages = order.messages || [];
    if (!messages.length) {
      wrap.appendChild(el("p", "vk-contact__note", "هنوز پیامی ثبت نشده است."));
    } else {
      messages.forEach(function (message) {
        var item = el("div", "vk-shop-order");
        item.appendChild(el("strong", "", message.authorLabel || (message.author === "office" ? "دفتر" : "شما")));
        item.appendChild(el("p", "vk-contact__note", faDateTime(message.at)));
        item.appendChild(el("p", "", message.text));
        wrap.appendChild(item);
      });
    }

    if (available.message) {
      var messageBox = el("div", "vk-shop-order");
      var textarea = doc.createElement("textarea");
      textarea.className = "vk-filter__input";
      textarea.rows = 3;
      textarea.id = "service-message-text";
      textarea.placeholder = "پیام خود را برای دفتر بنویسید…";
      messageBox.appendChild(textarea);
      var messageStatus = el("p", "vk-contact__note", "");
      var sendBtn = actionButton("ارسال پیام", "vk-btn vk-btn--ghost", function () {
        var text = textarea.value.trim();
        if (!text) {
          messageStatus.textContent = TEXT.emptyMessage;
          return;
        }
        sendBtn.disabled = true;
        messageStatus.textContent = "در حال ارسال…";
        api("/api/services/orders/" + encodeURIComponent(order.code) + "/messages", {
          method: "POST",
          body: { token: tokenFor(order.code), text: text },
        }).then(function (result) {
          sendBtn.disabled = false;
          if (!result.ok) {
            messageStatus.textContent = errorMessage(result, "ارسال پیام انجام نشد.");
            return;
          }
          renderOrder(result.body.order, TEXT.messageSent, false);
        });
      });
      messageBox.appendChild(sendBtn);
      messageBox.appendChild(messageStatus);
      wrap.appendChild(messageBox);
    }

    /* روند سفارش */
    var history = order.history || [];
    if (history.length) {
      wrap.appendChild(el("h3", "", "روند سفارش"));
      var historyList = el("ul", "vk-shop-lines");
      history.forEach(function (entry) {
        var li = el("li", "vk-shop-line");
        li.appendChild(el("span", "vk-shop-line__note", faDateTime(entry.at) + " — " + (entry.actionLabel || entry.action || "")));
        if (entry.toLabel) li.appendChild(el("span", "vk-shop-line__note", "وضعیت: " + entry.toLabel));
        if (entry.note) li.appendChild(el("span", "vk-shop-line__note", entry.note));
        historyList.appendChild(li);
      });
      wrap.appendChild(historyList);
    }

    wrap.appendChild(
      el(
        "p",
        "vk-shop-preview-none",
        "دسترسی این مرورگر حدود " + faNum(order.accessExpiresInMinutes || 0) + " دقیقه اعتبار دارد؛ برای پیگیری در دستگاه دیگر یا پس از انقضا، کد سفارش و شماره‌ی تماس را وارد کنید."
      )
    );

    panel.appendChild(wrap);
  }

  /* ---------- راه‌اندازی ---------- */

  renderCatalog();
  initOrderForm();
  initTrackForm();
  initMyOrdersForm();

  var params = new URLSearchParams(window.location.search);
  var initialCode = String(params.get("code") || "").trim().toUpperCase();
  if (initialCode) {
    var initialToken = tokenFor(initialCode);
    if (initialToken) {
      loadOrder(initialCode, initialToken);
    } else {
      var codeInput = doc.getElementById("service-track-code");
      if (codeInput) codeInput.value = initialCode;
      var trackStatus = doc.getElementById("service-track-status");
      if (trackStatus) trackStatus.textContent = "برای مشاهده‌ی این سفارش، شماره‌ی موبایل ثبت‌شده را وارد کنید.";
    }
  }
})();
