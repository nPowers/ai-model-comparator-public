import { calculateComparisonMetrics } from './server/dbPromptComparisons.ts';

// Test metrics calculation for comparison ID 30002
const result = await calculateComparisonMetrics(30002);
console.log('Metrics calculation result:', result);
