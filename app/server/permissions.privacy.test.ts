import { describe, expect, it } from "vitest";
import {
  canEditPerson,
  filterChangeLogsForViewer,
  filterPersonsForMember,
  filterRelationshipsForPeople,
  sanitizeMemberTreeData,
} from "./permissions";
import type { Person, PersonLink, Relationship } from "@db/tables";

function person(partial: Partial<Person> & Pick<Person, "id">): Person {
  return {
    treeId: 1,
    givenName: "فرد",
    fatherName: null,
    kunya: null,
    laqab: null,
    clan: null,
    gender: "male",
    birthDay: null,
    birthMonth: null,
    birthYear: null,
    birthPlace: null,
    deathDay: null,
    deathMonth: null,
    deathYear: null,
    deathPlace: null,
    isLiving: true,
    privacy: "family",
    photoUrl: null,
    notes: null,
    twinGroupId: null,
    branchId: null,
    createdById: 10,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...partial,
  };
}

describe("member privacy", () => {
  it("hides another member's private person", () => {
    const people = [
      person({ id: 1, privacy: "family", createdById: 10 }),
      person({ id: 2, privacy: "private", createdById: 99 }),
    ];
    const visible = filterPersonsForMember(people, "editor", 10);
    expect(visible.map((p) => p.id)).toEqual([1]);
  });

  it("lets the creator edit their private person and blocks other editors", () => {
    const secret = person({ id: 2, privacy: "private", createdById: 10 });
    expect(canEditPerson(secret, "editor", 10)).toBe(true);
    expect(canEditPerson(secret, "editor", 11)).toBe(false);
    expect(canEditPerson(secret, "admin", 11)).toBe(true);
  });

  it("drops relationships and remote links that touch hidden people", () => {
    const data = {
      people: [
        person({ id: 1, privacy: "family" }),
        person({ id: 2, privacy: "private", createdById: 99 }),
      ],
      rels: [
        {
          id: 1,
          treeId: 1,
          fromPersonId: 1,
          toPersonId: 2,
          type: "parent",
          marriageDay: null,
          marriageMonth: null,
          marriageYear: null,
          divorceDay: null,
          divorceMonth: null,
          divorceYear: null,
          createdAt: new Date(),
        } as Relationship,
      ],
      branches: [],
      personLinks: [
        {
          id: 5,
          treeId: 1,
          localPersonId: 2,
          remoteTreeId: 9,
          remotePersonId: 8,
          linkType: "spouse",
          createdAt: new Date(),
        } as PersonLink,
      ],
      remotePeople: [
        {
          ...person({ id: 8, treeId: 9 }),
          linkId: 5,
          forPersonId: 2,
        },
      ],
    };
    const sanitized = sanitizeMemberTreeData(data, "viewer", 10);
    expect(sanitized.people.map((p) => p.id)).toEqual([1]);
    expect(sanitized.rels).toEqual([]);
    expect(sanitized.personLinks).toEqual([]);
    expect(sanitized.remotePeople).toEqual([]);
    expect(filterRelationshipsForPeople(data.rels, new Set([1]))).toEqual([]);
  });

  it("hides change-log rows for people the member cannot view", () => {
    const logs = [
      { id: 1, personId: 1 },
      { id: 2, personId: 2 },
      { id: 3, personId: null },
    ];
    expect(filterChangeLogsForViewer(logs, new Set([1]), false)).toEqual([
      { id: 1, personId: 1 },
      { id: 3, personId: null },
    ]);
    expect(filterChangeLogsForViewer(logs, new Set([1]), true)).toEqual(logs);
  });
});
