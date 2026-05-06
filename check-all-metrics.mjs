import { getPromptComparison } from './server/dbPromptComparisons.ts';

const comparison = await getPromptComparison(30002);
console.log('All comparison fields:', {
  id: comparison?.id,
  originalTokens: comparison?.originalTokens,
  rewrittenTokens: comparison?.rewrittenTokens,
  originalCost: comparison?.originalCost,
  rewrittenCost: comparison?.rewrittenCost,
  costSaved: comparison?.costSaved,
  originalAvgResponseTime: comparison?.originalAvgResponseTime,
  rewrittenAvgResponseTime: comparison?.rewrittenAvgResponseTime,
  insightsGenerated: comparison?.insightsGenerated,
});
