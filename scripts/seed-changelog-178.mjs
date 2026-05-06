/**
 * Seed changelog entries for versions 1.8.0 – 1.8.5 (everything since v1.7.2).
 * Run once: node scripts/seed-changelog-178.mjs
 */
import { createConnection } from "mysql2/promise";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL env var not set");
  process.exit(1);
}

const nowDate = new Date();
const now = nowDate.toISOString().slice(0, 19).replace('T', ' ');

const entries = [
  {
    version: "1.8.0",
    title: "Cached Results — No Credits Used",
    body: `## Instant Results for Popular Prompts

When you run a prompt that has already been tested recently by the community, results are returned instantly from cache — and **no credits are deducted**.

- A green **"Cached — no credits used ✓"** badge appears in the results header when a cached result is served.
- Cache is keyed on prompt text + selected models, and expires after 7 days.
- Your own new prompts are still run fresh and contribute to the shared cache for others.`,
    category: "feature",
    isPublished: 1,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    version: "1.8.1",
    title: "Achievement Milestones",
    body: `## Celebrate Your Progress

You now earn achievement toasts as you hit usage milestones:

- **1 query** — Welcome to AICompare!
- **5 queries** — Getting started
- **10 queries** — Regular user
- **25 queries** — Power user
- **50 queries** — Super user
- **100 queries** — AICompare champion

Toasts appear automatically when you cross each threshold.`,
    category: "improvement",
    isPublished: 1,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    version: "1.8.2",
    title: "Persona Landing Pages",
    body: `## AICompare, Tailored for Your Role

We've launched 10 persona-specific landing pages so you can see exactly how AICompare helps your profession:

- **/for/developers** — Code review, debugging, architecture decisions
- **/for/teachers** — Lesson plans, quiz generation, student feedback
- **/for/lawyers** — Contract review, legal research, brief drafting
- **/for/doctors** — Clinical summaries, patient education, research
- **/for/marketers** — Copy writing, campaign ideas, audience analysis
- **/for/writers** — Story development, editing, style comparison
- **/for/students** — Essay help, study guides, concept explanations
- **/for/researchers** — Literature review, hypothesis testing, data analysis
- **/for/entrepreneurs** — Business plans, pitch decks, market research
- **/for/hr** — Job descriptions, interview questions, policy drafting

Each page includes use-case examples and a tailored onboarding flow.`,
    category: "feature",
    isPublished: 1,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    version: "1.8.3",
    title: "Marketplace: For You Feed with Feedback",
    body: `## Personalized Prompt Recommendations

The Marketplace now includes a **For You** section that surfaces prompts matched to your persona and interests.

**Feedback controls on every card:**
- 👍 **Like** — Boosts similar prompts in your feed; card turns green with a "Liked" badge.
- 👎 **Dislike** — Hides this prompt and reduces similar ones in future recommendations.
- ✕ **Dismiss** — Removes the card from your current feed without a strong signal.

After 3 feedback actions the feed auto-refreshes with better recommendations. An "All caught up" state appears when you've reviewed everything, with a manual Refresh button.`,
    category: "feature",
    isPublished: 1,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    version: "1.8.4",
    title: "For You: Why This? + Preferences Tab",
    body: `## More Transparency and Control Over Your Feed

**"Why this?" popover** — Every For You card now has an info icon that explains why that prompt was recommended (persona match, liked category boost, or trending in your field).

**Onboarding tooltip** — First-time visitors to the Marketplace see a one-time tip explaining how to use thumbs-up/down to train their feed.

**Preferences tab in Settings** — A new Preferences section shows:
- Your active persona
- Liked, disliked, and dismissed prompt counts
- A **Reset Preferences** button to start fresh with a clean feed.`,
    category: "improvement",
    isPublished: 1,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    version: "1.8.5",
    title: "Bug Fixes",
    body: `## Bug Fixes

- **Shared & history result pages** — The original prompt text now appears at the top of the page when viewing a result via a shared link or from your history. The Share to X tweet also now includes the correct prompt text.
- **Metrics tab** — Models that were not selected for a query (showing 0/0 tokens) are no longer displayed in the Metrics tab, keeping the view clean and relevant.
- **Onboarding step 3** — The example prompt cards on the third step of the welcome flow no longer appear as empty boxes when accessed before logging in.`,
    category: "bugfix",
    isPublished: 1,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  },
];

const conn = await createConnection(DATABASE_URL);

for (const entry of entries) {
  const [existing] = await conn.query(
    "SELECT id FROM changelog WHERE version = ?",
    [entry.version]
  );
  if (existing.length > 0) {
    console.log(`⏭  Skipping v${entry.version} — already exists (id ${existing[0].id})`);
    continue;
  }
  await conn.query(
    `INSERT INTO changelog (version, title, body, category, isPublished, publishedAt, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.version,
      entry.title,
      entry.body,
      entry.category,
      entry.isPublished,
      entry.publishedAt,
      entry.createdAt,
      entry.updatedAt,
    ]
  );
  console.log(`✅ Inserted v${entry.version}: ${entry.title}`);
}

await conn.end();
console.log("Done.");
