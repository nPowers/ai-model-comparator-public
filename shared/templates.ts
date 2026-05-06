export interface QueryTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  prompt: string;
  suggestedModels: string[]; // provider names
  slashCommand?: 'rank' | 'estimate';
  tags: string[];
}

export const TEMPLATE_CATEGORIES = [
  'Developer',
  'Marketing',
  'Content',
  'Research',
  'Business',
  'General',
] as const;

export const QUERY_TEMPLATES: QueryTemplate[] = [
  // Developer Templates
  {
    id: 'code-review',
    name: 'Code Review',
    category: 'Developer',
    description: 'Get comprehensive code review feedback from multiple AI models',
    prompt: '/rank Review this code for best practices, potential bugs, and improvements:\n\n[Paste your code here]',
    suggestedModels: ['openai', 'anthropic'],
    slashCommand: 'rank',
    tags: ['code', 'review', 'debugging'],
  },
  {
    id: 'debug-assistant',
    name: 'Debug Assistant',
    category: 'Developer',
    description: 'Identify and fix bugs with AI-powered debugging',
    prompt: 'Help me debug this issue:\n\nError: [Paste error message]\n\nCode: [Paste relevant code]\n\nWhat I\'ve tried: [Describe attempts]',
    suggestedModels: ['openai', 'anthropic', 'google'],
    tags: ['debugging', 'error', 'troubleshooting'],
  },
  {
    id: 'architecture-design',
    name: 'Architecture Design',
    category: 'Developer',
    description: 'Get system architecture recommendations',
    prompt: '/rank Design a scalable architecture for: [Describe your system requirements, expected load, and constraints]',
    suggestedModels: ['openai', 'anthropic'],
    slashCommand: 'rank',
    tags: ['architecture', 'design', 'scalability'],
  },
  {
    id: 'api-design',
    name: 'API Design',
    category: 'Developer',
    description: 'Design RESTful or GraphQL APIs',
    prompt: 'Design an API for: [Describe your application needs]\n\nInclude:\n- Endpoints/queries\n- Request/response formats\n- Authentication approach\n- Rate limiting strategy',
    suggestedModels: ['openai', 'anthropic'],
    tags: ['api', 'rest', 'graphql'],
  },
  {
    id: 'algorithm-optimization',
    name: 'Algorithm Optimization',
    category: 'Developer',
    description: 'Optimize algorithms for performance',
    prompt: '/rank Optimize this algorithm for better time/space complexity:\n\n[Paste algorithm]\n\nCurrent complexity: [e.g., O(n²)]\nTarget: [e.g., O(n log n)]',
    suggestedModels: ['openai', 'anthropic', 'google'],
    slashCommand: 'rank',
    tags: ['algorithm', 'optimization', 'performance'],
  },

  // Marketing Templates
  {
    id: 'content-ideation',
    name: 'Content Ideation',
    category: 'Marketing',
    description: 'Generate content ideas for your marketing campaigns',
    prompt: 'Generate 10 content ideas for:\n\nTarget audience: [Describe audience]\nProduct/service: [Describe offering]\nGoals: [e.g., brand awareness, lead generation]\nTone: [e.g., professional, casual, humorous]',
    suggestedModels: ['openai', 'anthropic', 'google'],
    tags: ['content', 'ideas', 'brainstorming'],
  },
  {
    id: 'seo-optimizer',
    name: 'SEO Content Optimizer',
    category: 'Marketing',
    description: 'Optimize content for search engines',
    prompt: '/rank Optimize this content for SEO:\n\n[Paste content]\n\nTarget keyword: [keyword]\nTarget audience: [audience]\n\nProvide:\n- SEO score\n- Improvement suggestions\n- Meta description\n- Title tag',
    suggestedModels: ['openai', 'anthropic'],
    slashCommand: 'rank',
    tags: ['seo', 'optimization', 'content'],
  },
  {
    id: 'ad-copy',
    name: 'Ad Copy Generator',
    category: 'Marketing',
    description: 'Create compelling ad copy for various platforms',
    prompt: 'Create ad copy for:\n\nPlatform: [Google Ads, Facebook, LinkedIn, etc.]\nProduct: [Describe product]\nTarget audience: [Describe audience]\nKey benefit: [Main selling point]\nCall to action: [Desired action]\n\nProvide 3 variations.',
    suggestedModels: ['openai', 'anthropic'],
    tags: ['advertising', 'copywriting', 'marketing'],
  },
  {
    id: 'email-campaign',
    name: 'Email Campaign',
    category: 'Marketing',
    description: 'Design email marketing campaigns',
    prompt: 'Create an email campaign for:\n\nGoal: [e.g., product launch, newsletter, promotion]\nAudience: [Describe recipients]\nKey message: [Main point]\n\nInclude:\n- Subject line (3 options)\n- Preview text\n- Email body\n- Call to action',
    suggestedModels: ['openai', 'anthropic'],
    tags: ['email', 'campaign', 'marketing'],
  },
  {
    id: 'social-media-strategy',
    name: 'Social Media Strategy',
    category: 'Marketing',
    description: 'Develop social media content strategy',
    prompt: '/rank Create a 30-day social media strategy for:\n\nBrand: [Brand name]\nPlatforms: [e.g., Twitter, LinkedIn, Instagram]\nGoals: [e.g., engagement, followers, conversions]\nTarget audience: [Describe audience]',
    suggestedModels: ['openai', 'anthropic', 'google'],
    slashCommand: 'rank',
    tags: ['social media', 'strategy', 'content'],
  },

  // Content Templates
  {
    id: 'blog-post',
    name: 'Blog Post Writer',
    category: 'Content',
    description: 'Write comprehensive blog posts',
    prompt: 'Write a blog post about: [Topic]\n\nTarget audience: [Describe readers]\nTone: [e.g., informative, conversational]\nLength: [e.g., 1000 words]\nKey points to cover: [List main points]\n\nInclude:\n- Engaging introduction\n- Structured sections\n- Conclusion with CTA',
    suggestedModels: ['openai', 'anthropic'],
    tags: ['blog', 'writing', 'content'],
  },
  {
    id: 'technical-documentation',
    name: 'Technical Documentation',
    category: 'Content',
    description: 'Create clear technical documentation',
    prompt: 'Create technical documentation for: [Feature/API/System]\n\nAudience: [e.g., developers, end-users]\n\nInclude:\n- Overview\n- Prerequisites\n- Step-by-step instructions\n- Code examples\n- Troubleshooting\n- FAQs',
    suggestedModels: ['openai', 'anthropic'],
    tags: ['documentation', 'technical', 'writing'],
  },
  {
    id: 'product-description',
    name: 'Product Description',
    category: 'Content',
    description: 'Write compelling product descriptions',
    prompt: '/rank Write a product description for:\n\nProduct: [Product name]\nFeatures: [List key features]\nBenefits: [List benefits]\nTarget customer: [Describe ideal customer]\nUnique selling point: [What makes it special]\n\nTone: [e.g., professional, enthusiastic]',
    suggestedModels: ['openai', 'anthropic', 'google'],
    slashCommand: 'rank',
    tags: ['product', 'description', 'ecommerce'],
  },

  // Research Templates
  {
    id: 'research-synthesis',
    name: 'Research Synthesizer',
    category: 'Research',
    description: 'Synthesize research findings into actionable insights',
    prompt: 'Synthesize these research findings:\n\n[Paste research data/findings]\n\nProvide:\n- Key findings summary\n- Patterns and trends\n- Actionable insights\n- Recommendations',
    suggestedModels: ['openai', 'anthropic', 'google'],
    tags: ['research', 'analysis', 'synthesis'],
  },
  {
    id: 'data-interpretation',
    name: 'Data Interpreter',
    category: 'Research',
    description: 'Interpret data and statistics',
    prompt: '/estimate Analyze this data:\n\n[Paste data or describe dataset]\n\nQuestions to answer:\n1. [Question 1]\n2. [Question 2]\n3. [Question 3]\n\nProvide statistical insights and visualizations recommendations.',
    suggestedModels: ['openai', 'anthropic', 'google'],
    slashCommand: 'estimate',
    tags: ['data', 'statistics', 'analysis'],
  },
  {
    id: 'literature-review',
    name: 'Literature Review',
    category: 'Research',
    description: 'Conduct literature reviews',
    prompt: 'Conduct a literature review on: [Topic]\n\nFocus areas:\n- [Area 1]\n- [Area 2]\n- [Area 3]\n\nProvide:\n- Overview of current research\n- Key findings\n- Research gaps\n- Future directions',
    suggestedModels: ['openai', 'anthropic'],
    tags: ['literature', 'review', 'academic'],
  },

  // Business Templates
  {
    id: 'business-strategy',
    name: 'Strategy Consultant',
    category: 'Business',
    description: 'Develop business strategies',
    prompt: '/rank Develop a strategy for:\n\nBusiness: [Company/product]\nGoal: [e.g., market expansion, cost reduction]\nCurrent situation: [Describe current state]\nConstraints: [Budget, time, resources]\n\nProvide:\n- Strategic options\n- Pros/cons analysis\n- Recommended approach\n- Implementation roadmap',
    suggestedModels: ['openai', 'anthropic'],
    slashCommand: 'rank',
    tags: ['strategy', 'business', 'consulting'],
  },
  {
    id: 'market-analysis',
    name: 'Market Analyst',
    category: 'Business',
    description: 'Analyze market opportunities',
    prompt: 'Analyze the market for: [Product/service]\n\nIndustry: [Industry name]\nTarget market: [Describe market]\n\nProvide:\n- Market size and growth\n- Key competitors\n- Market trends\n- Opportunities and threats\n- Entry strategy',
    suggestedModels: ['openai', 'anthropic', 'google'],
    tags: ['market', 'analysis', 'business'],
  },
  {
    id: 'financial-projection',
    name: 'Financial Projections',
    category: 'Business',
    description: 'Create financial projections',
    prompt: '/estimate Create 3-year financial projections for:\n\nBusiness model: [Describe model]\nRevenue streams: [List streams]\nCost structure: [Major costs]\nInitial assumptions: [Key assumptions]\n\nProvide:\n- Revenue projections\n- Cost projections\n- Profitability timeline\n- Key metrics',
    suggestedModels: ['openai', 'anthropic'],
    slashCommand: 'estimate',
    tags: ['finance', 'projections', 'business'],
  },

  // General Templates
  {
    id: 'general-comparison',
    name: 'General Comparison',
    category: 'General',
    description: 'Compare anything across multiple AI models',
    prompt: '/rank Compare: [Option A] vs [Option B]\n\nCriteria:\n- [Criterion 1]\n- [Criterion 2]\n- [Criterion 3]\n\nProvide detailed comparison and recommendation.',
    suggestedModels: ['openai', 'anthropic', 'google', 'xai'],
    slashCommand: 'rank',
    tags: ['comparison', 'analysis', 'decision'],
  },
  {
    id: 'brainstorming',
    name: 'Brainstorming Session',
    category: 'General',
    description: 'Generate creative ideas',
    prompt: 'Brainstorm ideas for: [Topic/problem]\n\nContext: [Provide background]\nConstraints: [Any limitations]\nGoals: [What you want to achieve]\n\nGenerate at least 10 diverse ideas.',
    suggestedModels: ['openai', 'anthropic', 'google'],
    tags: ['brainstorming', 'creativity', 'ideas'],
  },
  {
    id: 'problem-solving',
    name: 'Problem Solver',
    category: 'General',
    description: 'Solve complex problems',
    prompt: '/rank Help me solve this problem:\n\nProblem: [Describe problem]\nContext: [Background information]\nConstraints: [Limitations]\nWhat I\'ve tried: [Previous attempts]\n\nProvide:\n- Problem analysis\n- Multiple solution approaches\n- Recommended solution\n- Implementation steps',
    suggestedModels: ['openai', 'anthropic', 'google'],
    slashCommand: 'rank',
    tags: ['problem-solving', 'analysis', 'solutions'],
  },
];
