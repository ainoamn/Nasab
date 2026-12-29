import { describe, expect, it } from "vitest";

function effectivePlan(
  plan: string,
  planExpiresAt: Date | null,
  now = Date.now(),
) {
  const expired =
    Boolean(planExpiresAt) &&
    planExpiresAt!.getTime() <= now &&
    plan !== "free";
  return expired ? "free" : plan;
}

describe("plan expiry rule", () => {
  it("downgrades an expired paid plan to free", () => {
    expect(
      effectivePlan("plus", new Date(Date.now() - 1000)),
    ).toBe("free");
  });

  it("keeps an unexpired paid plan", () => {
    expect(
      effectivePlan("print", new Date(Date.now() + 86_400_000)),
    ).toBe("print");
  });
});
