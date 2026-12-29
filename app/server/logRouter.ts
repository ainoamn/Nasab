import { z } from "zod";
import { and, desc, eq, isNull } from "drizzle-orm";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { changeLogs, persons, users, type Person } from "@db/tables";
import {
  filterChangeLogsForViewer,
  filterPersonsForMember,
  requireTreeRole,
  roleAtLeast,
} from "./permissions";

export const logRouter = createRouter({
  /** آخر 100 حدث في الشجرة مع أسماء المنفذين */
  list: authedQuery
    .input(z.object({ treeId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = getDb();
      const role = await requireTreeRole(ctx.user.id, input.treeId, "viewer");
      const rows = await db
        .select({
          id: changeLogs.id,
          action: changeLogs.action,
          details: changeLogs.details,
          personId: changeLogs.personId,
          createdAt: changeLogs.createdAt,
          userName: users.name,
        })
        .from(changeLogs)
        .innerJoin(users, eq(changeLogs.userId, users.id))
        .where(eq(changeLogs.treeId, input.treeId))
        .orderBy(desc(changeLogs.createdAt))
        .limit(100);
      if (roleAtLeast(role, "admin")) return rows;
      const people = (await db
        .select()
        .from(persons)
        .where(
          and(eq(persons.treeId, input.treeId), isNull(persons.deletedAt)),
        )) as Person[];
      const visible = new Set(
        filterPersonsForMember(people, role, ctx.user.id).map((p) => p.id),
      );
      return filterChangeLogsForViewer(rows, visible, false);
    }),
});
