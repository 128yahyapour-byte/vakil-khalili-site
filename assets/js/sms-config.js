/* تنظیمات پیامک اطلاع‌رسانی درخواست مشاوره به دفتر (شماره ۰۹۱۵۱۱۹۵۱۹۷).
   یکی از سرویس‌های «smsir» (sms.ir)، «kavenegar» (کاوه‌نگار) یا «webhook» را انتخاب کنید:
   - sms.ir: کلید API پنل (بخش برنامه‌نویسان) را در apiKey و شماره‌ی خط را در lineNumber بگذارید.
   - کاوه‌نگار: کلید API را در apiKey بگذارید؛ sender اختیاری است.
   - webhook: نشانی سرور خود را در endpoint بگذارید تا درخواست JSON دریافت کند.
   تا وقتی apiKey (یا endpoint) خالی باشد پیامکی ارسال نمی‌شود و پرداخت همچنان ثبت می‌شود.
   متن پیامک با placeholders {name}، {subject}، {amount}، {ref} و {test} ساخته می‌شود. */
window.VK_SMS = {
  provider: "smsir",
  apiKey: "",
  lineNumber: "",
  sender: "",
  receptor: "09151195197",
  endpoint: "",
  messageTemplate: "درخواست مشاوره جدید از سایت{test} — نام: {name} — موضوع: {subject} — مبلغ: {amount} — کد پیگیری: {ref}"
};
