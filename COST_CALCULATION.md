# Cost Calculation Documentation

## Overview

The AI Model Comparator calculates estimated costs for each query based on token usage and model-specific pricing. This document explains how costs are calculated and where to find the relevant code.

---

## Pricing Data

Model pricing is stored in the `aiModels` table in the database. Each model has the following pricing fields:

- `costPer1kTokens` - Cost per 1,000 tokens (in micro-cents, where 1,000,000 micro-cents = $1.00)

### Current Pricing (as of December 2024)

| Model | Provider | Cost per 1K tokens | Notes |
|-------|----------|-------------------|-------|
| GPT-4 | OpenAI | 30,000 micro-cents ($0.03) | Input and output combined average |
| GPT-3.5 Turbo | OpenAI | 2,000 micro-cents ($0.002) | Input and output combined average |
| Claude Opus 4.5 | Anthropic | 15,000 micro-cents ($0.015) | Input and output combined average |
| Claude 3 Sonnet | Anthropic | 3,000 micro-cents ($0.003) | Input and output combined average |

**Note:** These are simplified average rates. In production, you may want to track input and output tokens separately as providers often charge different rates for each.

---

## Cost Calculation Formula

The cost calculation happens in **`server/routers.ts`** at approximately **line 245-250**.

### Formula

```typescript
const estimatedCost = Math.round(
  (response.totalTokens / 1000) * (model.costPer1kTokens || 0)
);
```

### Breakdown

1. **Token Usage**: `response.totalTokens` (sum of `promptTokens` + `completionTokens`)
2. **Divide by 1000**: Convert to "per 1K tokens" unit
3. **Multiply by Rate**: `model.costPer1kTokens` (in micro-cents)
4. **Round**: Use `Math.round()` to get whole micro-cents

### Example Calculation

For GPT-4 with 233 total tokens:

```
estimatedCost = (233 / 1000) * 30,000
              = 0.233 * 30,000
              = 6,990 micro-cents
              = $6.99 (displayed as $6.9900)
```

---

## Token Capture

Token usage is captured from API responses in **`server/aiModels.ts`**.

### OpenAI (lines 50-80)

```typescript
const response = await openai.chat.completions.create({
  model: modelId,
  messages: [{ role: "user", content: prompt }],
});

return {
  response: response.choices[0].message.content || "",
  totalTokens: response.usage?.total_tokens || 0,
  promptTokens: response.usage?.prompt_tokens || 0,
  completionTokens: response.usage?.completion_tokens || 0,
};
```

### Anthropic (lines 100-130)

```typescript
const response = await anthropic.messages.create({
  model: modelId,
  max_tokens: 1024,
  messages: [{ role: "user", content: prompt }],
});

return {
  response: response.content[0].type === "text" ? response.content[0].text : "",
  totalTokens: response.usage.input_tokens + response.usage.output_tokens,
  promptTokens: response.usage.input_tokens,
  completionTokens: response.usage.output_tokens,
};
```

---

## Database Schema

Token and cost data is stored in the `responses` table:

```sql
CREATE TABLE responses (
  id INT PRIMARY KEY AUTO_INCREMENT,
  queryId INT NOT NULL,
  modelId INT NOT NULL,
  response TEXT,
  responseTime INT,
  tokenCount INT,              -- Legacy field (deprecated)
  promptTokens INT,            -- Input tokens
  completionTokens INT,        -- Output tokens
  estimatedCost INT,           -- Cost in micro-cents
  qualityScore INT,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Schema Location

- **File**: `drizzle/schema.ts`
- **Lines**: ~285-300

---

## Frontend Display

The calculated costs are displayed in the **Metrics tab** of the Compare page.

### Component Location

- **File**: `client/src/pages/Compare.tsx`
- **Lines**: ~650-750 (Metrics tab implementation)

### Display Format

Costs are converted from micro-cents to dollars for display:

```typescript
const costInDollars = (response.estimatedCost || 0) / 1000000;
const formattedCost = `$${costInDollars.toFixed(4)}`;
```

Example: `6990 micro-cents → $0.0069 → displayed as "$0.0069"`

---

## Updating Pricing

To update model pricing:

### Option 1: Via Database (Recommended)

```sql
UPDATE aiModels 
SET costPer1kTokens = 35000  -- New price in micro-cents
WHERE name = 'GPT-4';
```

### Option 2: Via Admin Dashboard

1. Go to Admin → System API Keys
2. Update the pricing in the model configuration (if UI is built)

### Option 3: Via SQL Script

Run the SQL update in the database management UI:

```sql
-- Update all model prices at once
UPDATE aiModels SET costPer1kTokens = 30000 WHERE name = 'GPT-4';
UPDATE aiModels SET costPer1kTokens = 2000 WHERE name = 'GPT-3.5 Turbo';
UPDATE aiModels SET costPer1kTokens = 15000 WHERE name = 'Claude Opus 4.5';
UPDATE aiModels SET costPer1kTokens = 3000 WHERE name = 'Claude 3 Sonnet';
```

---

## Testing Cost Calculations

### Manual Testing

1. Submit a query with known token counts
2. Check the Metrics tab for estimated cost
3. Verify calculation: `(totalTokens / 1000) * costPer1kTokens`

### Database Verification

```sql
SELECT 
  r.id,
  r.promptTokens,
  r.completionTokens,
  r.promptTokens + r.completionTokens as calculatedTotal,
  r.estimatedCost,
  m.name as modelName,
  m.costPer1kTokens,
  ROUND((r.promptTokens + r.completionTokens) / 1000 * m.costPer1kTokens) as expectedCost
FROM responses r
JOIN aiModels m ON r.modelId = m.id
ORDER BY r.createdAt DESC
LIMIT 10;
```

This query shows actual vs expected costs for the last 10 responses.

---

## Known Limitations

1. **Simplified Pricing**: Current implementation uses a single rate per model. Real-world pricing often differs for input vs output tokens.

2. **Currency**: All costs are in USD. Multi-currency support would require additional fields.

3. **Rate Updates**: Pricing must be manually updated when providers change rates.

4. **Rounding**: Using `Math.round()` may introduce small discrepancies for very small token counts.

---

## Future Improvements

1. **Separate Input/Output Pricing**: Track different rates for prompt and completion tokens
2. **Pricing History**: Store historical pricing to show cost trends over time
3. **Bulk Discounts**: Implement tiered pricing for high-volume users
4. **Real-time Pricing**: Fetch current rates from provider APIs
5. **Cost Alerts**: Notify users when queries exceed cost thresholds

---

## References

- OpenAI Pricing: https://openai.com/pricing
- Anthropic Pricing: https://www.anthropic.com/pricing
- Token Counting: https://platform.openai.com/tokenizer

---

## Questions?

If you have questions about cost calculations or need to debug pricing issues, check:

1. `server/routers.ts` (line ~245) - Cost calculation logic
2. `server/aiModels.ts` (lines 50-130) - Token capture from APIs
3. `drizzle/schema.ts` (line ~285) - Database schema
4. Database `aiModels` table - Current pricing data
