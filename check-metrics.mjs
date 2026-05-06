import { getPromptComparison } from './server/dbPromptComparisons.ts';

const comparison = await getPromptComparison(30002);
console.log('Comparison metrics:', {
  id: comparison?.id,
  originalTokens: comparison?.originalTokens,
  rewrittenTokens: comparison?.rewrittenTokens,
  costSaved: comparison?.costSaved,
});
