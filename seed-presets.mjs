import { drizzle } from "drizzle-orm/mysql2";
import { modelPresets } from "./drizzle/schema.ts";

const db = drizzle(process.env.DATABASE_URL);

const presets = [
  { name: "Code Review Panel", description: "Get comprehensive code reviews from multiple AI perspectives", category: "Developer", modelIds: "[1,3,5]", systemPrompt: "You are an expert code reviewer. Analyze the code for bugs, security issues, performance problems, and best practices.", isPublic: 1 },
  { name: "Debug Assistant", description: "Troubleshoot errors and find solutions quickly", category: "Developer", modelIds: "[1,2,3]", systemPrompt: "You are a debugging expert. Analyze error messages, identify root causes, and suggest specific solutions.", isPublic: 1 },
  { name: "Architecture Advisor", description: "Evaluate system design decisions", category: "Developer", modelIds: "[1,3,6]", systemPrompt: "You are a software architect. Evaluate architectural decisions and recommend best practices.", isPublic: 1 },
  { name: "Content Ideation", description: "Generate creative content ideas", category: "Marketing", modelIds: "[1,4,6]", systemPrompt: "You are a creative marketing strategist. Generate innovative content ideas.", isPublic: 1 },
  { name: "SEO Optimizer", description: "Get SEO recommendations", category: "Marketing", modelIds: "[1,2,5]", systemPrompt: "You are an SEO expert. Analyze content for search optimization.", isPublic: 1 },
  { name: "Ad Copy Generator", description: "Create compelling ad copy", category: "Marketing", modelIds: "[1,3,4]", systemPrompt: "You are a copywriting expert. Create persuasive ad copy.", isPublic: 1 },
  { name: "Blog Post Writer", description: "Draft engaging blog posts", category: "Content", modelIds: "[1,3,5]", systemPrompt: "You are a professional content writer. Create well-structured blog posts.", isPublic: 1 },
  { name: "Social Media Manager", description: "Create social media content", category: "Content", modelIds: "[1,4,6]", systemPrompt: "You are a social media expert. Create engaging platform-optimized posts.", isPublic: 1 },
  { name: "Research Synthesizer", description: "Summarize research findings", category: "Research", modelIds: "[1,3,5]", systemPrompt: "You are a research analyst. Synthesize information from multiple sources.", isPublic: 1 },
  { name: "Data Interpreter", description: "Analyze data patterns", category: "Research", modelIds: "[1,5,6]", systemPrompt: "You are a data analyst. Interpret statistical data and identify trends.", isPublic: 1 },
  { name: "Strategy Consultant", description: "Get business strategy recommendations", category: "Business", modelIds: "[1,3,6]", systemPrompt: "You are a business strategy consultant. Provide strategic recommendations.", isPublic: 1 },
  { name: "Market Analyst", description: "Analyze market trends", category: "Business", modelIds: "[1,5,6]", systemPrompt: "You are a market research analyst. Analyze market trends and opportunities.", isPublic: 1 },
  { name: "Product Manager", description: "Evaluate product features", category: "Business", modelIds: "[1,3,4]", systemPrompt: "You are a product manager. Evaluate features and provide user-centric recommendations.", isPublic: 1 },
  { name: "All Models Comparison", description: "Query all models", category: "General", modelIds: "[1,2,3,4,5,6]", systemPrompt: "You are a helpful AI assistant. Provide accurate, comprehensive responses.", isPublic: 1 },
  { name: "Quick Check", description: "Fast responses", category: "General", modelIds: "[2,4]", systemPrompt: "You are a helpful AI assistant. Provide concise, accurate answers.", isPublic: 1 },
];

for (const preset of presets) {
  await db.insert(modelPresets).values(preset).onDuplicateKeyUpdate({ set: preset });
}

console.log('Seeded', presets.length, 'model presets');
process.exit(0);
