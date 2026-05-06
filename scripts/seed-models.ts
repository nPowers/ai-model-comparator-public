import { drizzle } from 'drizzle-orm/mysql2';
import { aiModels } from '../drizzle/schema';

const db = drizzle(process.env.DATABASE_URL!);

const models = [
  { name: 'GPT-4', provider: 'openai', modelId: 'gpt-4', isActive: true, maxTokens: 8192 },
  { name: 'GPT-3.5 Turbo', provider: 'openai', modelId: 'gpt-3.5-turbo', isActive: true, maxTokens: 4096 },
  { name: 'Claude 3 Opus', provider: 'anthropic', modelId: 'claude-3-opus-20240229', isActive: true, maxTokens: 4096 },
  { name: 'Claude 3 Sonnet', provider: 'anthropic', modelId: 'claude-3-sonnet-20240229', isActive: true, maxTokens: 4096 },
  { name: 'Gemini Pro', provider: 'google', modelId: 'gemini-pro', isActive: true, maxTokens: 4096 },
  { name: 'Grok', provider: 'xai', modelId: 'grok-beta', isActive: true, maxTokens: 4096 },
];

async function seed() {
  console.log('Seeding AI models...');
  
  for (const model of models) {
    await db.insert(aiModels).values(model).onDuplicateKeyUpdate({ set: model });
  }
  
  console.log(`✅ Seeded ${models.length} AI models`);
  process.exit(0);
}

seed().catch((error) => {
  console.error('❌ Seeding failed:', error);
  process.exit(1);
});
