/**
 * Cost Tracking and Budget Management
 * Calculates costs based on token usage and model pricing
 */

// Pricing per 1M tokens (as of Dec 2024)
// Source: Official pricing pages
export const MODEL_PRICING = {
  // OpenAI
  'gpt-4': {
    input: 30.00,  // $30 per 1M input tokens
    output: 60.00, // $60 per 1M output tokens
  },
  'gpt-3.5-turbo': {
    input: 0.50,   // $0.50 per 1M input tokens
    output: 1.50,  // $1.50 per 1M output tokens
  },
  // Anthropic
  'claude-3-opus-20240229': {
    input: 15.00,  // $15 per 1M input tokens
    output: 75.00, // $75 per 1M output tokens
  },
  'claude-3-sonnet-20240229': {
    input: 3.00,   // $3 per 1M input tokens
    output: 15.00, // $15 per 1M output tokens
  },
  // Google
  'gemini-pro': {
    input: 0.50,   // $0.50 per 1M input tokens
    output: 1.50,  // $1.50 per 1M output tokens
  },
  // xAI
  'grok-beta': {
    input: 5.00,   // $5 per 1M input tokens (estimated)
    output: 15.00, // $15 per 1M output tokens (estimated)
  },
} as const;

export interface CostCalculation {
  inputCost: number;
  outputCost: number;
  totalCost: number;
  currency: string;
}

export interface QueryCost {
  queryId: number;
  totalCost: number;
  modelCosts: Array<{
    modelId: number;
    modelName: string;
    cost: number;
    inputTokens: number;
    outputTokens: number;
  }>;
}

/**
 * Calculate cost for a single model response
 */
export function calculateModelCost(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): CostCalculation {
  const pricing = MODEL_PRICING[modelId as keyof typeof MODEL_PRICING];
  
  if (!pricing) {
    return {
      inputCost: 0,
      outputCost: 0,
      totalCost: 0,
      currency: 'USD',
    };
  }

  const inputCost = (inputTokens / 1_000_000) * pricing.input;
  const outputCost = (outputTokens / 1_000_000) * pricing.output;
  const totalCost = inputCost + outputCost;

  return {
    inputCost,
    outputCost,
    totalCost,
    currency: 'USD',
  };
}

/**
 * Calculate total cost for a query across all models
 */
export async function calculateQueryCost(queryId: number): Promise<QueryCost> {
  const { getDb } = await import('./db');
  const { responses, aiModels } = await import('../drizzle/schema');
  const { eq } = await import('drizzle-orm');

  const db = await getDb();
  if (!db) {
    throw new Error('Database not available');
  }

  // Get all responses for this query
  const queryResponses = await db
    .select()
    .from(responses)
    .where(eq(responses.queryId, queryId));

  // Get model details
  const modelIds = queryResponses.map(r => r.modelId);
  const models = await db
    .select()
    .from(aiModels)
    .where(eq(aiModels.id, modelIds[0])); // Simplified for now

  const modelCosts = [];
  let totalCost = 0;

  for (const response of queryResponses) {
    const model = models.find(m => m.id === response.modelId);
    if (!model || !response.tokenCount) continue;

    // Estimate input/output split (typically 20/80)
    const inputTokens = Math.floor(response.tokenCount * 0.2);
    const outputTokens = Math.floor(response.tokenCount * 0.8);

    const cost = calculateModelCost(model.modelId, inputTokens, outputTokens);

    modelCosts.push({
      modelId: response.modelId,
      modelName: model.name,
      cost: cost.totalCost,
      inputTokens,
      outputTokens,
    });

    totalCost += cost.totalCost;
  }

  return {
    queryId,
    totalCost,
    modelCosts,
  };
}

/**
 * Get user's spending for a time period
 */
export async function getUserSpending(
  userId: number,
  startDate: Date,
  endDate: Date
): Promise<{
  totalSpent: number;
  queryCount: number;
  averageCostPerQuery: number;
  modelBreakdown: Array<{
    modelName: string;
    totalCost: number;
    queryCount: number;
  }>;
}> {
  const { getDb } = await import('./db');
  const { queries, responses, aiModels } = await import('../drizzle/schema');
  const { eq, and, gte, lte } = await import('drizzle-orm');

  const db = await getDb();
  if (!db) {
    throw new Error('Database not available');
  }

  // Get user's queries in date range
  const userQueries = await db
    .select()
    .from(queries)
    .where(
      and(
        eq(queries.userId, userId),
        gte(queries.createdAt, startDate.toISOString()),
        lte(queries.createdAt, endDate.toISOString())
      )
    );

  let totalSpent = 0;
  const modelStats: Record<string, { cost: number; count: number; name: string }> = {};

  for (const query of userQueries) {
    const queryCost = await calculateQueryCost(query.id);
    totalSpent += queryCost.totalCost;

    for (const modelCost of queryCost.modelCosts) {
      if (!modelStats[modelCost.modelName]) {
        modelStats[modelCost.modelName] = {
          cost: 0,
          count: 0,
          name: modelCost.modelName,
        };
      }
      modelStats[modelCost.modelName].cost += modelCost.cost;
      modelStats[modelCost.modelName].count += 1;
    }
  }

  const modelBreakdown = Object.values(modelStats).map(stat => ({
    modelName: stat.name,
    totalCost: stat.cost,
    queryCount: stat.count,
  }));

  return {
    totalSpent,
    queryCount: userQueries.length,
    averageCostPerQuery: userQueries.length > 0 ? totalSpent / userQueries.length : 0,
    modelBreakdown,
  };
}

/**
 * Check if user is approaching budget limit
 */
export async function checkBudgetAlert(
  userId: number,
  monthlyBudget: number
): Promise<{
  alert: boolean;
  percentUsed: number;
  remaining: number;
  message?: string;
}> {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  const spending = await getUserSpending(userId, startOfMonth, endOfMonth);
  const percentUsed = (spending.totalSpent / monthlyBudget) * 100;
  const remaining = monthlyBudget - spending.totalSpent;

  let alert = false;
  let message: string | undefined;

  if (percentUsed >= 100) {
    alert = true;
    message = 'Budget exceeded! Consider upgrading your plan or reducing usage.';
  } else if (percentUsed >= 90) {
    alert = true;
    message = 'Warning: You have used 90% of your monthly budget.';
  } else if (percentUsed >= 75) {
    alert = true;
    message = 'Notice: You have used 75% of your monthly budget.';
  }

  return {
    alert,
    percentUsed,
    remaining,
    message,
  };
}

/**
 * Get cost optimization recommendations
 */
export function getCostOptimizationRecommendations(
  modelBreakdown: Array<{ modelName: string; totalCost: number; queryCount: number }>
): string[] {
  const recommendations: string[] = [];

  // Find most expensive model
  const sortedByCost = modelBreakdown.sort((a, b) => b.totalCost - a.totalCost);
  if (sortedByCost.length > 0) {
    const mostExpensive = sortedByCost[0];
    
    if (mostExpensive.modelName.includes('GPT-4') || mostExpensive.modelName.includes('Opus')) {
      recommendations.push(
        `Consider using GPT-3.5 Turbo or Claude Sonnet for simpler queries instead of ${mostExpensive.modelName} to reduce costs by up to 90%.`
      );
    }
  }

  // Check for high query count with expensive models
  const expensiveHighVolume = modelBreakdown.filter(
    m => m.queryCount > 50 && (m.modelName.includes('GPT-4') || m.modelName.includes('Opus'))
  );

  if (expensiveHighVolume.length > 0) {
    recommendations.push(
      'You are making many queries with premium models. Consider batching similar queries or using cheaper models for initial drafts.'
    );
  }

  // General recommendations
  if (modelBreakdown.length > 3) {
    recommendations.push(
      'You are using multiple models. Focus on 2-3 models that work best for your use case to optimize costs.'
    );
  }

  if (recommendations.length === 0) {
    recommendations.push('Your usage pattern looks optimized. Keep up the good work!');
  }

  return recommendations;
}
