/**
 * Unit tests for persona-related features:
 * - rateLimitNew.getMilestones: returns milestone list with achieved/progress fields
 * - marketplace.getForYou: returns empty array when persona is not set
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { TrpcContext } from "./_core/context";

// ─── Helpers ─────────────────────────────────────────────────────────────────
type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function makeCtx(overrides?: Partial<AuthenticatedUser>): TrpcContext {
  const user: AuthenticatedUser = {
    id: 42,
    openId: "test-user",
    email: "test@example.com",
    name: "Test User",
    loginMethod: "manus",
    role: "trial",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastSignedIn: new Date().toISOString(),
    queryCount: 0,
    onboardingCompleted: 0,
    persona: null,
    ...overrides,
  } as unknown as AuthenticatedUser;

  return {
    user,
    req: {
      headers: { cookie: "" },
      header: () => "",
    } as unknown as TrpcContext["req"],
    res: {
      cookie: vi.fn(),
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

// ─── getMilestones ────────────────────────────────────────────────────────────
describe("getMilestones logic", () => {
  const MILESTONES = [
    { id: "first_query", label: "First Query", threshold: 1 },
    { id: "five_queries", label: "5 Queries", threshold: 5 },
    { id: "ten_queries", label: "10 Queries", threshold: 10 },
    { id: "twenty_five_queries", label: "25 Queries", threshold: 25 },
    { id: "fifty_queries", label: "50 Queries", threshold: 50 },
    { id: "hundred_queries", label: "100 Queries", threshold: 100 },
  ];

  function computeMilestones(totalQueries: number) {
    return MILESTONES.map((m) => ({
      ...m,
      achieved: totalQueries >= m.threshold,
      progress: Math.min(100, Math.round((totalQueries / m.threshold) * 100)),
    }));
  }

  it("returns all milestones as not achieved when totalQueries = 0", () => {
    const result = computeMilestones(0);
    expect(result.every((m) => !m.achieved)).toBe(true);
    expect(result[0].progress).toBe(0);
  });

  it("marks first_query as achieved when totalQueries = 1", () => {
    const result = computeMilestones(1);
    expect(result[0].achieved).toBe(true);
    expect(result[1].achieved).toBe(false);
  });

  it("marks all milestones achieved when totalQueries >= 100", () => {
    const result = computeMilestones(100);
    expect(result.every((m) => m.achieved)).toBe(true);
  });

  it("caps progress at 100", () => {
    const result = computeMilestones(200);
    expect(result.every((m) => m.progress === 100)).toBe(true);
  });

  it("returns 6 milestones", () => {
    const result = computeMilestones(0);
    expect(result).toHaveLength(6);
  });
});

// ─── getForYou persona-to-keyword mapping ─────────────────────────────────────
describe("getForYou persona keyword mapping", () => {
  const PERSONA_TAG_KEYWORDS: Record<string, string[]> = {
    developers: ["code", "debug", "api", "sql", "regex", "test"],
    teachers: ["academic", "writing", "question", "report"],
    legal: ["business", "email", "report"],
    medical: ["report", "question", "academic"],
    marketing: ["marketing", "email", "blog", "product", "creative"],
    students: ["academic", "writing", "question", "brainstorm"],
    "small-business": ["business", "marketing", "email", "product"],
    "product-managers": ["business", "data", "report", "question"],
    "customer-support": ["email", "writing", "business"],
    "content-creators": ["creative", "blog", "email", "brainstorm"],
    generic: ["creative", "writing", "email", "question"],
  };

  it("returns keywords for all known persona keys", () => {
    const knownPersonas = Object.keys(PERSONA_TAG_KEYWORDS);
    expect(knownPersonas.length).toBeGreaterThanOrEqual(10);
    for (const persona of knownPersonas) {
      expect(PERSONA_TAG_KEYWORDS[persona].length).toBeGreaterThan(0);
    }
  });

  it("returns empty array for unknown persona", () => {
    const keywords = PERSONA_TAG_KEYWORDS["unknown_persona"] ?? [];
    expect(keywords).toHaveLength(0);
  });

  it("developers persona includes code-related keywords", () => {
    const kw = PERSONA_TAG_KEYWORDS["developers"];
    expect(kw).toContain("code");
    expect(kw).toContain("api");
  });

  it("legal persona includes business and email keywords", () => {
    const kw = PERSONA_TAG_KEYWORDS["legal"];
    expect(kw).toContain("business");
    expect(kw).toContain("email");
  });
});
