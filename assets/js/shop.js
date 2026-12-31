/* فروشگاه قراردادها و اوراق قضایی — منطق سمت مرورگر (بدون کتابخانه‌ی بیرونی)
 * سبد خرید فقط در حافظه‌ی محلی مرورگر؛ مبلغ و موجودی همیشه از سرور بازخوانی و در سرور تأیید می‌شود.
 * صفحه‌ی فعال با data-shop-page روی <body> مشخص می‌شود: home | product | cart | invoice | history
 */

(function () {
  "use strict";

  var doc = document;
  var CART_KEY = "vk-shop-cart";

  var TEXT = {
    shopLabel: "فروشگاه قراردادها و اوراق قضایی",
    shopTitle: "قالب‌های آماده‌ی قرارداد و اوراق قضایی",
    shopLead:
      "قالب‌های قرارداد و برگه‌های قضایی تهیه‌شده بر پایه‌ی قوانین ایران؛ هر محصول پیش از انتشار از کاتالوگ تأییدشده انتخاب، متن آن بازبینی حقوقی و قیمت آن به‌صورت واقعی تأیید می‌شود.",
    navShop: "فروشگاه",
    navCart: "سبد خرید",
    navHistory: "سوابق خرید",
    navServices: "سفارش خدمات",
    categoriesTitle: "دسته‌بندی‌های فروشگاه",
    productsTitle: "محصولات منتشرشده",
    emptyPublishedTitle: "هنوز محصولی منتشر نشده است",
    emptyPublishedText:
      "محصولات فروشگاه فقط از آیتم‌های تأییدشده‌ی کاتالوگ ساخته می‌شوند و تا تأیید قیمت واقعی و فراهم‌شدن فایل نهایی، در ویترین قرار نمی‌گیرند. این محدودیت برای حفظ دقت حقوقی است.",
    pendingNoticePrefix: "در کاتالوگ تأییدشده، ",
    pendingNoticeSuffix:
      " قرارداد و سند قضایی منتظر تأیید قیمت و بازبینی نهایی است؛ به‌محض تأیید در همین صفحه نمایش داده می‌شود.",
    verifiedShort: "قلم تأییدشده در کاتالوگ",
    toman: "تومان",
    rial: "ریال",
    buy: "مشاهده و خرید",
    productBack: "بازگشت به فروشگاه",
    productPurpose: "کاربرد این محصول",
    productAudience: "مناسب برای",
    productSource: "منبع",
    productNote: "یادآوری مهم",
    productPrice: "قیمت",
    productAdd: "افزودن به سبد خرید",
    productInCart: "در سبد خرید است — مشاهده‌ی سبد",
    productPreview: "پیش‌نمایش",
    productPreviewNone:
      "پیش‌نمایش پس از تولید و بازبینی متن نهایی همین‌جا نمایش داده می‌شود.",
    productPreviewTruncated: "… (ادامه در فایل کامل پس از خرید)",
    productUnavailable:
      "این آیتم در کاتالوگ تأییدشده است اما قیمت واقعی آن هنوز تأیید و فایل نهایی آن فراهم نشده؛ تا آن زمان قابل خرید نیست.",
    productNotFound: "این شناسه در کاتالوگ تأییدشده‌ی فروشگاه نیست.",
    productNoId: "شناسه‌ی محصول در نشانی صفحه مشخص نیست؛ از فهرست فروشگاه انتخاب کنید.",
    audienceLabels: {
      individual: "اشخاص حقیقی",
      business: "کسب‌وکارها",
      organization: "سازمان‌ها",
      lawyer: "وکلا و کارشناسان",
      student: "دانشجویان و فراگیران",
    },
    cartTitle: "سبد خرید",
    cartEmpty: "سبد خرید خالی است؛ از فروشگاه محصول اضافه کنید.",
    cartGoShop: "رفتن به فروشگاه",
    cartItem: "محصول",
    cartTotal: "جمع کل",
    cartRemove: "حذف",
    cartBuyerTitle: "اطلاعات خریدار",
    buyerName: "نام و نام خانوادگی",
    buyerPhone: "شماره‌ی تماس (موبایل)",
    buyerEmail: "رایانامه (اختیاری)",
    buyerNote:
      "فاکتور و لینک‌های دانلود با همین شماره در سوابق خرید قابل بازیابی است؛ پرداخت در درگاه بانکی انجام و در سرور تأیید می‌شود.",
    checkout: "پرداخت آنلاین",
    checkoutBusy: "در حال اتصال به درگاه…",
    errGateway:
      "درگاه پرداخت هنوز تنظیم نشده است؛ پس از ثبت کلید درگاه، خرید آنلاین فعال می‌شود.",
    errGeneric: "انجام نشد؛ دوباره تلاش کنید یا با دفتر تماس بگیرید.",
    invoiceTitle: "فاکتور سفارش",
    invoiceOrderCode: "کد سفارش",
    invoiceDate: "تاریخ ثبت",
    invoicePaidAt: "تاریخ پرداخت",
    invoiceStatus: "وضعیت",
    invoiceRef: "شماره‌ی پیگیری پرداخت",
    invoiceTotal: "جمع کل",
    invoiceDownloads: "دانلود فایل‌ها",
    invoiceDownloadNote:
      "هر لینک دانلود حدود ۱۵ دقیقه اعتبار دارد؛ با بارگذاری دوباره‌ی همین فاکتور لینک تازه می‌گیرید.",
    invoicePrint: "چاپ فاکتور",
    statusLabels: {
      pending: "در انتظار پرداخت",
      paid: "پرداخت‌شده",
      failed: "پرداخت ناموفق",
      verifying: "در حال تأیید پرداخت",
    },
    statusNote: {
      pending: "پرداخت کامل نشده است؛ اگر مبلغ کسر شده، تا چند دقیقه منتظر بمانید و سپس همین فاکتور را دوباره باز کنید.",
      failed: "پرداخت ناموفق بود یا لغو شده است؛ می‌توانید از سبد خرید دوباره اقدام کنید.",
      verifying: "پرداخت ثبت شده و در حال تأیید سمت سرور است؛ کمی بعد همین فاکتور را دوباره باز کنید.",
    },
    invoiceNotFound: "سفارشی با این کد پیدا نشد؛ کد را از صفحه‌ی بازگشت درگاه یا سوابق خرید بردارید. اگر سفارش به حساب کاربری شما ثبت شده، ابتدا وارد حساب شوید.",
    cartAccountNotice: "شما با حساب کاربری زیر وارد شده‌اید و خرید در حساب شما ثبت می‌شود:",
    navAccount: "حساب من",
    historyTitle: "سوابق خرید",
    historyLead:
      "با شماره‌ی موبایلی که هنگام خرید ثبت کرده‌اید، فهرست سفارش‌ها و فاکتورها را ببینید. داده‌ها فقط در سرور دفتر نگه داشته می‌شود.",
    historyPhone: "شماره‌ی موبایل",
    historySearch: "نمایش سوابق",
    historyEmpty: "سفارشی با این شماره پیدا نشد.",
    historyDate: "تاریخ",
    historyItems: "اقلام",
    historyView: "فاکتور و دانلود",
    errNotFound: "پیدا نشد.",
  };

  var CATEGORY_LABELS = {
    "ready-contracts": "قراردادهای آماده",
    "legal-documents": "اوراق قضایی و حقوقی",
  };
  var GROUP_LABELS = {
    property: "ملکی",
    commercial: "تجاری",
    employment: "استخدام و منابع انسانی",
    technology: "فناوری و اینترنت",
    family: "خانواده و اشخاص",
    specialized: "تخصصی",
    civil: "دادخواست‌ها و درخواست‌ها",
    criminal: "کیفری",
    administrative: "دیوان عدالت اداری",
    registration: "ثبتی",
    enforcement: "اجرای احکام",
  };

  /* ---------- ابزارها ---------- */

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

  function money(price) {
    if (!price || !price.amount) return "—";
    var unit = price.currency === "IRR" ? TEXT.rial : TEXT.toman;
    return faNum(price.amount) + " " + unit;
  }

  function moneyIRR(amount) {
    return faNum(amount) + " " + TEXT.rial;
  }

  function faDate(iso) {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("fa-IR", { dateStyle: "long" }).format(new Date(iso));
    } catch (error) {
      return String(iso).slice(0, 10);
    }
  }

  function api(path, options) {
    return window.fetch(path, options).then(function (response) {
      return response
        .json()
        .catch(function () {
          return {};
        })
        .then(function (body) {
          return { ok: response.ok, status: response.status, body: body };
        });
    });
  }

  /* ---------- سبد خرید (localStorage) ---------- */

  function getCart() {
    try {
      var raw = JSON.parse(window.localStorage.getItem(CART_KEY) || "{}");
      var out = {};
      Object.keys(raw).forEach(function (id) {
        if (typeof id === "string" && /^[a-z0-9-]+$/.test(id)) out[id] = 1;
      });
      return out;
    } catch (error) {
      return {};
    }
  }

  function setCart(cart) {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (error) {
      /* بدون ذخیره هم ادامه می‌دهد */
    }
  }

  function addToCart(id) {
    var cart = getCart();
    cart[id] = 1;
    setCart(cart);
  }

  function removeFromCart(id) {
    var cart = getCart();
    delete cart[id];
    setCart(cart);
  }

  function cartCount() {
    return Object.keys(getCart()).length;
  }

  function shopNav(container) {
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);
    var count = cartCount();
    var rows = [
      { href: "shop.html", label: TEXT.navShop },
      { href: "shop-cart.html", label: count ? TEXT.navCart + " (" + faNum(count) + ")" : TEXT.navCart },
      { href: "shop-history.html", label: TEXT.navHistory },
      { href: "account.html", label: TEXT.navAccount },
      { href: "shop-services.html", label: TEXT.navServices },
    ];
    rows.forEach(function (row) {
      var link = el("a", "vk-chip", row.label);
      link.href = row.href;
      container.appendChild(link);
    });
  }

  function paintNav() {
    doc.querySelectorAll("[data-shop-nav]").forEach(function (box) {
      shopNav(box);
    });
  }

  /* ---------- صفحه‌ی فروشگاه ---------- */

  function renderHome(root) {
    api("/api/shop/products").then(function (result) {
      var body = result.body || {};
      var products = body.published || [];

      var cats = doc.getElementById("shop-cats");
      if (cats) {
        while (cats.firstChild) cats.removeChild(cats.firstChild);
        (body.categories || []).forEach(function (cat) {
          var card = el("li", "vk-card vk-shop-cat");
          card.appendChild(el("h3", "", cat.label));
          card.appendChild(
            el("p", "vk-shop-cat__count", faNum(cat.verifiedCount) + " " + TEXT.verifiedShort)
          );
          var groupList = el("ul", "vk-shop-cat__groups");
          (cat.groups || []).forEach(function (group) {
            var li = el("li", "", GROUP_LABELS[group.id] || group.id + " — " + faNum(group.count));
            groupList.appendChild(li);
          });
          card.appendChild(groupList);
          cats.appendChild(card);
        });
      }

      var grid = doc.getElementById("shop-products");
      if (grid) {
        while (grid.firstChild) grid.removeChild(grid.firstChild);
        products.forEach(function (product) {
          var card = el("li", "vk-card");
          var top = el("p", "vk-samaneha__group");
          top.textContent =
            (CATEGORY_LABELS[product.category] || product.category) +
            " — " +
            (GROUP_LABELS[product.group] || product.group);
          card.appendChild(top);
          var h3 = el("h3", "");
          var link = el("a", "", product.title);
          link.href = "shop-product.html?id=" + encodeURIComponent(product.id);
          h3.appendChild(link);
          card.appendChild(h3);
          card.appendChild(el("p", "", product.description || ""));
          card.appendChild(el("p", "vk-shop-price", money(product.price)));
          grid.appendChild(card);
        });
      }

      var empty = doc.getElementById("shop-empty");
      if (empty) {
        var hasPublished = products.length > 0;
        empty.hidden = hasPublished;
        var notice = doc.getElementById("shop-pending");
        if (notice && body.pendingCount) {
          while (notice.firstChild) notice.removeChild(notice.firstChild);
          notice.appendChild(
            doc.createTextNode(
              TEXT.pendingNoticePrefix + faNum(body.pendingCount) + TEXT.pendingNoticeSuffix
            )
          );
          notice.hidden = false;
        }
      }
    });
  }

  /* ---------- صفحه‌ی محصول ---------- */

  /* اسکیمای Product + BreadcrumbList پویا برای صفحه‌ی محصول (فقط وقتی محصول منتشرشده بارگذاری شود) */
  function injectProductSchema(product) {
    var existing = doc.getElementById("vk-product-schema");
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (!product || !product.id) return;
    var price = product.price || {};
    var amount = Number(price.amount) || 0;
    var priceIRR = price.currency === "IRT" ? amount * 10 : amount;
    var canonical = "https://vakilkhalili.ir/shop-product.html?id=" + encodeURIComponent(product.id);
    var productSchema = {
      "@type": "Product",
      "@id": canonical + "#product",
      name: product.title || "",
      description: product.description || "",
      sku: product.id,
      category: CATEGORY_LABELS[product.category] || product.category || "",
      brand: { "@type": "Organization", name: "دفتر وکالت خلیلی" },
      url: canonical,
      image: "https://vakilkhalili.ir/assets/img/portrait.jpg",
    };
    if (priceIRR > 0) {
      productSchema.offers = {
        "@type": "Offer",
        url: canonical,
        price: priceIRR,
        priceCurrency: "IRR",
        availability: "https://schema.org/InStock",
        seller: { "@type": "Organization", name: "دفتر وکالت خلیلی" },
      };
    }
    var breadcrumb = {
      "@type": "BreadcrumbList",
      "@id": canonical + "#breadcrumb",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "دفتر وکالت خلیلی", item: "https://vakilkhalili.ir/" },
        { "@type": "ListItem", position: 2, name: "فروشگاه اسناد حقوقی", item: "https://vakilkhalili.ir/shop.html" },
        { "@type": "ListItem", position: 3, name: product.title || "محصول", item: canonical },
      ],
    };
    var script = doc.createElement("script");
    script.type = "application/ld+json";
    script.id = "vk-product-schema";
    script.textContent = JSON.stringify({ "@context": "https://schema.org", "@graph": [productSchema, breadcrumb] });
    doc.head.appendChild(script);
  }

  function renderProduct(root) {
    var params = new URLSearchParams(window.location.search);
    var id = String(params.get("id") || "");
    var box = doc.getElementById("shop-product-body");
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);

    if (!id) {
      box.appendChild(el("p", "vk-maraje__warn", TEXT.productNoId));
      return;
    }
    api("/api/shop/product/" + encodeURIComponent(id)).then(function (result) {
      var box = doc.getElementById("shop-product-body");
      if (!box) return;
      while (box.firstChild) box.removeChild(box.firstChild);

      if (!result.ok) {
        var message =
          result.body && result.body.error === "not_published"
            ? TEXT.productUnavailable
            : TEXT.productNotFound;
        var note = el("p", "vk-maraje__warn", message);
        box.appendChild(note);
        return;
      }

      var product = result.body.product || {};
      injectProductSchema(product);
      var card = el("article", "vk-panel vk-shop-detail");

      var top = el("p", "vk-samaneha__group");
      top.textContent =
        (CATEGORY_LABELS[product.category] || product.category) +
        " — " +
        (GROUP_LABELS[product.group] || product.group);
      card.appendChild(top);
      card.appendChild(el("h2", "", product.title));
      card.appendChild(el("p", "", product.description || ""));

      function metaRow(label, text, dir) {
        if (!text) return;
        var row = el("p", "vk-maraje__meta");
        row.appendChild(el("strong", "", label + ": "));
        var span = el("span", "", text);
        if (dir) span.setAttribute("dir", dir);
        row.appendChild(span);
        card.appendChild(row);
      }

      var audiences = (product.audience || [])
        .map(function (a) {
          return TEXT.audienceLabels[a] || a;
        })
        .join("، ");
      metaRow(TEXT.productAudience, audiences);
      if (product.source && product.source.name) {
        metaRow(TEXT.productSource, product.source.name, "ltr");
      }
      metaRow("نسخه", product.version);
      metaRow("آخرین بازبینی", faDate(product.lastReviewedAt));
      if (product.limitations) {
        card.appendChild(el("p", "vk-maraje__warn", product.limitations));
      }

      var priceRow = el("p", "vk-shop-price vk-shop-price--big");
      priceRow.appendChild(el("strong", "", TEXT.productPrice + ": "));
      priceRow.appendChild(doc.createTextNode(money(product.price)));
      card.appendChild(priceRow);

      var actions = el("div", "vk-hero__actions");
      var inCart = !!getCart()[product.id];
      if (inCart) {
        var viewCart = el("a", "vk-btn vk-btn--gold", TEXT.productInCart);
        viewCart.href = "shop-cart.html";
        actions.appendChild(viewCart);
      } else {
        var add = el("button", "vk-btn vk-btn--gold", TEXT.productAdd);
        add.type = "button";
        add.addEventListener("click", function () {
          addToCart(product.id);
          window.location.href = "shop-cart.html";
        });
        actions.appendChild(add);
      }
      var back = el("a", "vk-btn vk-btn--ghost", TEXT.productBack);
      back.href = "shop.html";
      actions.appendChild(back);
      card.appendChild(actions);

      if (result.body.hasPreview) {
        card.appendChild(el("h3", "vk-shop-preview__title", TEXT.productPreview));
        var previewBox = el("pre", "vk-shop-preview");
        previewBox.textContent = "…";
        card.appendChild(previewBox);
        api("/api/shop/preview/" + encodeURIComponent(product.id)).then(function (preview) {
          var text =
            preview.ok && preview.body && preview.body.text
              ? preview.body.text + (preview.body.truncated ? "\n" + TEXT.productPreviewTruncated : "")
              : TEXT.productPreviewNone;
          previewBox.textContent = text;
        });
      } else {
        card.appendChild(el("p", "vk-shop-preview-none", TEXT.productPreviewNone));
      }

      box.appendChild(card);
      paintNav();
    });
  }

  /* ---------- سبد خرید و پرداخت ---------- */

  function renderCart(root) {
    var box = doc.getElementById("shop-cart-body");
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var cart = getCart();
    var ids = Object.keys(cart);
    paintNav();

    if (!ids.length) {
      var emptyBox = el("p", "vk-maraje__warn", TEXT.cartEmpty);
      box.appendChild(emptyBox);
      var go = el("a", "vk-btn vk-btn--gold", TEXT.cartGoShop);
      go.href = "shop.html";
      box.appendChild(el("div", "vk-hero__actions", "")).appendChild(go);
      return;
    }

    Promise.all([api("/api/shop/products"), api("/api/account/session")]).then(function (results) {
      var result = results[0];
      var sessionResult = results[1];
      var account =
        sessionResult && sessionResult.ok && sessionResult.body && sessionResult.body.authenticated
          ? sessionResult.body
          : null;
      var products = ((result.body || {}).published || []).filter(function (p) {
        return ids.indexOf(p.id) !== -1;
      });
      var wrap = el("div", "vk-panel");
      var totalIRR = 0;
      var list = el("ul", "vk-shop-lines");
      products.forEach(function (product) {
        totalIRR += product.price.currency === "IRR" ? product.price.amount : product.price.amount * 10;
        var li = el("li", "vk-shop-line");
        var link = el("a", "vk-shop-line__title", product.title);
        link.href = "shop-product.html?id=" + encodeURIComponent(product.id);
        li.appendChild(link);
        li.appendChild(el("span", "vk-shop-line__price", money(product.price)));
        var remove = el("button", "vk-btn vk-btn--ghost vk-shop-line__remove", TEXT.cartRemove);
        remove.type = "button";
        remove.addEventListener("click", function () {
          removeFromCart(product.id);
          renderCart();
        });
        li.appendChild(remove);
        list.appendChild(li);
      });
      wrap.appendChild(el("h2", "", TEXT.cartTitle));
      wrap.appendChild(list);
      var total = el("p", "vk-shop-price vk-shop-price--big");
      total.appendChild(el("strong", "", TEXT.cartTotal + ": "));
      total.appendChild(doc.createTextNode(moneyIRR(totalIRR)));
      wrap.appendChild(total);

      var form = el("form", "vk-form");
      form.noValidate = true;

      function field(labelText, input) {
        var fieldBox = el("div", "vk-field vk-field--full");
        var label = el("label", "", labelText);
        label.setAttribute("for", input.id);
        fieldBox.appendChild(label);
        fieldBox.appendChild(input);
        return fieldBox;
      }

      var name = doc.createElement("input");
      name.id = "shop-buyer-name";
      name.className = "vk-filter__input";
      name.type = "text";
      name.autocomplete = "name";

      var phone = doc.createElement("input");
      phone.id = "shop-buyer-phone";
      phone.className = "vk-filter__input";
      phone.type = "tel";
      phone.autocomplete = "tel";
      phone.inputMode = "numeric";

      var email = doc.createElement("input");
      email.id = "shop-buyer-email";
      email.className = "vk-filter__input";
      email.type = "email";
      email.autocomplete = "email";

      if (account) {
        name.value = account.user.name || "";
        phone.value = account.user.phone || "";
        email.value = account.user.email || "";
        email.readOnly = true;
        var accountNote = el("p", "vk-maraje__meta");
        accountNote.appendChild(doc.createTextNode(TEXT.cartAccountNotice + " "));
        var accountEmail = el("strong", "", account.user.email || "");
        accountEmail.setAttribute("dir", "ltr");
        accountNote.appendChild(accountEmail);
        accountNote.appendChild(doc.createTextNode(" — "));
        var accountLink = el("a", "", "حساب کاربری");
        accountLink.href = "account.html";
        accountNote.appendChild(accountLink);
        wrap.appendChild(accountNote);
      }

      form.appendChild(field(TEXT.buyerName, name));
      form.appendChild(field(TEXT.buyerPhone, phone));
      form.appendChild(field(TEXT.buyerEmail, email));
      wrap.appendChild(el("h3", "", TEXT.cartBuyerTitle));
      wrap.appendChild(el("p", "vk-maraje__warn", TEXT.buyerNote));
      wrap.appendChild(form);

      var actions = el("div", "vk-hero__actions");
      var pay = el("button", "vk-btn vk-btn--gold", TEXT.checkout);
      pay.type = "submit";
      actions.appendChild(pay);
      wrap.appendChild(actions);

      var status = el("p", "vk-shop-status", "");
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      wrap.appendChild(status);

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var buyerName = name.value.trim();
        var buyerPhone = phone.value.trim();
        var buyerEmail = email.value.trim();
        if (!buyerName || !buyerPhone) {
          status.textContent = "نام و شماره‌ی تماس لازم است.";
          return;
        }
        pay.disabled = true;
        pay.textContent = TEXT.checkoutBusy;
        var checkoutHeaders = { "Content-Type": "application/json" };
        if (account && account.csrfToken) checkoutHeaders["X-CSRF-Token"] = account.csrfToken;
        api("/api/shop/checkout", {
          method: "POST",
          headers: checkoutHeaders,
          body: JSON.stringify({
            items: products.map(function (p) {
              return { id: p.id };
            }),
            buyer: { name: buyerName, phone: buyerPhone, email: buyerEmail },
          }),
        }).then(function (result) {
          pay.disabled = false;
          pay.textContent = TEXT.checkout;
          if (result.ok && result.body && result.body.redirect) {
            window.location.href = result.body.redirect;
            return;
          }
          var code = result.body && result.body.error;
          status.textContent =
            code === "gateway_not_configured"
              ? TEXT.errGateway
              : (result.body && result.body.message) || TEXT.errGeneric;
        });
      });

      while (box.firstChild) box.removeChild(box.firstChild);
      box.appendChild(wrap);
    });
  }

  /* ---------- فاکتور ---------- */

  function renderInvoice(root) {
    var box = doc.getElementById("shop-invoice-body");
    if (!box) return;
    var params = new URLSearchParams(window.location.search);
    var code = String(params.get("code") || "");
    paintNav();

    api("/api/shop/order/" + encodeURIComponent(code)).then(function (result) {
      while (box.firstChild) box.removeChild(box.firstChild);
      if (!result.ok) {
        box.appendChild(el("p", "vk-maraje__warn", TEXT.invoiceNotFound));
        var actions = el("div", "vk-hero__actions");
        var accountLink = el("a", "vk-btn vk-btn--gold", "ورود به حساب کاربری");
        accountLink.href = "account.html";
        actions.appendChild(accountLink);
        var link = el("a", "vk-btn vk-btn--ghost", TEXT.navHistory);
        link.href = "shop-history.html";
        actions.appendChild(link);
        box.appendChild(actions);
        return;
      }
      var order = result.body.order || {};

      var card = el("article", "vk-panel vk-shop-detail");
      card.appendChild(el("h2", "", TEXT.invoiceTitle));

      function row(label, value, dir) {
        var line = el("p", "vk-maraje__meta");
        line.appendChild(el("strong", "", label + ": "));
        var span = el("span", "", value == null ? "—" : String(value));
        if (dir) span.setAttribute("dir", dir);
        line.appendChild(span);
        card.appendChild(line);
      }

      row(TEXT.invoiceOrderCode, order.code, "ltr");
      row(TEXT.invoiceDate, faDate(order.createdAt));
      if (order.paidAt) row(TEXT.invoicePaidAt, faDate(order.paidAt));
      if (order.refId) row(TEXT.invoiceRef, order.refId, "ltr");

      var statusLabel = (TEXT.statusLabels[order.status] || order.status) || "";
      var statusLine = el("p", "vk-maraje__meta");
      statusLine.appendChild(el("strong", "", TEXT.invoiceStatus + ": "));
      statusLine.appendChild(el("span", "vk-shop-badge vk-shop-badge--" + order.status, statusLabel));
      card.appendChild(statusLine);
      if (TEXT.statusNote[order.status]) {
        card.appendChild(el("p", "vk-maraje__warn", TEXT.statusNote[order.status]));
      }

      var list = el("ul", "vk-shop-lines");
      (order.items || []).forEach(function (line) {
        var li = el("li", "vk-shop-line");
        var link = el("a", "vk-shop-line__title", line.title);
        link.href = "shop-product.html?id=" + encodeURIComponent(line.id);
        li.appendChild(link);
        li.appendChild(el("span", "vk-shop-line__price", money(line.price)));
        list.appendChild(li);
      });
      card.appendChild(list);

      var total = el("p", "vk-shop-price vk-shop-price--big");
      total.appendChild(el("strong", "", TEXT.cartTotal + ": "));
      total.appendChild(doc.createTextNode(moneyIRR(order.totalIRR)));
      card.appendChild(total);

      if (order.status === "paid" && Array.isArray(order.downloads)) {
        card.appendChild(el("h3", "", TEXT.invoiceDownloads));
        var downloads = el("ul", "vk-shop-lines");
        order.downloads.forEach(function (download) {
          var li = el("li", "vk-shop-line");
          var link = el("a", "vk-btn vk-btn--gold", download.title);
          link.href = download.url;
          li.appendChild(link);
          li.appendChild(
            el("span", "vk-shop-line__note", "اعتبار لینک: حدود " + faNum(download.expiresInMinutes) + " دقیقه")
          );
          downloads.appendChild(li);
        });
        card.appendChild(downloads);
        card.appendChild(el("p", "vk-shop-preview-none", TEXT.invoiceDownloadNote));
      }

      var actions = el("div", "vk-hero__actions");
      var print = el("button", "vk-btn vk-btn--ghost", TEXT.invoicePrint);
      print.type = "button";
      print.addEventListener("click", function () {
        window.print();
      });
      actions.appendChild(print);
      card.appendChild(actions);

      box.appendChild(card);
    });
  }

  /* ---------- سوابق خرید ---------- */

  function renderHistory(root) {
    var box = doc.getElementById("shop-history-body");
    if (!box) return;
    paintNav();

    var form = el("form", "vk-form");
    form.noValidate = true;
    var fieldBox = el("div", "vk-field vk-field--full");
    var label = el("label", "", TEXT.historyPhone);
    label.setAttribute("for", "shop-history-phone");
    var phone = doc.createElement("input");
    phone.id = "shop-history-phone";
    phone.className = "vk-filter__input";
    phone.type = "tel";
    phone.inputMode = "numeric";
    fieldBox.appendChild(label);
    fieldBox.appendChild(phone);
    form.appendChild(fieldBox);

    var actions = el("div", "vk-hero__actions");
    var search = el("button", "vk-btn vk-btn--gold", TEXT.historySearch);
    search.type = "submit";
    actions.appendChild(search);
    form.appendChild(actions);

    var status = el("p", "vk-shop-status", "");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.appendChild(status);

    var list = el("div", "");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      while (list.firstChild) list.removeChild(list.firstChild);
      api("/api/shop/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.value.trim() }),
      }).then(function (result) {
        var orders = (result.ok && result.body && result.body.orders) || [];
        if (!orders.length) {
          status.textContent = TEXT.historyEmpty;
          return;
        }
        status.textContent = "";
        orders.forEach(function (order) {
          var card = el("div", "vk-panel vk-shop-order");
          card.appendChild(el("strong", "", order.titles.join(" + ")));
          var meta = el("p", "vk-maraje__meta");
          meta.appendChild(doc.createTextNode(
            faDate(order.createdAt) + " — " + moneyIRR(order.totalIRR) + " — "
          ));
          meta.appendChild(
            el("span", "vk-shop-badge vk-shop-badge--" + order.status, TEXT.statusLabels[order.status] || order.status)
          );
          card.appendChild(meta);
          var link = el("a", "vk-btn vk-btn--ghost", TEXT.historyView);
          link.href = "shop-invoice.html?code=" + encodeURIComponent(order.code);
          card.appendChild(link);
          list.appendChild(card);
        });
      });
    });

    box.appendChild(form);
    box.appendChild(list);
  }

  /* ---------- راه‌اندازی ---------- */

  doc.querySelectorAll("[data-shop-text]").forEach(function (node) {
    var key = node.getAttribute("data-shop-text");
    if (TEXT[key]) node.textContent = TEXT[key];
  });

  var page = doc.body.getAttribute("data-shop-page") || "";
  paintNav();

  if (page === "home") {
    renderHome();
  } else if (page === "product") {
    renderProduct();
  } else if (page === "cart") {
    renderCart();
  } else if (page === "invoice") {
    renderInvoice();
  } else if (page === "history") {
    renderHistory();
  }
})();
