import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import {
  changeLogs,
  invoices,
  personDocuments,
  personLinks,
  persons,
  relationships,
  treeBranches,
  treeMembers,
  trees,
  users,
  invites,
} from "@db/tables";
import { incrementSessionVersion } from "./queries/users";
import { SUBSCRIPTION_PLANS } from "@contracts/constants";
import { getOwnerUsage } from "./planLimits";
import {
  calculateDiscount,
  ensureUserIdentity,
  validateCoupon,
} from "./couponService";
import { formatUserNumber } from "./sequences";

const profileInput = z.object({
  name: z.string().min(1, "الاسم مطلوب").max(255),
  phone: z.string().max(32).nullish(),
  addressLine1: z.string().max(255).nullish(),
  addressLine2: z.string().max(255).nullish(),
  city: z.string().max(128).nullish(),
  addressRegion: z.string().max(128).nullish(),
  country: z.string().length(2).nullish(),
  billingEmail: z.string().email("بريد الفوترة غير صالح").max(320).nullish(),
});

function pickProfile(user: typeof users.$inferSelect) {
  return {
    id: user.id,
    userNumber: user.userNumber,
    userNumberFormatted: user.userNumber
      ? formatUserNumber(user.userNumber)
      : null,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    phone: user.phone,
    addressLine1: user.addressLine1,
    addressLine2: user.addressLine2,
    city: user.city,
    addressRegion: user.addressRegion,
    country: user.country ?? "OM",
    billingEmail: user.billingEmail,
    plan: user.plan ?? "free",
    planStartedAt: user.planStartedAt,
    planExpiresAt: user.planExpiresAt,
    referralCode: user.referralCode,
    referredByUserId: user.referredByUserId,
    role: user.role,
    createdAt: user.createdAt,
    lastSignInAt: user.lastSignInAt,
  };
}

export const userRouter = createRouter({
  /** دعوات معلّقة ونشاط حديث للأشجار التي ينتمي إليها المستخدم */
  inbox: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    const email = (ctx.user.email ?? "").trim().toLowerCase();
    const memberships = await db
      .select({ treeId: treeMembers.treeId, treeName: trees.name })
      .from(treeMembers)
      .innerJoin(trees, eq(treeMembers.treeId, trees.id))
      .where(eq(treeMembers.userId, ctx.user.id));
    const treeIds = memberships.map((row) => row.treeId);
    const treeNames = new Map(memberships.map((row) => [row.treeId, row.treeName]));

    const inviteRows = email
      ? await db
          .select({
            token: invites.token,
            treeId: invites.treeId,
            role: invites.role,
            expiresAt: invites.expiresAt,
            treeName: trees.name,
          })
          .from(invites)
          .innerJoin(trees, eq(invites.treeId, trees.id))
          .where(
            and(
              eq(invites.email, email),
              eq(invites.revoked, false),
              isNull(invites.acceptedAt),
              gt(invites.expiresAt, new Date()),
            ),
          )
      : [];

    const events = treeIds.length
      ? await db
          .select({
            id: changeLogs.id,
            treeId: changeLogs.treeId,
            action: changeLogs.action,
            details: changeLogs.details,
            createdAt: changeLogs.createdAt,
            userName: users.name,
          })
          .from(changeLogs)
          .innerJoin(users, eq(changeLogs.userId, users.id))
          .where(inArray(changeLogs.treeId, treeIds))
          .orderBy(desc(changeLogs.createdAt))
          .limit(20)
      : [];

    return {
      invites: inviteRows,
      events: events.map((event) => ({
        ...event,
        treeName: treeNames.get(event.treeId) ?? "",
      })),
    };
  }),

  /** ملف شخصي سريع */
  getProfile: authedQuery.query(async ({ ctx }) => {
    await ensureUserIdentity(ctx.user.id);
    const db = getDb();
    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .then((r) => r[0]);
    if (!user) throw new TRPCError({ code: "NOT_FOUND" });
    return pickProfile(user);
  }),

  /** إحصاءات الاستخدام */
  getUsage: authedQuery.query(async ({ ctx }) => {
    const usage = await getOwnerUsage(ctx.user.id);
    return {
      ownedTrees: usage.ownedTrees,
      sharedTrees: usage.sharedTrees,
      totalPersons: usage.totalPersons,
      personLimit: usage.limits.maxPersonsTotal,
      maxTrees: usage.limits.maxTrees,
      maxPersonsPerTree: usage.limits.maxPersonsPerTree,
      planLimits: usage.limits,
    };
  }),

  /** توافق — يجمع الملف + الاستخدام */
  getAccount: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    await ensureUserIdentity(ctx.user.id);
    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .then((r) => r[0]);
    if (!user) throw new TRPCError({ code: "NOT_FOUND" });
    const usage = await getOwnerUsage(ctx.user.id);
    return {
      profile: pickProfile(user),
      usage: {
        ownedTrees: usage.ownedTrees,
        sharedTrees: usage.sharedTrees,
        totalPersons: usage.totalPersons,
        personLimit: usage.limits.maxPersonsTotal,
        maxTrees: usage.limits.maxTrees,
        maxPersonsPerTree: usage.limits.maxPersonsPerTree,
        planLimits: usage.limits,
      },
    };
  }),

  updateProfile: authedQuery.input(profileInput).mutation(async ({ ctx, input }) => {
    const db = getDb();
    await db
      .update(users)
      .set({
        name: input.name,
        phone: input.phone ?? null,
        addressLine1: input.addressLine1 ?? null,
        addressLine2: input.addressLine2 ?? null,
        city: input.city ?? null,
        addressRegion: input.addressRegion ?? null,
        country: input.country ?? "OM",
        billingEmail: input.billingEmail ?? null,
      })
      .where(eq(users.id, ctx.user.id));

    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .then((r) => r[0]);
    if (!user) throw new TRPCError({ code: "NOT_FOUND" });
    return pickProfile(user);
  }),

  listInvoices: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    return db
      .select()
      .from(invoices)
      .where(eq(invoices.userId, ctx.user.id))
      .orderBy(desc(invoices.issuedAt));
  }),

  applyCoupon: authedQuery
    .input(
      z.object({
        code: z.string().min(1).max(64),
        context: z.enum(["new", "renewal"]).default("new"),
        planSlug: z.enum(SUBSCRIPTION_PLANS).optional(),
        amount: z.number().int().positive().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const coupon = await validateCoupon(
        input.code,
        ctx.user.id,
        input.context,
        input.planSlug,
      );
      const baseAmount = input.amount ?? 0;
      const discount = calculateDiscount(baseAmount, coupon);
      return {
        ok: true,
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountApplied: discount,
        message:
          coupon.discountType === "percent"
            ? `خصم ${coupon.discountValue}%`
            : `خصم ${(coupon.discountValue / 1000).toFixed(3)} ر.ع.`,
        note: "سيُطبَّق الخصم عند إتمام الدفع",
      };
    }),

  applyReferralCode: authedQuery
    .input(z.object({ code: z.string().min(1).max(32) }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const me = await db
        .select()
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .then((r) => r[0]);
      if (!me) throw new TRPCError({ code: "NOT_FOUND" });
      if (me.referredByUserId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "سجّلت برمز إحالة مسبقاً",
        });
      }

      const normalized = input.code.trim().toUpperCase();
      const referrer = await db
        .select()
        .from(users)
        .where(eq(users.referralCode, normalized))
        .then((r) => r[0]);

      if (!referrer) {
        throw new TRPCError({ code: "NOT_FOUND", message: "رمز الإحالة غير صالح" });
      }
      if (referrer.id === ctx.user.id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "لا يمكنك استخدام رمزك الخاص",
        });
      }

      await db
        .update(users)
        .set({ referredByUserId: referrer.id })
        .where(eq(users.id, ctx.user.id));

      return { ok: true, referrerName: referrer.name };
    }),

  exportData: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .then((r) => r[0]);
    if (!user) throw new TRPCError({ code: "NOT_FOUND" });
    const owned = await db
      .select()
      .from(trees)
      .where(eq(trees.ownerId, ctx.user.id));
    const treeExports: Array<{
      tree: (typeof owned)[number];
      people: unknown[];
      relationships: unknown[];
      documents: unknown[];
    }> = [];
    for (const tree of owned) {
      const people = await db
        .select()
        .from(persons)
        .where(eq(persons.treeId, tree.id));
      const rels = await db
        .select()
        .from(relationships)
        .where(eq(relationships.treeId, tree.id));
      const documents = await db
        .select()
        .from(personDocuments)
        .where(eq(personDocuments.treeId, tree.id));
      treeExports.push({ tree, people, relationships: rels, documents });
    }
    const memberships = await db
      .select()
      .from(treeMembers)
      .where(eq(treeMembers.userId, ctx.user.id));
    const myInvoices = await db
      .select()
      .from(invoices)
      .where(eq(invoices.userId, ctx.user.id));
    return {
      exportedAt: new Date().toISOString(),
      profile: pickProfile(user),
      memberships,
      invoices: myInvoices,
      trees: treeExports,
    };
  }),

  deleteAccount: authedQuery
    .input(z.object({ confirmEmail: z.string().email() }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const email = (ctx.user.email ?? "").trim().toLowerCase();
      if (!email || email !== input.confirmEmail.trim().toLowerCase()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "اكتب بريد حسابك لتأكيد الحذف",
        });
      }
      const owned = await db
        .select({ id: trees.id })
        .from(trees)
        .where(eq(trees.ownerId, ctx.user.id));
      for (const tree of owned) {
        await db.delete(personDocuments).where(eq(personDocuments.treeId, tree.id));
        await db.delete(personLinks).where(eq(personLinks.treeId, tree.id));
        await db.delete(relationships).where(eq(relationships.treeId, tree.id));
        await db.delete(persons).where(eq(persons.treeId, tree.id));
        await db.delete(treeBranches).where(eq(treeBranches.treeId, tree.id));
        await db.delete(changeLogs).where(eq(changeLogs.treeId, tree.id));
        await db.delete(treeMembers).where(eq(treeMembers.treeId, tree.id));
        await db.delete(trees).where(eq(trees.id, tree.id));
      }
      await db.delete(treeMembers).where(eq(treeMembers.userId, ctx.user.id));
      await incrementSessionVersion(ctx.user.id);
      await db
        .update(users)
        .set({
          name: "حساب محذوف",
          email: null,
          avatar: null,
          phone: null,
          addressLine1: null,
          addressLine2: null,
          city: null,
          billingEmail: null,
          username: null,
          plan: "free",
          planExpiresAt: null,
          isBanned: true,
          banReason: "حذف الحساب بناءً على طلب صاحبه",
          bannedAt: new Date(),
        })
        .where(eq(users.id, ctx.user.id));
      return { ok: true };
    }),
});
