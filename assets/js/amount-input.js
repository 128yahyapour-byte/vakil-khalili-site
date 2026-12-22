/* جداکننده‌ی سه‌رقمی مبلغ‌ها، نمایش ریال و نوشتن مبلغ به حروف
   فقط برای کادرهای مبلغ در صفحه‌ی ماشین‌حساب‌های حقوقی؛ بدون کتابخانه و بدون ارسال داده. */
(function () {
  "use strict";

  var doc = document;
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  var AMOUNT_IDS = [
    "mehrieh-amount",
    "dalat-amount",
    "diyah-full",
    "fees-amount",
    "ers-amount",
    "aqsat-amount"
  ];

  var ONES = ["", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه"];
  var TEENS = [
    "ده", "یازده", "دوازده", "سیزده", "چهارده",
    "پانزده", "شانزده", "هفده", "هجده", "نوزده"
  ];
  var TENS = [
    "", "", "بیست", "سی", "چهل", "پنجاه",
    "شصت", "هفتاد", "هشتاد", "نود"
  ];
  var HUNDREDS = [
    "", "صد", "دویست", "سیصد", "چهارصد",
    "پانصد", "ششصد", "هفتصد", "هشتصد", "نهصد"
  ];
  var SCALES = ["", "هزار", "میلیون", "میلیارد", "تریلیون"];

  function toEnDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (digit) { return String(FA_DIGITS.indexOf(digit)); })
      .replace(/[٠-٩]/g, function (digit) { return String(AR_DIGITS.indexOf(digit)); });
  }

  function faDigits(text) {
    return String(text).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function digitsOf(text) {
    return toEnDigits(text).replace(/\D/g, "");
  }

  /* ۰۱۲۳۴۵ را به ۰٬۱۲۳٬۴۵ تبدیل می‌کند */
  function formatAmount(text) {
    var digits = digitsOf(text).replace(/^0+(?=\d)/, "");
    if (!digits) return "";
    var grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
    return faDigits(grouped);
  }

  function groupToWords(value) {
    var words = [];
    var hundreds = Math.floor(value / 100);
    var rest = value % 100;
    if (hundreds) words.push(HUNDREDS[hundreds]);
    if (rest) {
      if (rest < 10) {
        words.push(ONES[rest]);
      } else if (rest < 20) {
        words.push(TEENS[rest - 10]);
      } else {
        var tens = Math.floor(rest / 10);
        var ones = rest % 10;
        if (ones) words.push(TENS[tens] + " و " + ONES[ones]);
        else words.push(TENS[tens]);
      }
    }
    return words.join(" و ");
  }

  function numberToWords(value) {
    var number = Number(digitsOf(value));
    if (!isFinite(number)) return "";
    if (number === 0) return "صفر";
    if (number < 0) return "منفی " + numberToWords(-number);
    if (number > 999999999999999) return "";

    var parts = [];
    var scaleIndex = 0;
    while (number > 0 && scaleIndex < SCALES.length) {
      var group = number % 1000;
      if (group > 0) {
        var scale = SCALES[scaleIndex];
        parts.unshift(groupToWords(group) + (scale ? " " + scale : ""));
      }
      number = Math.floor(number / 1000);
      scaleIndex += 1;
    }
    return parts.join(" و ");
  }

  function countDigits(text) {
    return digitsOf(text).length;
  }

  /* جای مکان‌نما را بعد از تعداد مشخصی رقم نگه می‌دارد */
  function positionForDigitIndex(text, digitIndex) {
    var count = 0;
    for (var i = 0; i < text.length; i += 1) {
      if (/[0-9۰-۹٠-٩]/.test(text.charAt(i))) {
        if (count >= digitIndex) return i;
        count += 1;
      }
    }
    return text.length;
  }

  function ensureWords(input) {
    if (!input || !input.id) return null;
    var existing = doc.getElementById(input.id + "-words");
    if (existing) return existing;

    var field = input.closest ? input.closest(".vk-field") : input.parentNode;
    if (!field) return null;

    var words = doc.createElement("p");
    words.className = "vk-amount-words";
    words.id = input.id + "-words";
    words.hidden = true;

    var error = field.querySelector(".vk-field__error");
    if (error && error.parentNode === field) {
      field.insertBefore(words, error.nextSibling);
    } else if (input.parentNode === field) {
      field.insertBefore(words, input.nextSibling);
    } else {
      field.appendChild(words);
    }
    return words;
  }

  function updateWords(input) {
    var words = ensureWords(input);
    if (!words) return;
    var digits = digitsOf(input.value);
    if (!digits) {
      words.textContent = "";
      words.hidden = true;
      return;
    }
    var text = numberToWords(digits);
    if (!text) {
      words.textContent = "";
      words.hidden = true;
      return;
    }
    words.textContent = "به حروف: " + text + " ریال";
    words.hidden = false;
  }

  function formatField(input) {
    if (!input) return;
    var start = typeof input.selectionStart === "number" ? input.selectionStart : input.value.length;
    var digitIndex = countDigits(input.value.slice(0, start));
    var formatted = formatAmount(input.value);

    if (formatted !== input.value) {
      input.value = formatted;
      var caret = positionForDigitIndex(formatted, digitIndex);
      if (typeof input.setSelectionRange === "function") {
        try {
          input.setSelectionRange(caret, caret);
        } catch (error) {
          /* بعضی مرورگرها روی inputmode عددی اجازه‌ی جای مکان‌نما نمی‌دهند. */
        }
      }
    }
    updateWords(input);
  }

  AMOUNT_IDS.forEach(function (id) {
    var input = doc.getElementById(id);
    if (!input) return;

    formatField(input);

    input.addEventListener("input", function () {
      formatField(input);
    });
    input.addEventListener("change", function () {
      formatField(input);
    });
    input.addEventListener("blur", function () {
      formatField(input);
    });
  });
})();
