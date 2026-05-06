import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(role: AuthenticatedUser["role"] = "user"): TrpcContext {
  const user: AuthenticatedUser = {
    id: 999,
    openId: "test-user-share",
    email: "share-test@example.com",
    name: "Share Test User",
    loginMethod: "manus",
    role,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  return {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

describe("profiles.shareQuery", () => {
  it("throws NOT_FOUND when query does not exist (authenticated user)", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // queryId 0 should never exist in the database
    await expect(
      caller.profiles.shareQuery({ queryId: 0 })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("rate limit — trial tier", () => {
  it("trial tier monthly limit is 25", async () => {
    const { RATE_LIMITS } = await import("./rateLimit");
    expect(RATE_LIMITS.trial).toBe(25);
  });

  it("pro tier monthly limit is 1000", async () => {
    const { RATE_LIMITS } = await import("./rateLimit");
    expect(RATE_LIMITS.pro).toBe(1000);
  });

  it("mega tier is unlimited (-1)", async () => {
    const { RATE_LIMITS } = await import("./rateLimit");
    expect(RATE_LIMITS.mega).toBe(-1);
  });
});
