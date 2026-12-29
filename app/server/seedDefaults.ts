import { eq } from "drizzle-orm";
import { getDb } from "./queries/connection";
import {
  paymentGateways,
  subscriptionPlans,
} from "@db/tables";
import type { PaymentGatewaySlug, SubscriptionPlan } from "@contracts/constants";
import { PAYMENT_GATEWAY_SLUGS } from "@contracts/constants";
import { ensurePlatformSettingsRow } from "./lib/companySettings";
import { env } from "./lib/env";

function bankTransferConfig(): Record<string, string> {
  return {
    bankName: env.bankName,
    accountName: env.bankAccountName,
    accountNumber: env.bankAccountNumber,
    iban: env.bankIban,
    instructions:
      env.bankInstructions ||
      "حوّل المبلغ إلى الحساب البنكي أعلاه، ثم أرفق إيصال التحويل أو تواصل مع الدعم لتأكيد الاشتراك.",
  };
}
const DEFAULT_PLANS: Array<{
  slug: SubscriptionPlan;
  nameAr: string;
  nameEn: string;
  maxTrees: number | null;
  maxPersonsPerTree: number | null;
  maxPersonsTotal: number | null;
  priceYearly: number;
  includesPrint: boolean;
  requiresPayment: boolean;
  sortOrder: number;
}> = [
  {
    slug: "free",
    nameAr: "المجانية",
    nameEn: "Free",
    maxTrees: null,
    maxPersonsPerTree: null,
    maxPersonsTotal: 500,
    priceYearly: 0,
    includesPrint: false,
    requiresPayment: false,
    sortOrder: 0,
  },
  {
    slug: "plus",
    nameAr: "نَسَب بلس",
    nameEn: "Nasab Plus",
    maxTrees: null,
    maxPersonsPerTree: null,
    maxPersonsTotal: null,
    // الأسعار بالبيسة (1 ر.ع. = 1000) — قابلة للتعديل من لوحة المشرف
    priceYearly: 9900,
    includesPrint: true,
    requiresPayment: true,
    sortOrder: 1,
  },
  {
    slug: "print",
    nameAr: "الطباعة",
    nameEn: "Print & Unlimited",
    maxTrees: null,
    maxPersonsPerTree: null,
    maxPersonsTotal: null,
    priceYearly: 19900,
    includesPrint: true,
    requiresPayment: true,
    sortOrder: 2,
  },
];

const GATEWAY_META: Record<
  PaymentGatewaySlug,
  { nameAr: string; nameEn: string; sortOrder: number; config: Record<string, string> }
> = {
  thawani: {
    nameAr: "ثواني",
    nameEn: "Thawani",
    sortOrder: 0,
    config: {
      publishableKey: "",
      secretKey: "",
      webhookSecret: "",
      baseUrl: "https://uatcheckout.thawani.om/api/v1",
    },
  },
  stripe: {
    nameAr: "Stripe",
    nameEn: "Stripe",
    sortOrder: 1,
    config: {
      publishableKey: "",
      secretKey: "",
      webhookSecret: "",
    },
  },
  paypal: {
    nameAr: "PayPal",
    nameEn: "PayPal",
    sortOrder: 2,
    config: {
      clientId: "",
      clientSecret: "",
      webhookId: "",
    },
  },
  bank_transfer: {
    nameAr: "تحويل بنكي",
    nameEn: "Bank transfer",
    sortOrder: 3,
    config: {
      bankName: "",
      accountName: "",
      accountNumber: "",
      iban: "",
      instructions:
        "حوّل المبلغ إلى الحساب البنكي أعلاه، ثم أرفق إيصال التحويل أو تواصل مع الدعم لتأكيد الاشتراك.",
    },
  },
  manual: {
    nameAr: "دفع يدوي",
    nameEn: "Manual payment",
    sortOrder: 4,
    config: {
      instructions:
        "تواصل مع إدارة المنصة لتفعيل الاشتراك يدوياً بعد الاتفاق على طريقة الدفع.",
    },
  },
};

export async function ensurePlatformDefaults() {
  const db = getDb();

  for (const plan of DEFAULT_PLANS) {
    const existing = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.slug, plan.slug))
      .then((r) => r[0]);
    if (!existing) {
      try {
        await db.insert(subscriptionPlans).values(plan);
      } catch (err) {
        // Concurrent cold starts on Vercel may race on unique slug.
        console.warn("[nasab] plan seed skipped:", plan.slug, err);
      }
    } else if (plan.slug === "plus" && !existing.includesPrint) {
      await db
        .update(subscriptionPlans)
        .set({ includesPrint: true })
        .where(eq(subscriptionPlans.slug, "plus"));
    } else if (
      (plan.slug === "plus" || plan.slug === "print") &&
      existing.priceYearly === 0 &&
      plan.priceYearly > 0
    ) {
      // ترقية القيم الافتراضية القديمة (سعر 0) دون الكتابة فوق أسعار عدّلها المشرف
      await db
        .update(subscriptionPlans)
        .set({
          priceYearly: plan.priceYearly,
          requiresPayment: plan.requiresPayment,
        })
        .where(eq(subscriptionPlans.slug, plan.slug));
    }
  }

  for (const slug of PAYMENT_GATEWAY_SLUGS) {
    const meta = GATEWAY_META[slug];
    const config =
      slug === "bank_transfer" ? bankTransferConfig() : meta.config;
    const existing = await db
      .select()
      .from(paymentGateways)
      .where(eq(paymentGateways.slug, slug))
      .then((r) => r[0]);
    if (!existing) {
      try {
        await db.insert(paymentGateways).values({
          slug,
          nameAr: meta.nameAr,
          nameEn: meta.nameEn,
          // التحويل البنكي جاهز كبوابة حية بدون مفاتيح خارجية
          isEnabled: slug === "bank_transfer",
          isTestMode: slug !== "bank_transfer",
          configJson: JSON.stringify(config),
          sortOrder: meta.sortOrder,
        });
      } catch (err) {
        console.warn("[nasab] gateway seed skipped:", slug, err);
      }
    } else if (slug === "bank_transfer") {
      const patch: {
        isEnabled?: boolean;
        isTestMode?: boolean;
        configJson?: string;
      } = {};
      if (existing.isTestMode === true && !existing.isEnabled) {
        patch.isEnabled = true;
        patch.isTestMode = false;
      }
      // املأ الحقول الفارغة من متغيرات البيئة دون الكتابة فوق ما ضبطه المشرف
      try {
        const current = JSON.parse(existing.configJson || "{}") as Record<
          string,
          string
        >;
        let changed = false;
        for (const [k, v] of Object.entries(config)) {
          if (v && !current[k]?.trim()) {
            current[k] = v;
            changed = true;
          }
        }
        if (changed) patch.configJson = JSON.stringify(current);
      } catch {
        /* ignore */
      }
      if (Object.keys(patch).length > 0) {
        await db
          .update(paymentGateways)
          .set(patch)
          .where(eq(paymentGateways.slug, slug));
      }
    }
  }

  await ensurePlatformSettingsRow();
}

export function gatewayFieldLabels(slug: PaymentGatewaySlug): Record<string, string> {
  return GATEWAY_META[slug]?.config ?? {};
}
