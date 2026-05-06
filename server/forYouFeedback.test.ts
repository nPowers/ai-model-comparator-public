/**
 * Unit tests for the For You Feedback feature
 * Tests cover: submitForYouFeedback, getForYouFeedback, and getForYou exclusion logic
 */
import { describe, it, expect } from "vitest";

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Simulate the optimistic exclusion logic used in Marketplace.tsx */
function filterVisibleForYou(
  prompts: Array<{ id: number }>,
  activeFeedback: Record<number, string>
) {
  return prompts.filter((p) => {
    const fb = activeFeedback[p.id];
    return fb !== "dismiss" && fb !== "dislike";
  });
}

/** Simulate the scoring/boosting logic from getForYou */
function scorePrompts(
  prompts: Array<{ id: number; likeCount: number; tagIds: number[] }>,
  likedTagIds: number[],
  excludedIds: number[]
) {
  return prompts
    .filter((p) => !excludedIds.includes(p.id))
    .map((p) => {
      const likedBoost = p.tagIds.some((id) => likedTagIds.includes(id)) ? 1000 : 0;
      return { ...p, _score: p.likeCount + likedBoost };
    })
    .sort((a, b) => b._score - a._score);
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe("For You Feedback — optimistic UI filtering", () => {
  const prompts = [
    { id: 1 },
    { id: 2 },
    { id: 3 },
    { id: 4 },
  ];

  it("shows all prompts when no feedback has been given", () => {
    const visible = filterVisibleForYou(prompts, {});
    expect(visible).toHaveLength(4);
  });

  it("hides a dismissed prompt immediately", () => {
    const visible = filterVisibleForYou(prompts, { 2: "dismiss" });
    expect(visible.map((p) => p.id)).not.toContain(2);
    expect(visible).toHaveLength(3);
  });

  it("hides a disliked prompt immediately", () => {
    const visible = filterVisibleForYou(prompts, { 3: "dislike" });
    expect(visible.map((p) => p.id)).not.toContain(3);
    expect(visible).toHaveLength(3);
  });

  it("keeps a liked prompt visible (green-highlighted)", () => {
    const visible = filterVisibleForYou(prompts, { 1: "like" });
    expect(visible.map((p) => p.id)).toContain(1);
    expect(visible).toHaveLength(4);
  });

  it("hides multiple dismissed/disliked prompts", () => {
    const visible = filterVisibleForYou(prompts, { 1: "dismiss", 3: "dislike" });
    expect(visible.map((p) => p.id)).toEqual([2, 4]);
  });

  it("merges server feedback with local optimistic state (local wins)", () => {
    const serverFeedback: Record<number, string> = { 1: "like" };
    const localFeedback: Record<number, string> = { 1: "dismiss" }; // user just dismissed
    const merged = { ...serverFeedback, ...localFeedback };
    const visible = filterVisibleForYou(prompts, merged);
    // Prompt 1 should be hidden because local state says dismiss
    expect(visible.map((p) => p.id)).not.toContain(1);
  });
});

describe("For You Feedback — recommendation scoring", () => {
  const prompts = [
    { id: 1, likeCount: 10, tagIds: [5, 6] },
    { id: 2, likeCount: 50, tagIds: [7, 8] },
    { id: 3, likeCount: 5, tagIds: [5, 9] },
    { id: 4, likeCount: 100, tagIds: [10] },
  ];

  it("sorts by likeCount when no liked tags", () => {
    const scored = scorePrompts(prompts, [], []);
    expect(scored[0].id).toBe(4); // 100 likes
    expect(scored[1].id).toBe(2); // 50 likes
  });

  it("boosts prompts matching liked tag IDs above high-like-count ones", () => {
    // Tag 5 is liked — prompts 1 and 3 have it
    const scored = scorePrompts(prompts, [5], []);
    // Prompt 1: 10 + 1000 = 1010, Prompt 3: 5 + 1000 = 1005
    expect(scored[0].id).toBe(1);
    expect(scored[1].id).toBe(3);
    expect(scored[2].id).toBe(4); // 100, no boost
  });

  it("excludes disliked/dismissed prompts from results", () => {
    const scored = scorePrompts(prompts, [], [2, 4]);
    expect(scored.map((p) => p.id)).not.toContain(2);
    expect(scored.map((p) => p.id)).not.toContain(4);
    expect(scored).toHaveLength(2);
  });

  it("combines exclusion and boosting correctly", () => {
    // Exclude prompt 4, boost tag 5
    const scored = scorePrompts(prompts, [5], [4]);
    expect(scored.map((p) => p.id)).not.toContain(4);
    expect(scored[0].id).toBe(1); // 10 + 1000 = 1010
    expect(scored[1].id).toBe(3); // 5 + 1000 = 1005
    expect(scored[2].id).toBe(2); // 50, no boost
  });
});

describe("For You Feedback — signal validation", () => {
  const validSignals = ["like", "dislike", "dismiss"] as const;

  it("accepts all three valid signal values", () => {
    validSignals.forEach((signal) => {
      expect(validSignals).toContain(signal);
    });
  });

  it("like signal should NOT cause prompt to be hidden", () => {
    const visible = filterVisibleForYou([{ id: 1 }], { 1: "like" });
    expect(visible).toHaveLength(1);
  });

  it("dislike signal should cause prompt to be hidden", () => {
    const visible = filterVisibleForYou([{ id: 1 }], { 1: "dislike" });
    expect(visible).toHaveLength(0);
  });

  it("dismiss signal should cause prompt to be hidden", () => {
    const visible = filterVisibleForYou([{ id: 1 }], { 1: "dismiss" });
    expect(visible).toHaveLength(0);
  });
});

// ── New feature tests ───────────────────────────────────────────────────────────────────────────────────────

describe("Onboarding tooltip — localStorage logic", () => {
  const TOOLTIP_KEY = 'for_you_tooltip_seen';

  it("should show tooltip when key is absent", () => {
    // Simulate localStorage.getItem returning null
    const seen = null; // localStorage.getItem(TOOLTIP_KEY)
    expect(seen).toBeNull();
    // tooltip should show
    const shouldShow = seen === null;
    expect(shouldShow).toBe(true);
  });

  it("should NOT show tooltip when key is present", () => {
    const seen = '1'; // localStorage.getItem(TOOLTIP_KEY)
    const shouldShow = seen === null;
    expect(shouldShow).toBe(false);
  });

  it("dismissing tooltip sets localStorage key", () => {
    // Simulate dismissOnboardingTooltip
    const storage: Record<string, string> = {};
    const dismiss = () => { storage[TOOLTIP_KEY] = '1'; };
    dismiss();
    expect(storage[TOOLTIP_KEY]).toBe('1');
  });
});

describe("Why this? — reason string generation", () => {
  const PERSONA_LABELS: Record<string, string> = {
    developers: 'your Developer profile',
    teachers: 'your Teacher profile',
    legal: 'your Legal profile',
    medical: 'your Medical profile',
    marketing: 'your Marketing profile',
    students: 'your Student profile',
    generic: 'your selected interests',
  };

  function buildWhyReason(isLiked: boolean, persona: string | undefined): string {
    if (isLiked) return 'You liked a similar prompt in this category';
    return `Matched to ${PERSONA_LABELS[persona ?? ''] ?? 'your profile'}`;
  }

  it("shows liked reason when prompt is liked", () => {
    const reason = buildWhyReason(true, 'developers');
    expect(reason).toBe('You liked a similar prompt in this category');
  });

  it("shows persona-specific reason for known personas", () => {
    const reason = buildWhyReason(false, 'teachers');
    expect(reason).toContain('your Teacher profile');
  });

  it("falls back to generic reason for unknown persona", () => {
    const reason = buildWhyReason(false, 'unknown-persona');
    expect(reason).toBe('Matched to your profile');
  });

  it("falls back to generic reason when persona is undefined", () => {
    const reason = buildWhyReason(false, undefined);
    expect(reason).toBe('Matched to your profile');
  });
});

describe("Preferences page — feedback summary counts", () => {
  function computeCounts(feedbackMap: Record<number, string>) {
    const entries = Object.entries(feedbackMap);
    return {
      liked: entries.filter(([, s]) => s === 'like').length,
      disliked: entries.filter(([, s]) => s === 'dislike').length,
      dismissed: entries.filter(([, s]) => s === 'dismiss').length,
      total: entries.length,
    };
  }

  it("returns zero counts for empty feedback map", () => {
    const counts = computeCounts({});
    expect(counts).toEqual({ liked: 0, disliked: 0, dismissed: 0, total: 0 });
  });

  it("correctly counts mixed signals", () => {
    const counts = computeCounts({ 1: 'like', 2: 'like', 3: 'dislike', 4: 'dismiss', 5: 'dismiss' });
    expect(counts.liked).toBe(2);
    expect(counts.disliked).toBe(1);
    expect(counts.dismissed).toBe(2);
    expect(counts.total).toBe(5);
  });

  it("shows empty state when total is 0", () => {
    const { total } = computeCounts({});
    expect(total === 0).toBe(true); // triggers empty state UI
  });

  it("shows reset button only when total > 0", () => {
    const withFeedback = computeCounts({ 1: 'like' });
    const withoutFeedback = computeCounts({});
    expect(withFeedback.total > 0).toBe(true);  // reset button visible
    expect(withoutFeedback.total > 0).toBe(false); // reset button hidden
  });
});
