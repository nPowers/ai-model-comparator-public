/**
 * Export Utilities
 * Generate JSON, CSV, and Markdown exports of query results
 */

import { queries, responses, analyses } from "../drizzle/schema";
import type { InferSelectModel } from "drizzle-orm";

// Infer types from schema
type Query = InferSelectModel<typeof queries>;
type Response = InferSelectModel<typeof responses>;
type Analysis = InferSelectModel<typeof analyses>;

export interface ExportData {
  query: Query;
  responses: Response[];
  analysis: Analysis | null;
}

const SITE_NAME = 'AI Comparator';
const SITE_URL = 'https://your-domain.com';

/**
 * Export to JSON format
 */
export function exportToJSON(data: ExportData): string {
  const branded = {
    _exported_from: SITE_NAME,
    _site_url: SITE_URL,
    _exported_at: new Date().toISOString(),
    ...data,
  };
  return JSON.stringify(branded, null, 2);
}

/**
 * Export to CSV format
 */
export function exportToCSV(data: ExportData): string {
  const lines: string[] = [];
  
  // Branding header
  lines.push(`# Exported from ${SITE_NAME} — ${SITE_URL}`);
  lines.push(`# Generated: ${new Date().toISOString()}`);
  lines.push('');

  // Header
  lines.push('Model ID,Status,Response,Duration (ms),Quality Score,Token Count,Error');
  
  // Data rows
  for (const response of data.responses) {
    const fields = [
      response.modelId,
      response.status,
      `"${(response.response || '').replace(/"/g, '""')}"`, // Escape quotes
      response.durationMs || '',
      response.qualityScore || '',
      response.tokenCount || '',
      `"${(response.errorMessage || '').replace(/"/g, '""')}"`,
    ];
    lines.push(fields.join(','));
  }
  
  return lines.join('\n');
}

/**
 * Export to Markdown format
 */
export function exportToMarkdown(data: ExportData): string {
  const lines: string[] = [];
  
  // Title and metadata
  lines.push(`# AI Model Comparison Results`);
  lines.push('');
  lines.push(`> Exported from **[${SITE_NAME}](${SITE_URL})** on ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push(`**Prompt:** ${data.query.prompt}`);
  lines.push(`**Date:** ${new Date(data.query.createdAt).toLocaleString()}`);
  lines.push(`**Status:** ${data.query.status}`);
  lines.push(`**Total Duration:** ${data.query.totalDurationMs}ms`);
  
  if (data.query.slashCommand) {
    lines.push(`**Command:** /${data.query.slashCommand}`);
  }
  
  lines.push('');
  lines.push('---');
  lines.push('');
  
  // Analysis section
  if (data.analysis) {
    lines.push('## Analysis');
    lines.push('');
    
    if (data.analysis.summary) {
      lines.push('### Summary');
      lines.push('');
      lines.push(data.analysis.summary);
      lines.push('');
    }
    
    const agreements = data.analysis.agreements as string[] | null | undefined;
    if (agreements && Array.isArray(agreements) && agreements.length > 0) {
      lines.push('### Agreements');
      lines.push('');
      for (const agreement of agreements) {
        lines.push(`- ${agreement}`);
      }
      lines.push('');
    }
    
    const disagreements = data.analysis.disagreements as string[] | null | undefined;
    if (disagreements && Array.isArray(disagreements) && disagreements.length > 0) {
      lines.push('### Disagreements');
      lines.push('');
      for (const disagreement of disagreements) {
        lines.push(`- ${disagreement}`);
      }
      lines.push('');
    }
    
    if (data.analysis.rankings) {
      lines.push('### Rankings');
      lines.push('');
      lines.push('| Rank | Model | Score | Reasoning |');
      lines.push('|------|-------|-------|-----------|');
      for (const ranking of data.analysis.rankings as any[]) {
        lines.push(`| ${ranking.rank} | ${ranking.modelId} | ${ranking.score} | ${ranking.reasoning} |`);
      }
      lines.push('');
    }
    
    if (data.analysis.estimateResult) {
      const estimate = data.analysis.estimateResult as any;
      lines.push('### Estimate');
      lines.push('');
      lines.push(`**Value:** ${estimate.value}`);
      lines.push(`**Confidence:** ${estimate.confidence}%`);
      if (estimate.range) {
        lines.push(`**Range:** ${estimate.range}`);
      }
      if (estimate.reasoning) {
        lines.push(`**Reasoning:** ${estimate.reasoning}`);
      }
      lines.push('');
    }
    
    lines.push('---');
    lines.push('');
  }
  
  // Model responses
  lines.push('## Model Responses');
  lines.push('');
  
  for (const response of data.responses) {
    lines.push(`### Model #${response.modelId}`);
    lines.push('');
    lines.push(`**Status:** ${response.status}`);
    lines.push(`**Duration:** ${response.durationMs}ms`);
    
    if (response.qualityScore) {
      lines.push(`**Quality Score:** ${response.qualityScore}/100`);
    }
    
    if (response.tokenCount) {
      lines.push(`**Tokens:** ${response.tokenCount}`);
    }
    
    lines.push('');
    
    if (response.status === 'failed') {
      lines.push(`**Error:** ${response.errorMessage}`);
    } else if (response.response) {
      lines.push(response.response);
    }
    
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  
  return lines.join('\n');
}
