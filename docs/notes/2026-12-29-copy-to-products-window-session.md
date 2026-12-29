# 2026-12-29 — نسخ وثائق BHD + نوافذ متعددة على نَسَب

المصدر: [`BHD-COPY-TO-PRODUCTS.md`](../BHD-COPY-TO-PRODUCTS.md) و[`BHD-SECURITY-PROTECTION.md`](../BHD-SECURITY-PROTECTION.md) و[`BHD-SESSION-POLICY.md`](../BHD-SESSION-POLICY.md).

## ما نُسخ حرفياً من ONE-BHD

وثائق `docs/` و`app/public/docs/` بما فيها وثيقة النسخ والحماية وسياسة الجلسة 40 يوماً.

## ما طُبّق في نَسَب

- `window-session.ts` مطابق للهوية: كل نافذة تحتفظ بـ `bhd_window_token`.
- `identityFetch` يرسل `Authorization: Bearer` عبر `windowFetchHeaders`.
- مدة كوكي/JWT المنتج 40 يوماً، والكوكي عند `bhd/callback` و`rebind` تأخذ `runtime.session.maxAgeSec`.
- `ACCOUNT_SECURITY_HOLD` يحوّل إلى `https://id.bhd-om.com/recover`.
- `localhost` على نَسَب ليس مضيف الهوية — الطلبات تذهب إلى `id.bhd-om.com`.

## تحقق

1. نافذتان بحسابين مختلفين: تبديل إحداهما لا يسرق Bearer الأخرى.
2. بعد 40 يوماً يُطلب دخول الهوية من جديد.
3. وثائق الربط بقيت في `docs/` داخل المستودع، ولم تعد تُنشر على أصل نَسَب.
