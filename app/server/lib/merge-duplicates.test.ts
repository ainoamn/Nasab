import { describe, expect, it } from "vitest";
import {
  buildDuplicateKeepMap,
  fillEmptyFields,
  relationshipDedupeKey,
  remapPersonId,
} from "./merge-duplicates";

describe("duplicate merge helpers", () => {
  it("keeps the oldest matching person and remaps the rest", () => {
    const { keepIds, dropToKeep } = buildDuplicateKeepMap([
      {
        id: 4,
        givenName: "سالم",
        fatherName: "حمد",
        gender: "male",
        birthYear: 1980,
        birthPlace: "مسقط",
      },
      {
        id: 9,
        givenName: "سالم",
        fatherName: "حمد",
        gender: "male",
        birthYear: 1980,
        birthPlace: "مسقط",
      },
      {
        id: 12,
        givenName: "مريم",
        fatherName: "سالم",
        gender: "female",
        birthYear: 2005,
      },
    ]);
    expect([...keepIds]).toEqual([4, 12]);
    expect(dropToKeep.get(9)).toBe(4);
    expect(remapPersonId(9, dropToKeep)).toBe(4);
    expect(remapPersonId(12, dropToKeep)).toBe(12);
  });

  it("treats spouse links as undirected when deduping", () => {
    expect(relationshipDedupeKey(2, 8, "spouse")).toBe(
      relationshipDedupeKey(8, 2, "spouse"),
    );
    expect(relationshipDedupeKey(2, 8, "parent")).not.toBe(
      relationshipDedupeKey(8, 2, "parent"),
    );
  });

  it("fills empty kept fields from the dropped copy", () => {
    expect(
      fillEmptyFields(
        { kunya: null, notes: "", photoUrl: "keep.jpg" },
        { kunya: "أبو سالم", notes: "من النسخة الثانية", photoUrl: "drop.jpg" },
        ["kunya", "notes", "photoUrl"],
      ),
    ).toEqual({ kunya: "أبو سالم", notes: "من النسخة الثانية" });
  });
});
