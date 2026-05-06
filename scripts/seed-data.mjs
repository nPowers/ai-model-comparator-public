// AI Model Comparator - Database Seeding Script
// This script seeds initial data into the database

import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const AI_MODELS = [
  {
    name: 'GPT-4',
    provider: 'openai',
    modelId: 'gpt-4',
    isActive: true,
    description: 'Most capable GPT-4 model, great for complex tasks',
  },
  {
    name: 'GPT-3.5 Turbo',
    provider: 'openai',
    modelId: 'gpt-3.5-turbo',
    isActive: true,
    description: 'Fast and cost-effective, suitable for most tasks',
  },
  {
    name: 'Claude 3 Opus',
    provider: 'anthropic',
    modelId: 'claude-3-opus-20240229',
    isActive: true,
    description: 'Most capable Claude model, excellent for analysis',
  },
  {
    name: 'Claude 3 Sonnet',
    provider: 'anthropic',
    modelId: 'claude-3-sonnet-20240229',
    isActive: true,
    description: 'Balanced performance and cost',
  },
  {
    name: 'Gemini Pro',
    provider: 'google',
    modelId: 'gemini-pro',
    isActive: true,
    description: 'Google\'s advanced AI model',
  },
  {
    name: 'Grok',
    provider: 'xai',
    modelId: 'grok-beta',
    isActive: true,
    description: 'xAI\'s conversational AI model',
  },
];

const MODEL_PRESETS = [
  {
    name: 'Code Review',
    description: 'Compare code quality and suggestions across models',
    category: 'developer',
    promptTemplate: 'Review this code and suggest improvements:\n\n{code}',
    recommendedModels: JSON.stringify(['gpt-4', 'claude-3-opus-20240229']),
    isPublic: true,
  },
  {
    name: 'Bug Analysis',
    description: 'Get multiple perspectives on debugging',
    category: 'developer',
    promptTemplate: 'Analyze this error and suggest fixes:\n\n{error}',
    recommendedModels: JSON.stringify(['gpt-4', 'claude-3-sonnet-20240229', 'gemini-pro']),
    isPublic: true,
  },
  {
    name: 'Marketing Copy',
    description: 'Generate and compare marketing content',
    category: 'marketing',
    promptTemplate: 'Write compelling marketing copy for:\n\n{product}',
    recommendedModels: JSON.stringify(['gpt-4', 'claude-3-opus-20240229']),
    isPublic: true,
  },
  {
    name: 'SEO Content',
    description: 'Create SEO-optimized content',
    category: 'marketing',
    promptTemplate: 'Write SEO-optimized content about:\n\n{topic}',
    recommendedModels: JSON.stringify(['gpt-3.5-turbo', 'claude-3-sonnet-20240229']),
    isPublic: true,
  },
  {
    name: 'Blog Post',
    description: 'Generate blog post ideas and outlines',
    category: 'content',
    promptTemplate: 'Create a blog post outline for:\n\n{topic}',
    recommendedModels: JSON.stringify(['gpt-4', 'claude-3-opus-20240229', 'gemini-pro']),
    isPublic: true,
  },
  {
    name: 'Research Summary',
    description: 'Summarize research papers and articles',
    category: 'research',
    promptTemplate: 'Summarize this research:\n\n{text}',
    recommendedModels: JSON.stringify(['claude-3-opus-20240229', 'gpt-4']),
    isPublic: true,
  },
  {
    name: 'Data Analysis',
    description: 'Analyze data and provide insights',
    category: 'research',
    promptTemplate: 'Analyze this data and provide insights:\n\n{data}',
    recommendedModels: JSON.stringify(['gpt-4', 'claude-3-opus-20240229']),
    isPublic: true,
  },
  {
    name: 'Business Plan',
    description: 'Create business plans and strategies',
    category: 'business',
    promptTemplate: 'Create a business plan for:\n\n{idea}',
    recommendedModels: JSON.stringify(['gpt-4', 'claude-3-opus-20240229']),
    isPublic: true,
  },
];

async function seed() {
  console.log('🌱 Starting database seeding...\n');

  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL not found in environment variables');
    console.error('Please set DATABASE_URL in your .env file');
    process.exit(1);
  }

  let connection;
  try {
    // Create database connection
    connection = await mysql.createConnection(process.env.DATABASE_URL);
    const db = drizzle(connection);

    console.log('✓ Connected to database\n');

    // Seed AI Models
    console.log('Seeding AI models...');
    for (const model of AI_MODELS) {
      try {
        await connection.execute(
          `INSERT INTO ai_models (name, provider, modelId, isActive, description, createdAt, updatedAt) 
           VALUES (?, ?, ?, ?, ?, NOW(), NOW())
           ON DUPLICATE KEY UPDATE 
           name = VALUES(name),
           description = VALUES(description),
           isActive = VALUES(isActive),
           updatedAt = NOW()`,
          [model.name, model.provider, model.modelId, model.isActive, model.description]
        );
        console.log(`  ✓ ${model.name}`);
      } catch (error) {
        console.log(`  ! ${model.name} (already exists or error)`);
      }
    }

    console.log('\nSeeding model presets...');
    for (const preset of MODEL_PRESETS) {
      try {
        await connection.execute(
          `INSERT INTO model_presets (name, description, category, promptTemplate, recommendedModels, isPublic, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
           ON DUPLICATE KEY UPDATE
           description = VALUES(description),
           promptTemplate = VALUES(promptTemplate),
           recommendedModels = VALUES(recommendedModels),
           updatedAt = NOW()`,
          [
            preset.name,
            preset.description,
            preset.category,
            preset.promptTemplate,
            preset.recommendedModels,
            preset.isPublic,
          ]
        );
        console.log(`  ✓ ${preset.name}`);
      } catch (error) {
        console.log(`  ! ${preset.name} (already exists or error)`);
      }
    }

    console.log('\n✅ Database seeding completed successfully!');
    console.log(`\nSeeded:`);
    console.log(`  - ${AI_MODELS.length} AI models`);
    console.log(`  - ${MODEL_PRESETS.length} model presets`);
    console.log('\nYou can now start the development server with: pnpm dev');
  } catch (error) {
    console.error('\n❌ Error seeding database:');
    console.error(error.message);
    console.error('\nPlease check:');
    console.error('1. MySQL/TiDB is running');
    console.error('2. DATABASE_URL is correct in .env');
    console.error('3. Database schema has been created (run: pnpm db:push)');
    process.exit(1);
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

// Run the seed function
seed();
