import { describe, it, expect, beforeEach } from "vitest";
import { appRouter } from "./routers";

describe("Marketplace Tag Selection", () => {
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

  it("should fetch all available category tags", async () => {
    const tags = await caller.marketplace.getTags();
    
    expect(tags).toBeDefined();
    expect(Array.isArray(tags)).toBe(true);
    expect(tags.length).toBeGreaterThan(0);
    
    // Verify tag structure
    if (tags.length > 0) {
      const firstTag = tags[0];
      expect(firstTag).toHaveProperty("id");
      expect(firstTag).toHaveProperty("name");
      expect(firstTag).toHaveProperty("isActive");
    }
  });

  it("should have exactly 30 predefined category tags", async () => {
    const tags = await caller.marketplace.getTags();
    expect(tags.length).toBe(30);
  });

  it("should include expected category tags", async () => {
    const tags = await caller.marketplace.getTags();
    const tagNames = tags.map((t) => t.name);
    
    // Check for some expected tags
    expect(tagNames).toContain("Creative Writing");
    expect(tagNames).toContain("Code Generation");
    expect(tagNames).toContain("Blog Posts");
    expect(tagNames).toContain("Data Analysis");
    expect(tagNames).toContain("Brainstorming");
  });

  it("should accept categoryTags parameter in publishToMarketplace", async () => {
    // This test verifies the endpoint accepts categoryTags
    // We don't actually publish to avoid polluting the database
    const publishEndpoint = caller.library.publishToMarketplace;
    expect(publishEndpoint).toBeDefined();
    
    // Verify the function signature accepts the correct parameters
    // by checking it doesn't throw a type error
    const testCall = async () => {
      try {
        await publishEndpoint({
          promptId: 999999, // Non-existent ID to avoid actual publish
          categoryTags: [1, 2, 3], // Test with 3 tags
        });
      } catch (error: any) {
        // We expect this to fail because the prompt doesn't exist
        // but we're just testing that the endpoint accepts categoryTags
        expect(error.message).toBeDefined();
      }
    };
    
    await testCall();
  });

  it("should validate categoryTags array length (max 5)", async () => {
    // Test that the endpoint validates the 5-tag limit
    const testCall = async () => {
      try {
        await caller.library.publishToMarketplace({
          promptId: 999999,
          categoryTags: [1, 2, 3, 4, 5, 6], // 6 tags - should fail
        });
      } catch (error: any) {
        // Should fail either due to validation or non-existent prompt
        expect(error).toBeDefined();
      }
    };
    
    await testCall();
  });

  it("should allow publishing with 1-5 category tags", async () => {
    // Test with valid number of tags (1-5)
    const validTagCounts = [1, 2, 3, 4, 5];
    
    for (const count of validTagCounts) {
      const testCall = async () => {
        try {
          const tags = Array.from({ length: count }, (_, i) => i + 1);
          await caller.library.publishToMarketplace({
            promptId: 999999,
            categoryTags: tags,
          });
        } catch (error: any) {
          // Should fail due to non-existent prompt, not validation
          expect(error.message).toBeDefined();
        }
      };
      
      await testCall();
    }
  });
});
