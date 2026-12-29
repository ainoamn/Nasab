import { personImportFingerprint } from "./gedcom-merge";

export type MergePerson = {
  id: number;
  givenName: string;
  fatherName?: string | null;
  gender: string;
  birthYear?: number | null;
  birthPlace?: string | null;
};

export function buildDuplicateKeepMap(rows: MergePerson[]): {
  keepIds: Set<number>;
  dropToKeep: Map<number, number>;
} {
  const sorted = [...rows].sort((a, b) => a.id - b.id);
  const keep = new Map<string, number>();
  const dropToKeep = new Map<number, number>();
  for (const person of sorted) {
    const fingerprint = personImportFingerprint(person);
    const keptId = keep.get(fingerprint);
    if (keptId) dropToKeep.set(person.id, keptId);
    else keep.set(fingerprint, person.id);
  }
  return { keepIds: new Set(keep.values()), dropToKeep };
}

export function remapPersonId(
  id: number,
  dropToKeep: Map<number, number>,
): number {
  return dropToKeep.get(id) ?? id;
}

export function relationshipDedupeKey(
  fromPersonId: number,
  toPersonId: number,
  type: string,
): string {
  if (type === "spouse") {
    return `s:${[fromPersonId, toPersonId].sort((a, b) => a - b).join("-")}`;
  }
  return `p:${fromPersonId}-${toPersonId}`;
}

export function isBlank(value: unknown): boolean {
  return value == null || value === "";
}

export function fillEmptyFields<T extends Record<string, unknown>>(
  keep: T,
  drop: T,
  keys: Array<keyof T>,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of keys) {
    if (isBlank(keep[key]) && !isBlank(drop[key])) {
      patch[key] = drop[key];
    }
  }
  return patch;
}
