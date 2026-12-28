/* ==========================================================================
   متن قانونی ماده‌ها — خواندن عین متن هر ماده از فایل‌های داده‌ی محلی
   بدون کتابخانه‌ی بیرونی و بدون ارسال داده؛ فقط فایل‌های همین سایت خوانده می‌شود.
   در صفحه‌های ghanoon/<نامک>.html متن ماده را در بخش «متن قانون» می‌گذارد و
   ذیل آن، بخش «آرای وحدت رویه و نظریات» را می‌سازد.
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  if (!doc || window.VKLawText) return;

  var current = doc.currentScript;
  var root = current && current.src ? current.src.replace(/assets\/js\/law-text\.js.*$/, "") : "";
  var BASE = root + "assets/data/laws/";

  var FA_TO_EN = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

  /* نامک قانون در سایت → عنوان، واژه‌ی شماره (ماده/اصل) و فایل‌های متن آن */
  var MANIFEST = {
    asasi: { title: "قانون اساسی جمهوری اسلامی ایران", word: "اصل", files: ["asasi.json"] },
    qm: { title: "قانون مدنی", files: ["qm-1.json", "qm-2.json", "qm-3.json"] },
    qma: { title: "قانون مجازات اسلامی", files: ["qma-1.json", "qma-2.json", "qma-3.json", "qma-4.json"] },
    qaadm: { title: "قانون آیین دادرسی مدنی", files: ["qaadm.json"] },
    qads: { title: "قانون آیین دادرسی کیفری", files: ["qads.json"] },
    qtj: { title: "قانون تجارت", files: ["qtj.json"] },
    qkar: { title: "قانون کار", files: ["qkar.json"] },
    qtamin: { title: "قانون تأمین اجتماعی", files: ["qtamin.json"] },
    qth: { title: "قانون ثبت اسناد و املاک", files: ["qth.json"] },
    qrm: { title: "قانون روابط موجر و مستأجر ۱۳۷۶", files: ["qrm.json"], total: 13 },
    qchk: { title: "قانون صدور چک", files: ["qchk.json"] },
    qsh: { title: "قانون شهرداری", htmlDir: "lawlex/shahrdari", total: 119 },
    qef: { title: "قانون افراز و فروش املاک مشاع", htmlDir: "lawlex/afraz-frvsh-amlak-mshaa", total: 6 },
    "qrm-1356": { title: "قانون روابط موجر و مستأجر ۱۳۵۶", htmlFile: "lawlex/mostajer-56/1.html", total: 32 },
    qcy: { title: "قانون جرایم رایانه‌ای", files: ["qcy.json"] },
    qhk: { title: "قانون حمایت خانواده", files: ["qhk.json"] },
    qmal: { title: "قانون مالیات‌های مستقیم", files: ["qmal.json"] },
    qmav: { title: "قانون مالیات بر ارزش افزوده", files: ["qmav.json"] },
    qpf: { title: "قانون پیش‌فروش ساختمان", files: ["qpf.json"], total: 25 },
    qap: { title: "قانون تملک آپارتمان‌ها", files: ["qap.json"], total: 15 },
    qnm: { title: "قانون نحوه اجرای محکومیت‌های مالی", files: ["qnm.json"] },
    "ejra-ahkam-madani": { title: "قانون اجرای احکام مدنی", files: ["ejra-ahkam-madani.json"] },
    "masooliat-madani": { title: "قانون مسئولیت مدنی", files: ["masooliat-madani.json"] },
    "omoor-hasbi": { title: "قانون امور حسبی", files: ["omoor-hasbi.json"] },
    bimeh: { title: "قانون بیمه", files: ["bimeh.json"] },
    "bimeh-thaleth": { title: "قانون بیمه اجباری خسارات واردشده به شخص ثالث در اثر حوادث ناشی از وسایل نقلیه", files: ["bimeh-thaleth.json"] },
    "hoghoogh-mosrafkonande": { title: "قانون حمایت از حقوق مصرف‌کنندگان", files: ["hoghoogh-mosrafkonande.json"] },
    "bazar-oraq-bahadar": { title: "قانون بازار اوراق بهادار جمهوری اسلامی ایران", files: ["bazar-oraq-bahadar.json"] },
    narmafzar: { title: "قانون حمایت از حقوق پدیدآورندگان نرم‌افزارهای رایانه‌ای", files: ["narmafzar.json"] },
    "hoghoogh-moallefan": { title: "قانون حمایت از حقوق مؤلفان و مصنفان و هنرمندان", files: ["hoghoogh-moallefan.json"] },
    gomrok: { title: "قانون امور گمرکی", files: ["gomrok.json"] },
    "mavade-mokhader": { title: "قانون مبارزه با مواد مخدر", files: ["mavade-mokhader.json"] },
    "ghachagh-kala-arz": { title: "قانون مبارزه با قاچاق کالا و ارز", files: ["ghachagh-kala-arz.json"] },
    pulshoyi: { title: "قانون مبارزه با پولشویی", files: ["pulshoyi.json"] },
    "ekhtelal-eghtesadi": { title: "قانون مجازات اخلالگران در نظام اقتصادی کشور", files: ["ekhtelal-eghtesadi.json"] },
    "kaahesh-hebs": { title: "قانون کاهش مجازات حبس تعزیری", files: ["kaahesh-hebs.json"] },
    "tashdid-ertecha": { title: "قانون تشدید مجازات مرتکبین ارتشاء، اختلاس و کلاهبرداری", files: ["tashdid-ertecha.json"] },
    "khanevadeh-javanan": { title: "قانون حمایت از خانواده و جوانی جمعیت", files: ["khanevadeh-javanan.json"] },
    "hemayat-atfal": { title: "قانون حمایت از اطفال و نوجوانان", files: ["hemayat-atfal.json"] },
    "sabt-rasmi-moamelat": { title: "قانون الزام به ثبت رسمی معاملات اموال غیرمنقول", files: ["sabt-rasmi-moamelat.json"] },
    "divan-edalat": { title: "قانون تشکیلات و آیین دادرسی دیوان عدالت اداری", files: ["divan-edalat.json"] },
    "shoraha-hal-ekhtelaf": { title: "قانون شوراهای حل اختلاف", files: ["shoraha-hal-ekhtelaf.json"] },
    "tejarat-electronic": { title: "قانون تجارت الکترونیکی", files: ["tejarat-electronic.json"] },
    "nezam-sanfi": { title: "قانون نظام صنفی", files: ["nezam-sanfi.json"] },
    "takhallofat-edari": { title: "قانون رسیدگی به تخلفات اداری", files: ["takhallofat-edari.json"] },
    vakalat: { title: "قانون وکالت", files: ["vakalat.json"] },
    "esteglal-kanoon-vokala": { title: "قانون استقلال کانون وکلای دادگستری", files: ["esteglal-kanoon-vokala.json"] },
    sardaftaran: { title: "قانون سردفتران و دفتریاران", files: ["sardaftaran.json"] },
    "koodakan-biserparast": { title: "قانون حمایت از کودکان و نوجوانان بی‌سرپرست و بدسرپرست", htmlFile: "lawlex/hmait-kvdkan-nvjvanan-bi-srprst-bdsrprst/1.html" },
    "ehdaye-janin": { title: "قانون نحوه اهدای جنین به زوجین نابارور", htmlFile: "lawlex/ahda-jnin-zvjin-nabarvr/1.html" },
    qamv: { title: "قانون مجازات راجع به انتقال مال غیر", htmlFile: "lawlex/enteqal-mal-gheir/1.html" },
    "mojazat-niroohaye-mosallah": { title: "قانون مجازات جرایم نیروهای مسلح", htmlFile: "lawlex/nirooha-mosallah/1.html" },
    "enteshar-asnad": { title: "قانون مجازات انتشار و افشای اسناد محرمانه و سری دولتی", htmlFile: "lawlex/mjazat-antshar-afshai-asnad-mhrmanh-sri-dvlti/1.html" },
    "anavin-elmi": { title: "قانون مجازات استفاده‌کنندگان غیرمجاز از عناوین علمی", htmlFile: "lawlex/mjazat-astfadh-ghirmjaz-anavin-almi/1.html" },
    "tazirat-hokoomati": { title: "قانون تعزیرات حکومتی", htmlFile: "lawlex/taazirat-hokoomati/1.html" },
    "bank-markazi": { title: "قانون بانک مرکزی جمهوری اسلامی ایران", htmlFile: "lawlex/bank-markazi/1.html" },
    "pooli-banki": { title: "قانون پولی و بانکی کشور", htmlFile: "lawlex/pvli-banki/1.html" },
    raghabat: { title: "قانون اجرای سیاست‌های کلی اصل ۴۴ قانون اساسی", htmlFile: "lawlex/asl44/1.html" },
    "taghviyat-tolid": { title: "قانون تأمین مالی تولید و زیرساخت‌ها", htmlFile: "lawlex/tamin-mali-tvlid-zirsakhtha/1.html" },
    "bimeh-bikari": { title: "قانون بیمه‌ی بیکاری", htmlFile: "lawlex/bime-bikari/1.html" },
    "hemayat-moaloolan": { title: "قانون حمایت از حقوق معلولان", htmlFile: "lawlex/hmait-hghvgh-malvlan/1.html" },
    "zamin-shahri": { title: "قانون زمین شهری", htmlFile: "lawlex/zamin-shahri/1.html" },
    "jahash-maskan": { title: "قانون جهش تولید مسکن", htmlFile: "lawlex/jhsh-tvlid-mskn/1.html" },
    "samandehi-maskan": { title: "قانون ساماندهی و حمایت از تولید و عرضه مسکن", htmlFile: "lawlex/samandhi-hmait-tvlid-arzh-mskn/1.html" },
    "tamallok-arazi": { title: "قانون نحوه تملک اراضی برای اجرای برنامه‌های عمومی، عمرانی و نظامی دولت", htmlFile: "lawlex/khrid-tmlk-arazi-amlak-ajrai-brnamh-hai-amvmi/1.html" },
    "moghararat-saderat": { title: "قانون مقررات صادرات و واردات", htmlFile: "lawlex/mghrrat-sadrat-vardat/1.html" },
    "modiriyat-khadamat": { title: "قانون مدیریت خدمات کشوری", htmlFile: "lawlex/mdirit-khdmat-kshvri/1.html" },
    estekhdam: { title: "قانون استخدام کشوری", htmlFile: "lawlex/astkhdam-kshvri/1.html" },
    "enteshar-etelaat": { title: "قانون انتشار و دسترسی آزاد به اطلاعات", htmlFile: "lawlex/antshar-dstrsi-azad-atlaaat/1.html" },
    manaaghesat: { title: "قانون برگزاری مناقصات", htmlFile: "lawlex/monaqesat/1.html" },
    "modiriyat-bohran": { title: "قانون مدیریت بحران کشور", htmlFile: "lawlex/bohran/1.html" },
    "mamnooyat-bazneshastegan": { title: "قانون ممنوعیت به‌کارگیری بازنشستگان", htmlFile: "lawlex/mmnvait-kargiri-baznshstgan/1.html" },
    "hefazat-mohit-zist": { title: "قانون حفاظت و بهسازی محیط زیست", htmlFile: "lawlex/hfazt-bhsazi-mhit-zist/1.html" },
    "havaye-pak": { title: "قانون هوای پاک", htmlFile: "lawlex/hvai-pak/1.html" },
    "hefazat-khak": { title: "قانون حفاظت از خاک", htmlFile: "lawlex/hfazt-khak/1.html" },
    "jangalha-marate": { title: "قانون حفاظت و بهره‌برداری از جنگل‌ها و مراتع", htmlFile: "lawlex/hfazt-bhrh-brdari-jnglha-mrata/1.html" },
    "melli-shodan-ab": { title: "قانون آب و نحوه ملی شدن آن", htmlFile: "lawlex/ab-mli-shdn-an/1.html" },
    "tozi-adlane-ab": { title: "قانون توزیع عادلانه آب", htmlFile: "lawlex/tvzia-aadlanh-ab/1.html" },
    "modiriyat-pasmand": { title: "قانون مدیریت پسماندها", htmlFile: "lawlex/mdirit-psmandha/1.html" },
    "shekar-sayd": { title: "قانون شکار و صید", htmlFile: "lawlex/shkar-sid/1.html" },
    "mosrafkonande-khodro": { title: "قانون حمایت از حقوق مصرف‌کنندگان خودرو", htmlFile: "lawlex/hmait-hghvgh-msrf-knndgan-khvdrv/1.html" },
    "mavade-khordani": { title: "قانون مواد خوردنی، آشامیدنی، آرایشی و بهداشتی", htmlFile: "lawlex/mvad-khvrdni-ashamidni-araishi-bhdashti-msvb/1.html" },
    "nezam-pezeshki": { title: "قانون سازمان نظام پزشکی جمهوری اسلامی ایران", htmlFile: "lawlex/sazman-nzam-pzshki/1.html" },
    "tashvigh-sarmayegozari": { title: "قانون تشویق و حمایت سرمایه‌گذاری خارجی", htmlFile: "lawlex/tshvigh-hmait-srmaih-gzari-kharji/1.html" },
    "daavari-tejari": { title: "قانون داوری تجاری بین‌المللی", htmlFile: "lawlex/davri-tjari-bin-almlli/1.html" },
    matbooat: { title: "قانون مطبوعات", htmlFile: "lawlex/matbuat/1.html" },
    "ahzab-gorohha": { title: "قانون نحوه فعالیت احزاب و گروه‌های سیاسی", htmlFile: "lawlex/faalit-ahzab-grvhhai-siasi/1.html" },
    "ertegha-salemat-edari": { title: "قانون ارتقاء سلامت نظام اداری و مقابله با فساد", htmlFile: "lawlex/artgha-slamt-nzam-adari-mghablh-fsad/1.html", total: 35 },
    "hefz-karbari": { title: "قانون حفظ کاربری اراضی زراعی و باغ‌ها", htmlFile: "lawlex/hfz-karbri-zarai-bagh-ha-msvb-aslahih/1.html", total: 15 },
    "shoraha-eslami": { title: "قانون تشکیلات، وظایف و انتخابات شوراهای اسلامی کشور و انتخاب شهرداران و دهیاران", htmlFile: "lawlex/tshkilat-vzaif-antkhabat-shvrahai-antkhab/1.html", total: 119 },
    "entekhabat-majles": { title: "قانون انتخابات مجلس شورای اسلامی", htmlFile: "lawlex/antkhabat-mjls-shvrai-msvb-akhrin-aslahat/1.html", total: 115 },
    "entekhabat-riyasat": { title: "قانون انتخابات ریاست جمهوری اسلامی ایران", htmlFile: "lawlex/entekhabat-riasat/1.html", total: 94 },
    "barname-haftom": { title: "قانون برنامه پنج‌ساله هفتم پیشرفت جمهوری اسلامی ایران", htmlFile: "lawlex/brnamh-pnjsalh-hftm-pishrft/1.html", total: 120 },
    "manategh-azad": { title: "قانون چگونگی اداره مناطق آزاد تجاری ـ صنعتی جمهوری اسلامی ایران", htmlFile: "lawlex/chgvngi-adarh-mnatgh-azad-tjari-snati/1.html", total: 26 },
    "sect-darmani": { title: "ماده واحده قانون سقط درمانی", files: ["extra/sect-darmani.json"], total: 1 },
    ahzab: { title: "قانون فعالیت احزاب و جمعیت‌ها و انجمن‌های سیاسی و صنفی و انجمن‌های اسلامی یا اقلیت‌های دینی شناخته‌شده", files: ["extra/ahzab.json"], total: 19 },
    "amr-be-maroof": { title: "قانون حمایت از آمران به معروف و ناهیان از منکر", files: ["extra/amr-be-maroof.json"], total: 24 },
    "sabt-ekhtaraat": { title: "قانون ثبت اختراعات، طرح‌های صنعتی و علائم تجاری", files: ["extra/sabt-ekhtaraat.json"] }
  };

  var indexPromises = {};
  var indexCache = {};
  var htmlPromises = {};
  var htmlTexts = {};

  function fetchHtmlText(path) {
    if (htmlTexts[path] !== undefined) return Promise.resolve(htmlTexts[path]);
    if (!htmlPromises[path]) {
      if (!window.fetch) return Promise.resolve(null);
      htmlPromises[path] = window.fetch(BASE + path, { cache: "force-cache" })
        .then(function (res) {
          if (!res.ok) return null;
          return res.text().then(function (html) {
            try {
              var parsed = new DOMParser().parseFromString(html, "text/html");
              var node = parsed.querySelector(".article-text");
              if (node && node.textContent.trim()) return node.textContent.trim();
            } catch (error) { /* fall through */ }
            var match = html.match(/class="article-text"[^>]*>([\s\S]*?)<\/div>/);
            if (!match) return null;
            var holder = doc.createElement("div");
            holder.innerHTML = match[1];
            return (holder.textContent || "").trim() || null;
          });
        })
        .then(function (text) {
          htmlTexts[path] = text;
          return text;
        })
        .catch(function () {
          htmlTexts[path] = null;
          return null;
        });
    }
    return htmlPromises[path];
  }

  function htmlPathFor(law, key) {
    if (law.htmlDir) return law.htmlDir + "/" + key + ".html";
    if (law.htmlFile) return law.htmlFile;
    return "";
  }

  function isOutOfRange(law, key) {
    return !!(law && law.total && Number(key) > law.total);
  }

  function toEnDigits(value) {
    return String(value == null ? "" : value).replace(/[۰-۹]/g, function (d) { return FA_TO_EN[d] || d; });
  }

  function numberKey(value) {
    return toEnDigits(value).replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
  }

  function faNum(value) {
    return String(value).replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[Number(d)]; });
  }

  function fetchJson(file) {
    if (!window.fetch) return Promise.resolve(null);
    return window.fetch(BASE + file, { cache: "force-cache" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .catch(function () { return null; });
  }

  function collectArticles(node, out) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i += 1) collectArticles(node[i], out);
      return;
    }
    if (node.article_number !== undefined && typeof node.text === "string" && node.text.trim()) {
      var raw = String(node.article_number);
      var key = numberKey(raw);
      if (key) {
        if (/مکرر/.test(raw)) {
          if (!out[key]) out[key] = node.text.trim();
          out[key + "-مکرر"] = node.text.trim();
        } else if (!out[key]) {
          out[key] = node.text.trim();
        }
      }
    }
    for (var name in node) {
      if (Object.prototype.hasOwnProperty.call(node, name) && name !== "text") {
        collectArticles(node[name], out);
      }
    }
  }

  function loadIndex(lawSlug) {
    var law = MANIFEST[lawSlug];
    if (!law) return Promise.resolve(null);
    if (!indexPromises[lawSlug]) {
      indexPromises[lawSlug] = (function () {
        var articles = {};
        var promise = Promise.resolve();
        law.files.forEach(function (file) {
          promise = promise.then(function () {
            return fetchJson(file).then(function (data) {
              if (data) collectArticles(data, articles);
            });
          });
        });
        return promise.then(function () {
          indexCache[lawSlug] = articles;
          return articles;
        });
      })();
    }
    return indexPromises[lawSlug];
  }

  function getArticle(lawSlug, number) {
    var key = numberKey(number);
    var law = MANIFEST[lawSlug];
    if (!key || !law) return Promise.resolve(null);
    if (isOutOfRange(law, key)) return Promise.resolve(null);
    var htmlPath = htmlPathFor(law, key);
    if (htmlPath) {
      return fetchHtmlText(htmlPath).then(function (text) {
        return text ? { number: key, text: text } : null;
      });
    }
    return loadIndex(lawSlug).then(function (articles) {
      if (!articles) return null;
      var text = articles[key];
      if (!text) return null;
      return { number: key, text: text };
    });
  }

  function peek(lawSlug, number) {
    var law = MANIFEST[lawSlug];
    var key = numberKey(number);
    if (!law) return undefined;
    if (isOutOfRange(law, key)) return null;
    var htmlPath = htmlPathFor(law, key);
    if (htmlPath) {
      if (htmlTexts[htmlPath] === undefined && !htmlPromises[htmlPath]) return undefined;
      if (htmlTexts[htmlPath] === undefined) return undefined;
      return htmlTexts[htmlPath] ? { number: key, text: htmlTexts[htmlPath] } : null;
    }
    var cached = indexCache[lawSlug];
    if (!cached) return undefined;
    var text = cached[key];
    return text ? { number: key, text: text } : null;
  }

  function lawTitle(lawSlug) {
    return MANIFEST[lawSlug] ? MANIFEST[lawSlug].title : lawSlug;
  }

  function wordOf(lawSlug) {
    return MANIFEST[lawSlug] && MANIFEST[lawSlug].word ? MANIFEST[lawSlug].word : "ماده";
  }

  function resolveSlug(slug) {
    var keys = Object.keys(MANIFEST).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      if (slug.indexOf(key + "-") === 0) {
        var rest = slug.slice(key.length + 1);
        var match = rest.match(/^([0-9]+)/);
        if (match) return { law: key, number: match[1] };
      }
    }
    return null;
  }

  /* ---------- ساخت بخش‌های متن ماده، آرا و نظریات در صفحه‌ی ماده ---------- */

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function linkEl(href, text, className) {
    var a = el("a", className || "vk-link", text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  function buildExtraList(items) {
    var list = el("ul", "vk-law-extras__list");
    items.forEach(function (item) {
      var li = el("li", "vk-law-extras__item");
      li.appendChild(el("strong", "vk-law-extras__title", item.title || ""));
      if (item.meta) li.appendChild(el("span", "vk-law-extras__meta", item.meta));
      if (item.summary) li.appendChild(el("p", "vk-law-extras__summary", item.summary));
      if (item.url) {
        var row = el("p", "vk-law-extras__source");
        row.appendChild(linkEl(item.url, "مشاهده‌ی متن کامل ↗", "vk-law-extras__link"));
        li.appendChild(row);
      }
      list.appendChild(li);
    });
    return list;
  }

  function buildExtrasSection(lawSlug, number) {
    var extras = window.VK_GHANOON_EXTRAS || {};
    var item = extras[lawSlug + "-" + number] || {};
    var rulings = Array.isArray(item.rulings) ? item.rulings : [];
    var opinions = Array.isArray(item.opinions) ? item.opinions : [];
    var title = lawTitle(lawSlug) || "";
    var label = wordOf(lawSlug) + " " + faNum(number);

    var section = el("section", "vk-section vk-law-extras");
    section.id = "ahkam";
    var wrap = el("div", "vk-wrap");
    var head = el("div", "vk-head");
    var eyebrow = el("p", "vk-eyebrow", "رویه و نظر");
    var heading = el("h2", "", "آرای وحدت رویه و نظریات درباره‌ی " + label + (title ? " " + title : ""));
    head.appendChild(eyebrow);
    head.appendChild(heading);
    wrap.appendChild(head);

    var grid = el("div", "vk-law-extras__grid");

    var rulingsBlock = el("div", "vk-law-extras__block");
    rulingsBlock.appendChild(el("h3", "", "آرای وحدت رویه"));
    if (rulings.length) {
      rulingsBlock.appendChild(buildExtraList(rulings));
    } else {
      rulingsBlock.appendChild(el("p", "vk-law-extras__empty", "برای این ماده هنوز رأی وحدت رویه‌ی مرتبطی در بانک سایت ثبت نشده است؛ می‌توانید در سامانه‌ی ملی آرای قضایی جستجو کنید."));
    }
    var rulingsMore = el("p", "vk-law-extras__more");
    rulingsMore.appendChild(linkEl("https://ara.jri.ac.ir/", "سامانه‌ی ملی آرای قضایی ↗", "vk-law-extras__link"));
    rulingsBlock.appendChild(rulingsMore);
    grid.appendChild(rulingsBlock);

    var opinionsBlock = el("div", "vk-law-extras__block");
    opinionsBlock.appendChild(el("h3", "", "نظریات"));
    if (opinions.length) {
      opinionsBlock.appendChild(buildExtraList(opinions));
    } else {
      opinionsBlock.appendChild(el("p", "vk-law-extras__empty", "برای این ماده هنوز نظریه‌ی مشورتی مرتبطی در بانک سایت ثبت نشده است؛ می‌توانید در پایگاه نظریات مشورتی اداره‌ی کل حقوقی قوه‌ی قضاییه جستجو کنید."));
    }
    var opinionsMore = el("p", "vk-law-extras__more");
    opinionsMore.appendChild(linkEl("https://edarehoquqy.eadl.ir/", "نظریات مشورتی اداره‌ی کل حقوقی قوه‌ی قضاییه ↗", "vk-law-extras__link"));
    opinionsBlock.appendChild(opinionsMore);
    grid.appendChild(opinionsBlock);

    wrap.appendChild(grid);
    wrap.appendChild(el("p", "vk-law-extras__note", "آرای وحدت رویه و نظریات برای کمک به فهم ماده است؛ برای پرونده‌ی خود با وکیل مشورت کنید."));
    section.appendChild(wrap);
    return section;
  }

  function addTocItem() {
    var toc = doc.querySelector("#toc .vk-toc__list");
    if (!toc || toc.querySelector('a[href="#ahkam"]')) return;
    var li = doc.createElement("li");
    var a = el("a", "", "آرای وحدت رویه و نظریات");
    a.href = "#ahkam";
    li.appendChild(a);
    toc.appendChild(li);
  }

  function firstSimpleExplanation() {
    var simple = doc.getElementById("simple");
    if (!simple) return "";
    var paragraphs = [].slice.call(simple.querySelectorAll("p.vk-muted, .vk-muted"));
    for (var i = 0; i < paragraphs.length; i += 1) {
      var text = String(paragraphs[i].textContent || "").trim();
      if (text) return text;
    }
    return "";
  }

  function buildExplainBlock(text) {
    var block = el("div", "vk-law-explain");
    block.appendChild(el("p", "vk-law-explain__title", "توضیح این ماده"));
    block.appendChild(el("p", "vk-law-explain__text", text));
    if (doc.getElementById("simple")) {
      var more = el("p", "vk-law-explain__more");
      var link = el("a", "", "توضیح کامل به زبان ساده");
      link.href = "#simple";
      more.appendChild(link);
      block.appendChild(more);
    }
    return block;
  }

  /* مثال همان صفحه (بخش #example) که پیش از این فقط پایین‌تر دیده می‌شد */
  function tidyExample(text) {
    return String(text || "")
      .replace(/\s*[—–-]\s*(?:ماده|اصل)\s*[۰-۹0-9]+(?=\s*(?:[،,؛;.]|است|$))/g, "")
      .replace(/\s+([،,؛;])/g, "$1")
      .trim();
  }

  function pageExample() {
    var section = doc.getElementById("example");
    if (!section) return null;
    var paragraphs = [].slice.call(section.querySelectorAll("p.vk-muted"));
    if (!paragraphs.length) paragraphs = [].slice.call(section.querySelectorAll("p"));
    var text = "";
    for (var i = 0; i < paragraphs.length; i += 1) {
      if (paragraphs[i].classList && paragraphs[i].classList.contains("vk-eyebrow")) continue;
      var value = tidyExample(paragraphs[i].textContent);
      if (value) {
        text = value;
        break;
      }
    }
    if (!text) return null;
    var heading = section.querySelector("h2");
    var title = heading ? tidyExample(heading.textContent) : "";
    if (title === text) title = "";
    return { title: title, text: text };
  }

  function pageSlug() {
    var match = (window.location.pathname || "").match(/\/ghanoon\/([^\/]+)\.html$/);
    return match ? decodeURIComponent(match[1]) : "";
  }

  /* نسخه‌ی به‌روز مثال از داده‌ی همان مطلب (همان فایلی که هاب هم می‌خواند) */
  function fetchPostExample(slug) {
    if (!slug || !window.fetch) return Promise.resolve(null);
    return window
      .fetch(root + "tools/daily-posts/posts/" + encodeURIComponent(slug) + ".json", { cache: "force-cache" })
      .then(function (res) {
        return res && res.ok ? res.json() : null;
      })
      .then(function (data) {
        if (!data || typeof data !== "object") return null;
        var text = tidyExample(data.exampleText);
        if (!text) return null;
        var title = tidyExample(data.exampleTitle);
        if (title === text) title = "";
        return { title: title, text: text };
      })
      .catch(function () { return null; });
  }

  function buildExampleBlock(example) {
    var block = el("div", "vk-law-example");
    block.appendChild(el("p", "vk-law-example__title", "مثال"));
    if (example.title) block.appendChild(el("p", "vk-law-example__head", example.title));
    block.appendChild(el("p", "vk-law-example__text", example.text));
    if (doc.getElementById("example")) {
      var more = el("p", "vk-law-example__more");
      var link = el("a", "", "مثال و نکته‌های عملی این ماده");
      link.href = "#example";
      more.appendChild(link);
      block.appendChild(more);
    }
    return block;
  }

  function refreshExampleBlock(card, example) {
    if (!card || !example) return;
    var existing = card.querySelector(".vk-law-example");
    if (!existing) {
      card.appendChild(buildExampleBlock(example));
      return;
    }
    var currentText = existing.querySelector(".vk-law-example__text");
    var currentHead = existing.querySelector(".vk-law-example__head");
    var sameText = !!currentText && currentText.textContent === example.text;
    var sameHead = example.title ? !!currentHead && currentHead.textContent === example.title : !currentHead;
    if (sameText && sameHead) return;
    existing.parentNode.replaceChild(buildExampleBlock(example), existing);
  }

  function appendExampleBlock(card) {
    if (!card) return;
    refreshExampleBlock(card, pageExample());
    var slug = pageSlug();
    if (!slug) return;
    fetchPostExample(slug).then(function (example) {
      refreshExampleBlock(card, example);
    });
  }

  function setLawSectionText(section, exact, lawSlug, number) {
    var card = section.querySelector(".vk-card--dark");
    var textNode = card ? card.querySelector("p") : null;
    var originalSummary = textNode ? String(textNode.textContent || "").trim() : "";

    if (textNode && exact && exact.text) {
      textNode.textContent = exact.text;
      textNode.className = "vk-law-exact";
      var source = el("p", "vk-law-source");
      source.appendChild(doc.createTextNode("متن بالا عین متن ماده در قانون است. "));
      source.appendChild(linkEl("https://qavanin.ir/", "متن رسمی در سامانه‌ی ملی قوانین و مقررات ↗", "vk-law-source__link"));
      if (card.nextSibling) card.parentNode.insertBefore(source, card.nextSibling);
      else card.parentNode.appendChild(source);
      var explainText = originalSummary || firstSimpleExplanation();
      if (explainText && !card.querySelector(".vk-law-explain")) {
        card.appendChild(buildExplainBlock(explainText));
      }
    } else if (card) {
      var law = MANIFEST[lawSlug];
      var outOfRange = isOutOfRange(law, numberKey(number));
      var note = el("p", "vk-law-source vk-law-source--missing");
      if (outOfRange) {
        note.appendChild(doc.createTextNode("این قانون " + faNum(law.total) + " ماده دارد و در آن ماده‌ای با شماره‌ی " + faNum(numberKey(number)) + " وجود ندارد. "));
      } else {
        note.appendChild(doc.createTextNode("متن این ماده هنوز در بانک قوانین سایت ثبت نشده است. "));
      }
      note.appendChild(linkEl("https://qavanin.ir/", "مشاهده‌ی متن رسمی ↗", "vk-law-source__link"));
      if (outOfRange && textNode) textNode.parentNode.replaceChild(note, textNode);
      else card.appendChild(note);
    }

    appendExampleBlock(card);
  }

  function mountExtras(lawSlug, number) {
    var lawSection = doc.getElementById("law");
    if (!lawSection || !lawSection.parentNode) return;
    if (doc.getElementById("ahkam")) return;
    var section = buildExtrasSection(lawSlug, number);
    lawSection.parentNode.insertBefore(section, lawSection.nextSibling);
    addTocItem();
  }

  function mountPage() {
    var match = (window.location.pathname || "").match(/\/ghanoon\/([^\/]+)\.html$/);
    if (!match) return;
    var slug = decodeURIComponent(match[1]);
    var resolved = resolveSlug(slug);
    if (!resolved) return;

    /* داده‌ی آرا و نظریات در صورت وجود بارگذاری می‌شود */
    function afterExtras() {
      mountExtras(resolved.law, resolved.number);
    }
    if (window.VK_GHANOON_EXTRAS) {
      afterExtras();
    } else {
      var dataScript = doc.createElement("script");
      dataScript.src = root + "assets/js/ghanoon-extras.js";
      dataScript.onload = afterExtras;
      dataScript.onerror = afterExtras;
      doc.head.appendChild(dataScript);
    }

    var lawSection = doc.getElementById("law");
    if (!lawSection || !MANIFEST[resolved.law]) return;
    getArticle(resolved.law, resolved.number).then(function (exact) {
      setLawSectionText(lawSection, exact, resolved.law, resolved.number);
    });
  }

  function getMissingNote(lawSlug, number) {
    var law = MANIFEST[lawSlug];
    var key = numberKey(number);
    if (isOutOfRange(law, key)) {
      return "این قانون " + faNum(law.total) + " ماده دارد و در آن ماده‌ای با شماره‌ی " + faNum(key) + " وجود ندارد.";
    }
    return "";
  }

  window.VKLawText = {
    manifest: MANIFEST,
    getArticle: getArticle,
    peek: peek,
    getMissingNote: getMissingNote,
    lawTitle: lawTitle,
    wordOf: wordOf,
    resolveSlug: resolveSlug,
    toEnDigits: toEnDigits,
    numberKey: numberKey
  };

  if (/\/ghanoon\/[^\/]+\.html$/.test(window.location.pathname || "")) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mountPage);
    else mountPage();
  }
})();
