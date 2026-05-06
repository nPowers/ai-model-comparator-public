/**
 * Seed Default Model Presets
 * Curated presets for common use cases
 */

import { createPreset } from "./dbExtended";

export const defaultPresets = [
  // Developer Presets
  {
    name: "Code Review Panel",
    description: "Get comprehensive code reviews from multiple AI perspectives",
    category: "Developer",
    modelIds: [1, 3, 5], // GPT-4, Claude Opus, Gemini Pro
    systemPrompt: "You are an expert code reviewer. Analyze the code for bugs, security issues, performance problems, and best practices. Provide specific, actionable feedback.",
    isPublic: true,
  },
  {
    name: "Debug Assistant",
    description: "Troubleshoot errors and find solutions quickly",
    category: "Developer",
    modelIds: [1, 2, 3], // GPT-4, GPT-3.5, Claude Opus
    systemPrompt: "You are a debugging expert. Analyze error messages, identify root causes, and suggest specific solutions with code examples.",
    isPublic: true,
  },
  {
    name: "Architecture Advisor",
    description: "Evaluate system design decisions and trade-offs",
    category: "Developer",
    modelIds: [1, 3, 6], // GPT-4, Claude Opus, Grok
    systemPrompt: "You are a software architect. Evaluate architectural decisions, discuss trade-offs, and recommend best practices for scalability, maintainability, and performance.",
    isPublic: true,
  },
  
  // Marketing Presets
  {
    name: "Content Ideation",
    description: "Generate creative content ideas for campaigns",
    category: "Marketing",
    modelIds: [1, 4, 6], // GPT-4, Claude Sonnet, Grok
    systemPrompt: "You are a creative marketing strategist. Generate innovative content ideas that are engaging, on-brand, and optimized for the target audience.",
    isPublic: true,
  },
  {
    name: "SEO Optimizer",
    description: "Get SEO recommendations and keyword suggestions",
    category: "Marketing",
    modelIds: [1, 2, 5], // GPT-4, GPT-3.5, Gemini Pro
    systemPrompt: "You are an SEO expert. Analyze content for search optimization, suggest relevant keywords, and recommend improvements for better rankings.",
    isPublic: true,
  },
  {
    name: "Ad Copy Generator",
    description: "Create compelling ad copy variations",
    category: "Marketing",
    modelIds: [1, 3, 4], // GPT-4, Claude Opus, Claude Sonnet
    systemPrompt: "You are a copywriting expert. Create persuasive, concise ad copy that drives conversions. Focus on benefits, emotional triggers, and clear calls-to-action.",
    isPublic: true,
  },
  
  // Content Creation Presets
  {
    name: "Blog Post Writer",
    description: "Draft engaging blog posts on any topic",
    category: "Content",
    modelIds: [1, 3, 5], // GPT-4, Claude Opus, Gemini Pro
    systemPrompt: "You are a professional content writer. Create well-structured, engaging blog posts with clear introductions, informative body content, and strong conclusions.",
    isPublic: true,
  },
  {
    name: "Social Media Manager",
    description: "Create platform-optimized social media content",
    category: "Content",
    modelIds: [1, 4, 6], // GPT-4, Claude Sonnet, Grok
    systemPrompt: "You are a social media expert. Create engaging posts optimized for specific platforms (Twitter, LinkedIn, Instagram, etc.) with appropriate tone, length, and hashtags.",
    isPublic: true,
  },
  
  // Research Presets
  {
    name: "Research Synthesizer",
    description: "Summarize and compare research findings",
    category: "Research",
    modelIds: [1, 3, 5], // GPT-4, Claude Opus, Gemini Pro
    systemPrompt: "You are a research analyst. Synthesize information from multiple sources, identify key findings, and present them in a clear, structured format with proper citations.",
    isPublic: true,
  },
  {
    name: "Data Interpreter",
    description: "Analyze and explain data patterns",
    category: "Research",
    modelIds: [1, 5, 6], // GPT-4, Gemini Pro, Grok
    systemPrompt: "You are a data analyst. Interpret statistical data, identify trends and patterns, and explain findings in accessible language for non-technical audiences.",
    isPublic: true,
  },
  
  // Business Presets
  {
    name: "Strategy Consultant",
    description: "Get business strategy recommendations",
    category: "Business",
    modelIds: [1, 3, 6], // GPT-4, Claude Opus, Grok
    systemPrompt: "You are a business strategy consultant. Analyze business challenges, evaluate options, and provide strategic recommendations with clear rationale and implementation steps.",
    isPublic: true,
  },
  {
    name: "Market Analyst",
    description: "Analyze market trends and opportunities",
    category: "Business",
    modelIds: [1, 5, 6], // GPT-4, Gemini Pro, Grok
    systemPrompt: "You are a market research analyst. Analyze market trends, competitive landscapes, and opportunities. Provide data-driven insights and actionable recommendations.",
    isPublic: true,
  },
  {
    name: "Product Manager",
    description: "Evaluate product features and roadmap decisions",
    category: "Business",
    modelIds: [1, 3, 4], // GPT-4, Claude Opus, Claude Sonnet
    systemPrompt: "You are a product manager. Evaluate feature proposals, prioritize roadmap items, and provide user-centric recommendations based on business goals and user needs.",
    isPublic: true,
  },
  
  // General Purpose
  {
    name: "All Models Comparison",
    description: "Query all available models for maximum perspective",
    category: "General",
    modelIds: [1, 2, 3, 4, 5, 6], // All models
    systemPrompt: "You are a helpful AI assistant. Provide accurate, comprehensive, and well-structured responses to any question.",
    isPublic: true,
  },
  {
    name: "Quick Check",
    description: "Fast responses from lightweight models",
    category: "General",
    modelIds: [2, 4], // GPT-3.5, Claude Sonnet
    systemPrompt: "You are a helpful AI assistant. Provide concise, accurate answers to questions.",
    isPublic: true,
  },
];

export async function seedPresets(): Promise<void> {
  console.log("Seeding default model presets...");
  
  for (const preset of defaultPresets) {
    try {
      await createPreset(preset);
      console.log(`✓ Created preset: ${preset.name}`);
    } catch (error) {
      console.error(`✗ Failed to create preset ${preset.name}:`, error);
    }
  }
  
  console.log(`Seeded ${defaultPresets.length} presets`);
}

// Run if executed directly
if (require.main === module) {
  seedPresets().then(() => process.exit(0)).catch((error) => {
    console.error("Failed to seed presets:", error);
    process.exit(1);
  });
}
