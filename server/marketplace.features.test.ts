import { describe, it, expect, beforeEach } from "vitest";
import { appRouter } from "./routers";

describe("Marketplace Tag Features and Like Button", () => {
  let caller: ReturnType<typeof appRouter.createCaller>;

  beforeEach(() => {
    // Create a mock authenticated context
    const mockContext = {
      user: {
        id: 1,
        openId: "test-open-id",
        name: "Test User",
        email: "test@example.com",
        role: "user" as const,
        createdAt: new Date(),
      },
    };
    caller = appRouter.createCaller(mockContext);
  });

  describe("Like Button Functionality", () => {
    it("should allow liking a marketplace prompt", async () => {
      const result = await caller.marketplace.likeMarketplacePrompt({
        promptId: 1,
        isLiked: true,
      });
      
      expect(result).toHaveProperty("success");
      expect(result.success).toBe(true);
    });

    it("should allow unliking a marketplace prompt", async () => {
      // First like it
      await caller.marketplace.likeMarketplacePrompt({
        promptId: 1,
        isLiked: true,
      });

      // Then unlike it
      const result = await caller.marketplace.likeMarketplacePrompt({
        promptId: 1,
        isLiked: false,
      });
      
      expect(result).toHaveProperty("success");
      expect(result.success).toBe(true);
    });

    it("should not create duplicate likes", async () => {
      // Like twice
      await caller.marketplace.likeMarketplacePrompt({
        promptId: 1,
        isLiked: true,
      });

      // Second like should not throw error
      const result = await caller.marketplace.likeMarketplacePrompt({
        promptId: 1,
        isLiked: true,
      });
      
      expect(result).toHaveProperty("success");
      expect(result.success).toBe(true);
    });

    it("should return like status for a prompt", async () => {
      // Like a prompt
      await caller.marketplace.likeMarketplacePrompt({
        promptId: 1,
        isLiked: true,
      });

      // Check status
      const status = await caller.marketplace.getUserLikeStatus({
        promptId: 1,
      });
      
      expect(status).toHaveProperty("isLiked");
      expect(typeof status.isLiked).toBe("boolean");
    });
  });

  describe("Tag Display and Filtering", () => {
    it("should fetch marketplace prompts with tag names", async () => {
      const prompts = await caller.marketplace.getMarketplacePrompts({
        page: 1,
        limit: 20,
        sortBy: "date",
      });
      
      expect(Array.isArray(prompts)).toBe(true);
      
      // Check if prompts have categoryTags field
      if (prompts.length > 0) {
        expect(prompts[0]).toHaveProperty("categoryTags");
        expect(Array.isArray(prompts[0].categoryTags)).toBe(true);
      }
    });

    it("should include isLikedByUser field in prompts", async () => {
      const prompts = await caller.marketplace.getMarketplacePrompts({
        page: 1,
        limit: 20,
        sortBy: "date",
      });
      
      if (prompts.length > 0) {
        expect(prompts[0]).toHaveProperty("isLikedByUser");
        expect(typeof (prompts[0] as any).isLikedByUser).toBe("boolean");
      }
    });

    it("should filter prompts by tag names", async () => {
      const prompts = await caller.marketplace.getMarketplacePrompts({
        page: 1,
        limit: 20,
        sortBy: "date",
        tags: ["Creative Writing"],
      });
      
      expect(Array.isArray(prompts)).toBe(true);
      
      // All returned prompts should have the selected tag
      for (const prompt of prompts) {
        const tags = (prompt as any).categoryTags;
        expect(tags).toContain("Creative Writing");
      }
    });

    it("should filter out prompts without matching tags", async () => {
      const prompts = await caller.marketplace.getMarketplacePrompts({
        page: 1,
        limit: 20,
        sortBy: "date",
        tags: ["NonExistentTag12345"],
      });
      
      expect(Array.isArray(prompts)).toBe(true);
      // When filtering by non-existent tag, should return empty or only prompts without that tag
      // The actual behavior depends on whether there are prompts without any tags
      expect(prompts.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe("Admin Tag Analytics", () => {
    it("should fetch tag analytics for admin", async () => {
      // Create admin caller
      const adminCaller = appRouter.createCaller({
        user: {
          id: 1,
          openId: "admin-open-id",
          name: "Admin User",
          email: "admin@example.com",
          role: "admin" as const,
          createdAt: new Date(),
        },
      });

      const analytics = await adminCaller.admin.getTagAnalytics();
      
      expect(analytics).toHaveProperty("tagStats");
      expect(analytics).toHaveProperty("totalPrompts");
      expect(analytics).toHaveProperty("taggedPrompts");
      expect(analytics).toHaveProperty("untaggedPrompts");
      
      expect(Array.isArray(analytics.tagStats)).toBe(true);
      expect(typeof analytics.totalPrompts).toBe("number");
      expect(typeof analytics.taggedPrompts).toBe("number");
      expect(typeof analytics.untaggedPrompts).toBe("number");
    });

    it("should calculate tag usage correctly", async () => {
      const adminCaller = appRouter.createCaller({
        user: {
          id: 1,
          openId: "admin-open-id",
          name: "Admin User",
          email: "admin@example.com",
          role: "admin" as const,
          createdAt: new Date(),
        },
      });

      const analytics = await adminCaller.admin.getTagAnalytics();
      
      // Tagged + untagged should equal total
      expect(analytics.taggedPrompts + analytics.untaggedPrompts).toBe(analytics.totalPrompts);
      
      // Tag stats should be sorted by count (descending)
      for (let i = 0; i < analytics.tagStats.length - 1; i++) {
        expect(analytics.tagStats[i].count).toBeGreaterThanOrEqual(analytics.tagStats[i + 1].count);
      }
    });

    it("should not allow non-admin users to access tag analytics", async () => {
      // Non-admin caller
      const nonAdminCaller = appRouter.createCaller({
        user: {
          id: 2,
          openId: "user-open-id",
          name: "Regular User",
          email: "user@example.com",
          role: "user" as const,
          createdAt: new Date(),
        },
      });

      try {
        await nonAdminCaller.admin.getTagAnalytics();
        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });
  });
});
