/* تنظیمات پرداخت هزینه‌ی مشاوره در صفحه‌ی رزرو نوبت مشاوره.
   مبلغ به ریال است؛ ۵۰۰٬۰۰۰ تومان برابر ۵٬۰۰۰٬۰۰۰ ریال.
   درگاه پیش‌فرض زیبال است و مقدار «zibal» حالت آزمایشی زیبال است؛
   برای دریافت واقعی، کد مرچنت زیبال را در zibalMerchant قرار دهید و
   testMode را false کنید. */
window.VK_PAYMENT = {
  amountRial: 5000000,
  amountLabel: "۵۰۰٬۰۰۰ تومان",
  paymentLabel: "مشاوره حقوقی",
  zibalMerchant: "zibal",
  gatewayBase: "https://gateway.zibal.ir",
  testMode: true
};
