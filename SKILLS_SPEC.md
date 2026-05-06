# Skills Feature Specification
**Branch:** `feature/skills`  
**Status:** Planning — ready to build  
**Mirrors:** Prompt Library + Marketplace pattern, adapted for AI skills

---

## What Is a "Skill"?

A **skill** is a reusable system-level instruction set — a structured block of text (usually a system prompt, persona, or behavioral directive) that shapes how an AI model responds across an entire session or task type. Unlike a prompt (a single user-facing query), a skill defines the *model's role and behavior* before any user input arrives.

**Examples of skills:**
- `You are a senior TypeScript engineer. Always return typed code with JSDoc comments. Never use `any`.`
- `You are a concise legal summarizer. Respond only with bullet points. Flag ambiguous clauses.`
- `You are a Socratic tutor. Never give direct answers. Ask guiding questions only.`

Skills are used as:
- **System prompts** in ChatGPT, Claude, Gemini, and most API-accessible models
- **Custom instructions** in Claude Projects and Claude Desktop
- **Agent personas** in IDE tools like Cursor, Windsurf, and GitHub Copilot
- **MCP tool definitions** for Claude Desktop and compatible clients

---

## Model Support Matrix

Not all models support skills equally. The `aiModels` table needs a `supportsSkills` flag (tinyint, default 1) and a `skillFormat` field (enum: `system_prompt` | `custom_instructions` | `none`) to drive UI gating.

| Provider | Model | Supports Skills | Format |
|---|---|---|---|
| OpenAI | GPT-4.1, GPT-5, GPT-5 mini | ✅ | system_prompt |
| Anthropic | Claude Opus 4.5, Sonnet 4.5, Haiku 3.5 | ✅ | system_prompt + custom_instructions |
| Google | Gemini 2.5 Pro, 2.5 Flash | ✅ | system_prompt |
| xAI | Grok 3, Grok 3 mini | ✅ | system_prompt |
| Meta | Llama 4 Scout | ✅ | system_prompt |

All current active models support system prompts. The `supportsSkills` flag is a forward-looking guard for future models (e.g., pure completion models without chat format).

---

## Feature Overview

The Skills feature has **four interconnected subsystems**, each mirroring its prompt equivalent:

| Subsystem | Prompt Equivalent | New Skills Version |
|---|---|---|
| **Skill Library** | `/library` (saved prompts) | `/skills` (saved skills) |
| **Skill Marketplace** | `/marketplace` | `/marketplace` (new Skills tab) |
| **Skill Optimizer** | Prompt Rewriter | Skill Optimizer (model-specific rewrite) |
| **Skill Comparator** | Compare page | Skill Compare (test skill across models) |

---

## Subsystem 1 — Skill Library (`/skills`)

The personal library where users store, organize, and manage their skills.

### DB Tables Required

```sql
-- Core skill storage
CREATE TABLE user_skills (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  title VARCHAR(200) NOT NULL,           -- human-readable name, e.g. "TypeScript Engineer"
  skillText TEXT NOT NULL,               -- the actual system prompt / skill body
  targetModel VARCHAR(100),              -- NULL = universal; set = model-specific variant
  isFavorite TINYINT DEFAULT 0,
  isPublic TINYINT DEFAULT 0,            -- true = eligible for marketplace
  categoryTags JSON,                     -- array of tag IDs (reuse promptTags table)
  installInstructions TEXT,              -- how-to-add notes (ChatGPT / Claude / IDE)
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (userId),
  INDEX (isFavorite)
);

-- Results from testing a skill against a model
CREATE TABLE skill_test_results (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userSkillId INT NOT NULL,
  modelName VARCHAR(100) NOT NULL,
  testPrompt TEXT NOT NULL,              -- the user prompt used to test the skill
  responseText TEXT NOT NULL,
  qualityScore INT,                      -- 0-100 AI-rated score
  responseTime INT,                      -- ms
  tokensUsed INT,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (userSkillId)
);
```

### UI — `/skills` Page

**Layout:** Two-column (sidebar filter + card grid), matching Library.

**Cards show:** Title, first 120 chars of skill text, target model badge (or "Universal"), favorite star, tag chips, action buttons.

**Actions per card:**
- **Edit** — inline edit drawer (title, skill text, target model, tags, install notes)
- **Optimize** — opens Skill Optimizer (see Subsystem 3)
- **Test** — opens a quick test panel: enter a sample user prompt, select model(s), run, see response
- **Compare** — opens Skill Comparator (see Subsystem 4)
- **Share to Marketplace** — publishes to marketplace (Pro/Mega only)
- **Copy** — copies skill text to clipboard with a toast
- **Delete** — with confirmation

**Filters:** All / Favorites / Universal / Model-specific / Tag

---

## Subsystem 2 — Marketplace Skills Tab

Add a **"Skills" tab** alongside the existing "Prompts" tab on `/marketplace`. The tab shows community-shared skills with the same like/bookmark/view/copy-to-library mechanics as prompts.

### DB Tables Required

```sql
CREATE TABLE marketplace_skills (
  id INT AUTO_INCREMENT PRIMARY KEY,
  originalSkillId INT NOT NULL,          -- reference to user_skills
  userId INT NOT NULL,
  authorName VARCHAR(100) NOT NULL,      -- "Firstname L." format
  title VARCHAR(200) NOT NULL,
  skillText TEXT NOT NULL,
  targetModel VARCHAR(100),              -- NULL = universal
  categoryTags JSON,
  installInstructions TEXT,
  likeCount INT DEFAULT 0,
  viewCount INT DEFAULT 0,
  publishedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (userId),
  INDEX (likeCount),
  INDEX (viewCount)
);

CREATE TABLE skill_likes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  marketplaceSkillId INT NOT NULL,
  likedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE INDEX (userId, marketplaceSkillId)
);

CREATE TABLE skill_bookmarks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  marketplaceSkillId INT NOT NULL,
  bookmarkedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (userId),
  INDEX (marketplaceSkillId)
);
```

### UI — Marketplace Skills Tab

**Card shows:** Title, author, target model badge, first 100 chars of skill text (blurred for guests), like count, view count, bookmark icon.

**Detail dialog (logged-in users):**
- Full skill text in a code-style block
- Target model badge + "Works with: [model list]" if universal
- **Install Instructions** section (see Subsystem 5)
- Like / Bookmark / Copy to My Library buttons
- Test Results section (if the author ran a comparison)

**Guest gate:** Same pattern as prompt gate — show title + blurred preview + "Sign in to view full skill" CTA.

---

## Subsystem 3 — Skill Optimizer

The optimizer rewrites a skill for a **specific target model**, using that model's known quirks, token efficiency patterns, and formatting preferences. This is the primary differentiator from the prompt rewriter.

### How It Differs From Prompt Rewriter

| Prompt Rewriter | Skill Optimizer |
|---|---|
| Rewrites a user-facing query | Rewrites a system-level instruction |
| Goal: clarity + token efficiency | Goal: model-specific behavioral alignment |
| Generic optimization rules | Model-specific rules (Claude prefers XML tags, GPT prefers numbered steps, Gemini prefers concise directives) |
| Output: one rewritten prompt | Output: one model-specific skill variant |

### Model-Specific Optimization Rules

**Claude (Anthropic):**
- Wrap role definitions in `<role>` XML tags
- Use `<instructions>` blocks for multi-step directives
- Prefer explicit constraint lists over prose
- Add `<examples>` blocks for few-shot behavior

**GPT-4.1 / GPT-5 (OpenAI):**
- Use numbered step lists for procedural skills
- Prefer markdown headers for section separation
- Include explicit "Do not..." constraints
- Keep under 800 tokens for system prompt efficiency

**Gemini 2.5 Pro/Flash (Google):**
- Use concise, directive language (imperative mood)
- Avoid XML tags (not natively parsed)
- Prefer bullet lists over paragraphs
- State the persona in the first sentence

**Grok 3 (xAI):**
- Direct and terse style works best
- Avoid over-constraining — Grok responds well to open-ended personas
- Include "think step by step" for reasoning tasks

### UI Flow

1. User clicks **Optimize** on a skill card
2. A drawer/dialog opens showing the original skill text
3. User selects target model from a dropdown (only models with `supportsSkills = 1`)
4. User clicks **Optimize for [Model Name]**
5. Animation: original text "crunches" (scale-down + blur), then the optimized version fades in
6. Side-by-side diff view shows what changed (additions in green, removals in red)
7. User can **Accept** (saves as a new model-specific variant), **Discard**, or **Send to Compare** (see Subsystem 4)

### tRPC Procedure

```ts
skills.optimize: protectedProcedure
  .input(z.object({
    skillId: z.number(),
    targetModel: z.string(),       // model name from aiModels table
    targetProvider: z.string(),    // "openai" | "anthropic" | "google" | "xai"
  }))
  .mutation(async ({ input, ctx }) => {
    // 1. Load original skill text
    // 2. Apply model-specific rule set via invokeLLM with a meta-prompt
    // 3. Return { optimizedSkill, diff, tokensOriginal, tokensOptimized, strategiesApplied }
  })
```

---

## Subsystem 4 — Skill Comparator

Lets users test a skill (original or optimized) across multiple models simultaneously — answering "which model responds best to this skill + this prompt?" This is the cross-model comparison flow you asked about.

### Why This Is Valuable

A skill that says "You are a concise summarizer. Use bullet points only." will produce very different results on Claude vs GPT-5 vs Gemini. The Skill Comparator lets users:
- Validate that a skill works as intended across their target models
- Discover which model best honors the skill's constraints
- Choose the right model for a given skill before deploying it

### UI Flow

1. User clicks **Compare** on a skill card (or after optimizing)
2. The Compare page opens with the skill pre-loaded as the system prompt
3. User enters a test user prompt (e.g., "Summarize this article: [text]")
4. Selects 2–4 models to compare
5. Runs comparison — responses shown side by side with quality scores
6. Results can be saved to `skill_test_results` and optionally published with the skill to the marketplace

### Integration With Existing Compare Page

The existing `/compare` page already accepts a `systemPrompt` parameter. The Skill Comparator is a thin wrapper that:
- Pre-fills the system prompt field with the skill text
- Labels the run as a "Skill Test" in history
- Adds a "Save results to this skill" button after the run

No new page needed — just a route parameter: `/compare?skillId=123&mode=skill-test`

---

## Subsystem 5 — Install Instructions

Every skill in the library and marketplace includes a collapsible **"How to use this skill"** section with model/platform-specific installation instructions. This is a key differentiator that makes the feature genuinely useful for non-technical users.

### Static Instructions by Platform

| Platform | Instructions |
|---|---|
| **ChatGPT (Custom Instructions)** | Settings → Personalization → Custom Instructions → paste into "How would you like ChatGPT to respond?" |
| **ChatGPT (GPT Builder)** | Explore → Create a GPT → Configure → System Prompt → paste skill text |
| **Claude (Projects)** | Projects → New Project → Project Instructions → paste skill text |
| **Claude Desktop** | Settings → Developer → Edit Config → add `"systemPrompt": "..."` to the MCP server config |
| **Cursor IDE** | `.cursorrules` file in project root → paste skill text |
| **Windsurf IDE** | `.windsurfrules` file in project root → paste skill text |
| **GitHub Copilot** | `.github/copilot-instructions.md` → paste skill text |
| **API (any provider)** | Pass as `system` role message in the messages array |

### UI Implementation

- Each skill card has a **"How to install"** button (or collapsible section in the detail view)
- A tabbed panel shows platform-specific instructions with a **Copy** button per platform
- The `installInstructions` field in `user_skills` allows the author to add custom notes on top of the static instructions

---

## Rate Limiting & Plan Gating

| Action | Trial | Pro | Mega |
|---|---|---|---|
| Save skills to library | 10 max | 200 max | Unlimited |
| Optimize a skill | 3/month | 50/month | Unlimited |
| Publish to marketplace | ❌ | ✅ | ✅ |
| Skill Compare runs | Counts as normal compare | Same | Same |
| Copy from marketplace | ✅ | ✅ | ✅ |

---

## Admin Panel

Add a **Skills** tab to the Admin panel with:
- Total skills in library (by user)
- Total marketplace skills published
- Most liked/viewed marketplace skills
- Ability to remove marketplace skills (moderation)
- Tag management (shared with prompt tags)

---

## File Structure (New Files)

```
drizzle/schema.ts              ← Add user_skills, skill_test_results, marketplace_skills, skill_likes, skill_bookmarks
server/routers.ts              ← Add skills router (library CRUD, optimize, publish, marketplace)
server/skillOptimizer.ts       ← Model-specific optimization rules + invokeLLM integration
client/src/pages/Skills.tsx    ← /skills — personal skill library
client/src/pages/Marketplace.tsx ← Add Skills tab to existing page
client/src/components/SkillCard.tsx         ← Reusable skill card
client/src/components/SkillOptimizer.tsx    ← Optimization drawer/dialog
client/src/components/SkillInstallGuide.tsx ← Platform install instructions
```

---

## Build Order (Recommended)

Build in this sequence to avoid blocking dependencies:

1. **DB schema** — add all 5 new tables, run `db:push`
2. **`aiModels` migration** — add `supportsSkills` tinyint + `skillFormat` varchar columns
3. **`server/skillOptimizer.ts`** — model-specific rule engine + LLM rewrite
4. **`server/routers.ts` — skills router** — CRUD for library, optimize, publish, marketplace procedures
5. **`SkillCard.tsx`** — reusable card component
6. **`SkillInstallGuide.tsx`** — static install instructions component
7. **`Skills.tsx`** — personal library page
8. **`SkillOptimizer.tsx`** — optimization drawer
9. **`Marketplace.tsx`** — add Skills tab
10. **Compare page integration** — `?skillId=&mode=skill-test` parameter support
11. **Admin Skills tab** — moderation + stats
12. **Route registration** in `App.tsx`
13. **Tests** — vitest for optimizer rules and CRUD procedures
14. **Changelog entry + user notification**

---

## Open Design Questions

1. **Should optimized variants be stored as separate `user_skills` rows** (with a `parentSkillId` FK) or as a JSON array of variants on the parent row? Separate rows are cleaner for marketplace publishing but add complexity to the library UI.

2. **Should the Skill Comparator be a dedicated page** (`/skills/compare`) or reuse `/compare` with a query param? Reusing `/compare` is faster to build; a dedicated page allows skill-specific UX (e.g., showing the skill text prominently above the results).

3. **Should skills support versioning?** A simple `version` int on `user_skills` + a `skill_versions` history table would let users roll back to a previous version after optimization. Adds ~2 hours of build time.

4. **Marketplace moderation** — auto-approve all published skills, or require admin review? Given the alpha stage, auto-approve with admin removal capability is the right call.

---

*Spec authored May 4, 2026. Branch: `feature/skills`. Mirrors the prompt library + marketplace pattern established in Phases 60–95.*
