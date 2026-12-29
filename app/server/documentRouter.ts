import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { personDocuments, persons } from "@db/tables";
import { insertReturningId } from "./queries/insert-id";
import {
  canViewPerson,
  logChange,
  requireTreeRole,
  roleAtLeast,
} from "./permissions";
import { PERSON_PRIVACY } from "@contracts/constants";

function canViewDocument(
  doc: { privacy: string; createdById: number },
  role: string,
  userId: number,
) {
  if (roleAtLeast(role as "viewer", "admin")) return true;
  if (doc.privacy === "private") return doc.createdById === userId;
  return true;
}

export const documentRouter = createRouter({
  list: authedQuery
    .input(
      z.object({
        treeId: z.number().int().positive(),
        personId: z.number().int().positive().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const role = await requireTreeRole(ctx.user.id, input.treeId, "viewer");
      const db = getDb();
      const rows = await db
        .select()
        .from(personDocuments)
        .where(eq(personDocuments.treeId, input.treeId))
        .orderBy(desc(personDocuments.createdAt));
      const filtered: Array<typeof rows[number]> = [];
      for (const doc of rows) {
        if (input.personId && doc.personId !== input.personId) continue;
        if (!canViewDocument(doc, role, ctx.user.id)) continue;
        if (doc.personId) {
          const person = await db.query.persons.findFirst({
            where: and(
              eq(persons.id, doc.personId),
              eq(persons.treeId, input.treeId),
            ),
          });
          if (!person || !canViewPerson(person, role, ctx.user.id)) continue;
        }
        filtered.push(doc);
      }
      return filtered;
    }),

  create: authedQuery
    .input(
      z.object({
        treeId: z.number().int().positive(),
        personId: z.number().int().positive().nullish(),
        title: z.string().min(1).max(255),
        notes: z.string().max(5000).nullish(),
        privacy: z.enum(PERSON_PRIVACY).default("family"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireTreeRole(ctx.user.id, input.treeId, "editor");
      const id = await insertReturningId(personDocuments, {
        treeId: input.treeId,
        personId: input.personId ?? null,
        createdById: ctx.user.id,
        title: input.title,
        notes: input.notes ?? null,
        privacy: input.privacy,
      });
      await logChange({
        treeId: input.treeId,
        userId: ctx.user.id,
        personId: input.personId ?? undefined,
        action: "create_document",
        details: `أضاف وثيقة "${input.title}"`,
      });
      return { id };
    }),

  remove: authedQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        treeId: z.number().int().positive(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const role = await requireTreeRole(ctx.user.id, input.treeId, "editor");
      const db = getDb();
      const doc = await db.query.personDocuments.findFirst({
        where: and(
          eq(personDocuments.id, input.id),
          eq(personDocuments.treeId, input.treeId),
        ),
      });
      if (!doc) throw new TRPCError({ code: "NOT_FOUND" });
      if (
        !roleAtLeast(role, "admin") &&
        doc.createdById !== ctx.user.id
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "لا يمكنك حذف وثيقة غيرك",
        });
      }
      await db
        .delete(personDocuments)
        .where(eq(personDocuments.id, input.id));
      await logChange({
        treeId: input.treeId,
        userId: ctx.user.id,
        personId: doc.personId ?? undefined,
        action: "delete_document",
        details: `حذف وثيقة "${doc.title}"`,
      });
      return { ok: true };
    }),
});
