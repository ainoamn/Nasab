import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "./connection";
import {
  changeLogs,
  personDocuments,
  personLinks,
  persons,
  relationships,
  treeBranches,
  type Person,
} from "@db/tables";
import {
  buildDuplicateKeepMap,
  fillEmptyFields,
  relationshipDedupeKey,
  remapPersonId,
} from "../lib/merge-duplicates";

const FILL_KEYS = [
  "kunya",
  "laqab",
  "clan",
  "birthDay",
  "birthMonth",
  "birthPlace",
  "deathDay",
  "deathMonth",
  "deathYear",
  "deathPlace",
  "photoUrl",
  "notes",
  "twinGroupId",
  "branchId",
] as const;

export async function mergeTreeDuplicates(treeId: number): Promise<{
  removed: number;
  kept: number;
}> {
  const db = getDb();
  const rows = (await db
    .select()
    .from(persons)
    .where(and(eq(persons.treeId, treeId)))) as Person[];
  const active = rows.filter((row) => !row.deletedAt);
  const { keepIds, dropToKeep } = buildDuplicateKeepMap(active);
  if (dropToKeep.size === 0) {
    return { removed: 0, kept: active.length };
  }

  const dropIds = [...dropToKeep.keys()];
  const keepRows = new Map(
    active.filter((row) => keepIds.has(row.id)).map((row) => [row.id, row]),
  );

  for (const drop of active.filter((row) => dropToKeep.has(row.id))) {
    const keepId = dropToKeep.get(drop.id);
    if (!keepId) continue;
    const keep = keepRows.get(keepId);
    if (!keep) continue;
    const patch = fillEmptyFields(keep, drop, [...FILL_KEYS]);
    if (Object.keys(patch).length === 0) continue;
    await db
      .update(persons)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(persons.id, keepId), eq(persons.treeId, treeId)));
    keepRows.set(keepId, { ...keep, ...patch });
  }

  const rels = await db
    .select()
    .from(relationships)
    .where(eq(relationships.treeId, treeId));
  const seen = new Set<string>();
  for (const rel of rels) {
    const fromPersonId = remapPersonId(rel.fromPersonId, dropToKeep);
    const toPersonId = remapPersonId(rel.toPersonId, dropToKeep);
    if (fromPersonId === toPersonId) {
      await db.delete(relationships).where(eq(relationships.id, rel.id));
      continue;
    }
    const key = relationshipDedupeKey(fromPersonId, toPersonId, rel.type);
    if (seen.has(key)) {
      await db.delete(relationships).where(eq(relationships.id, rel.id));
      continue;
    }
    seen.add(key);
    if (fromPersonId !== rel.fromPersonId || toPersonId !== rel.toPersonId) {
      await db
        .update(relationships)
        .set({ fromPersonId, toPersonId })
        .where(eq(relationships.id, rel.id));
    }
  }

  const localLinks = await db
    .select()
    .from(personLinks)
    .where(eq(personLinks.treeId, treeId));
  const localSeen = new Set(
    localLinks
      .filter((link) => !dropToKeep.has(link.localPersonId))
      .map(
        (link) =>
          `${link.localPersonId}:${link.remoteTreeId}:${link.remotePersonId}:${link.linkType}`,
      ),
  );
  for (const link of localLinks) {
    const localPersonId = remapPersonId(link.localPersonId, dropToKeep);
    if (localPersonId === link.localPersonId) continue;
    const key = `${localPersonId}:${link.remoteTreeId}:${link.remotePersonId}:${link.linkType}`;
    if (localSeen.has(key)) {
      await db.delete(personLinks).where(eq(personLinks.id, link.id));
      continue;
    }
    localSeen.add(key);
    await db
      .update(personLinks)
      .set({ localPersonId })
      .where(eq(personLinks.id, link.id));
  }

  const remoteLinks = await db
    .select()
    .from(personLinks)
    .where(eq(personLinks.remoteTreeId, treeId));
  const remoteSeen = new Set(
    remoteLinks
      .filter((link) => !dropToKeep.has(link.remotePersonId))
      .map(
        (link) =>
          `${link.treeId}:${link.localPersonId}:${link.remotePersonId}:${link.linkType}`,
      ),
  );
  for (const link of remoteLinks) {
    const remotePersonId = remapPersonId(link.remotePersonId, dropToKeep);
    if (remotePersonId === link.remotePersonId) continue;
    const key = `${link.treeId}:${link.localPersonId}:${remotePersonId}:${link.linkType}`;
    if (remoteSeen.has(key)) {
      await db.delete(personLinks).where(eq(personLinks.id, link.id));
      continue;
    }
    remoteSeen.add(key);
    await db
      .update(personLinks)
      .set({ remotePersonId })
      .where(eq(personLinks.id, link.id));
  }

  const docs = await db
    .select()
    .from(personDocuments)
    .where(eq(personDocuments.treeId, treeId));
  for (const doc of docs) {
    if (!doc.personId) continue;
    const personId = remapPersonId(doc.personId, dropToKeep);
    if (personId === doc.personId) continue;
    await db
      .update(personDocuments)
      .set({ personId, updatedAt: new Date() })
      .where(eq(personDocuments.id, doc.id));
  }

  const branches = await db
    .select()
    .from(treeBranches)
    .where(eq(treeBranches.treeId, treeId));
  for (const branch of branches) {
    const rootPersonId = remapPersonId(branch.rootPersonId, dropToKeep);
    if (rootPersonId === branch.rootPersonId) continue;
    await db
      .update(treeBranches)
      .set({ rootPersonId })
      .where(eq(treeBranches.id, branch.id));
  }

  const logs = await db
    .select({ id: changeLogs.id, personId: changeLogs.personId })
    .from(changeLogs)
    .where(
      and(eq(changeLogs.treeId, treeId), inArray(changeLogs.personId, dropIds)),
    );
  for (const log of logs) {
    if (!log.personId) continue;
    await db
      .update(changeLogs)
      .set({ personId: remapPersonId(log.personId, dropToKeep) })
      .where(eq(changeLogs.id, log.id));
  }

  await db
    .update(persons)
    .set({ deletedAt: new Date() })
    .where(and(eq(persons.treeId, treeId), inArray(persons.id, dropIds)));

  return { removed: dropIds.length, kept: keepIds.size };
}
