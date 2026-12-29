# ربط Nasab بهوية BHD الحية

> تاريخ التحديث: 29 أكتوبر 2026  
> المصدر: https://id.bhd-om.com — الأيقونات: /admin#apps — الربط: /admin#connect

## الحالة: مربوط (2026-10-29)

- `bhd-identity.js` في `app/index.html`
- CSP: `script-src` + `connect-src` لـ `id.bhd-om.com`
- `POST/GET /api/auth/bhd/rebind` — عزل Bearer
- كتالوج حي في `BhdAppSwitcher` + `BhdSiteFooter` (`useBhdCatalog`)
- `maxAge` كوكي المنتج من `/api/bhd/runtime` (40 يوماً)
- `window-session.ts` + `identityFetch` Bearer لكل نافذة
- وثائق النسخ منشورة تحت `/docs/`

## مراجع

انظر نسخ الوثائق في هذا المجلد:
- `BHD-CURSOR-PRODUCT-WIRE.md` — أمر الربط الكامل
- `BHD-ACCOUNT-ISOLATION.md` — عزل التبديل (rebind بالـ Bearer)
- `BHD-IDENTITY-RUNTIME.md` — runtime + سكربت
- `BHD-PRODUCTS-WIRE-STATUS.md` — حالة كل المنتجات

## تحقق

1. كتالوج الأيقونات من `/api/bhd/catalog` في الرأس والفوتر.
2. تبديل حساب → `POST /api/auth/bhd/rebind` → بيانات الحساب الجديد فقط.
3. مدة الجلسة من `/api/bhd/runtime`.

## تحديث §95 (29 أكتوبر 2026)

إصلاح جذر العزل على الهوية: `POST /api/auth/switch` يكتب `bhd_id` دائماً. هذا المنتج يعتمد `rebind` محلياً بعد التبديل. التفاصيل: `BHD-ACCOUNT-ISOLATION.md`.
