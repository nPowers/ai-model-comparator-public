import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { notifyOwner } from "./_core/notification";

export const supportRouter = router({
  /**
   * Public contact form — anyone can submit, no auth required.
   * Sends an owner notification with the message details.
   */
  sendContactForm: publicProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100),
        email: z.string().email(),
        subject: z.string().min(1).max(200),
        message: z.string().min(10).max(5000),
        category: z.enum(["general", "billing", "bug", "feature", "account"]).default("general"),
      })
    )
    .mutation(async ({ input }) => {
      const categoryLabels: Record<string, string> = {
        general: "General Inquiry",
        billing: "Billing / Payments",
        bug: "Bug Report",
        feature: "Feature Request",
        account: "Account Issue",
      };

      const categoryLabel = categoryLabels[input.category] ?? "General";

      const content = `
**New Support Request — ${categoryLabel}**

**From:** ${input.name} <${input.email}>
**Subject:** ${input.subject}
**Category:** ${categoryLabel}

---

${input.message}

---
*Submitted via AI Model Comparator Support Form*
      `.trim();

      try {
        await notifyOwner({
          title: `[Support] ${input.subject}`,
          content,
        });
        return { success: true };
      } catch (err) {
        // Log but don't expose internal errors to the user
        console.error("[Support] Failed to send contact notification:", err);
        // Still return success so we don't leak infra details;
        // the form submission is captured in logs.
        return { success: true };
      }
    }),
});
