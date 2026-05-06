# AI Model Comparator

A comprehensive platform for comparing responses from multiple AI models simultaneously with advanced analysis, quality scoring, and consensus detection.

## Features

### Core Capabilities

- **Asynchronous Multi-Model Querying**: Send prompts to OpenAI GPT-4, Anthropic Claude, Google Gemini, and xAI Grok simultaneously
- **Slash Commands**: Use `/rank` for automated ranking or `/estimate` for consensus estimates
- **Quality Scoring**: Automated evaluation of completeness, clarity, and relevance
- **Consensus Detection**: AI-powered identification of agreements and disagreements
- **Response Timing**: Precise millisecond-level performance metrics
- **Export Functionality**: Download results in JSON, CSV, or Markdown formats

### Advanced Features

- **Batch Query Comparison**: Compare multiple prompts across models to identify patterns
- **Custom Scoring Weights**: Define your own quality metrics and weights
- **Model Performance Analytics**: Track which models perform best for different query types
- **Query History**: Full searchable history with filtering and analysis
- **API Access**: RESTful API for programmatic access and IDE integration

### Security & Administration

- **Role-Based Access Control**: Trial, Pro, Mega, and Admin tiers with different limits
- **API Key Management**: Secure hashed API keys with salt for external access
- **Encrypted Storage**: User AI API keys stored with AES-256-GCM encryption
- **Rate Limiting**: Three-tier rate limiting to prevent abuse
- **Admin Dashboard**: User management, system stats, and AI-powered error explanations

## Quick Start

### For Users

1. **Sign Up**: Create a free trial account at https://your-domain.your-platform.example.com
2. **Configure API Keys**: Add your OpenAI, Anthropic, Google, or xAI API keys in Settings
3. **Start Comparing**: Enter a prompt, select models, and click Submit
4. **View Results**: See side-by-side comparisons with quality scores and consensus analysis

### For Developers

1. **Generate API Key**: Go to Settings → API Keys and generate a new key
2. **Install Client Library** (optional):
   ```bash
   npm install @your-org/ai-comparator-client
   ```
3. **Make Your First Request**:
   ```javascript
   const response = await fetch('https://your-domain.your-platform.example.com/api/trpc/query.submit', {
     method: 'POST',
     headers: {
       'Authorization': 'Bearer amc_your_api_key',
       'Content-Type': 'application/json'
     },
     body: JSON.stringify({
       prompt: 'Explain quantum computing',
       modelIds: [1, 2, 3]
     })
   });
   ```

## Slash Commands

### /rank

Automatically ranks model responses based on quality, accuracy, and relevance.

**Example:**
```
/rank Which programming language is best for web development?
```

**Output:**
- Ranked list of models with scores (0-100)
- Detailed reasoning for each ranking
- Quality metrics breakdown

### /estimate

Generates consensus estimates from multiple models with confidence scores.

**Example:**
```
/estimate How many users will my SaaS have in year 1?
```

**Output:**
- Consensus estimate value
- Confidence level (0-100%)
- Range of estimates
- Reasoning and methodology

## Pricing

| Plan | Price | Daily Queries | Models per Query | Features |
|------|-------|---------------|------------------|----------|
| **Trial** | Free | 10 | 2 | Basic features, quality scoring, consensus analysis |
| **Pro** | $19/mo | 100 | 4 | Advanced analytics, export, priority support, custom scoring |
| **Mega** | $49/mo | 1,000 | 10 | Batch comparisons, API access, team collaboration, performance tracking |

## Architecture

### Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS 4, shadcn/ui
- **Backend**: Node.js, Express, tRPC 11
- **Database**: MySQL/TiDB with Drizzle ORM
- **AI Integration**: Direct API calls to OpenAI, Anthropic, Google, xAI
- **Authentication**: OAuth 2.0 with JWT sessions
- **Hosting**: Manus Platform with auto-scaling

### Database Schema

- **users**: User accounts with role-based access
- **apiKeys**: Hashed API keys for external access
- **aiModels**: Available AI model configurations
- **userModelKeys**: Encrypted user AI API keys
- **queries**: Query history and metadata
- **responses**: Individual model responses
- **analyses**: Consensus detection and ranking results
- **rateLimits**: Usage tracking and enforcement
- **errorLogs**: System errors with AI explanations
- **systemStats**: Daily statistics for monitoring

## API Documentation

Full API documentation is available at [docs/API.md](./API.md).

### Quick Reference

```bash
# Submit query
POST /api/trpc/query.submit
{
  "prompt": "Your prompt here",
  "modelIds": [1, 2, 3],
  "slashCommand": "rank"
}

# Get results
GET /api/trpc/query.getResults?queryId=123

# Export results
GET /api/trpc/query.export?queryId=123&format=markdown

# List models
GET /api/trpc/models.list
```

## Development

### Prerequisites

- Node.js 22+
- MySQL 8+ or TiDB
- API keys for OpenAI, Anthropic, Google, and/or xAI

### Local Setup

1. **Clone the repository**:
   ```bash
   git clone https://github.com/your-org/ai-model-comparator.git
   cd ai-model-comparator
   ```

2. **Install dependencies**:
   ```bash
   pnpm install
   ```

3. **Configure environment**:
   ```bash
   cp .env.example .env
   # Edit .env with your database URL and secrets
   ```

4. **Run database migrations**:
   ```bash
   pnpm db:push
   ```

5. **Start development server**:
   ```bash
   pnpm dev
   ```

6. **Open browser**:
   ```
   http://localhost:3000
   ```

### Testing

```bash
# Run all tests
pnpm test

# Run specific test file
pnpm test server/analysis.test.ts

# Run with coverage
pnpm test --coverage
```

### Building for Production

```bash
# Build frontend and backend
pnpm build

# Start production server
pnpm start
```

## Use Cases

### For Developers

- **Code Review**: Compare code suggestions from multiple AI models
- **Documentation**: Get diverse perspectives on technical documentation
- **Debugging**: Cross-check error explanations and solutions
- **Architecture Decisions**: Evaluate trade-offs from different AI viewpoints

### For Researchers

- **Literature Review**: Compare summaries of research papers
- **Hypothesis Testing**: Get multiple perspectives on research questions
- **Data Analysis**: Cross-validate statistical interpretations
- **Grant Writing**: Compare different approaches to proposal writing

### For Content Creators

- **Content Ideas**: Generate and compare content concepts
- **SEO Optimization**: Compare keyword and meta description suggestions
- **Tone Analysis**: Evaluate different writing styles and tones
- **Fact Checking**: Cross-reference information across models

### For Business

- **Market Research**: Compare market analysis from different AI perspectives
- **Strategy Planning**: Evaluate business strategies and recommendations
- **Customer Support**: Compare response quality for support queries
- **Product Descriptions**: Generate and rank product copy variations

## Roadmap

### Q1 2026

- [ ] Real-time streaming responses
- [ ] Custom model fine-tuning integration
- [ ] Team collaboration features
- [ ] Advanced visualization dashboard

### Q2 2026

- [ ] Multi-language support
- [ ] Voice input/output
- [ ] Mobile applications (iOS/Android)
- [ ] Integration marketplace

### Q3 2026

- [ ] Self-hosted enterprise version
- [ ] Advanced analytics and reporting
- [ ] Custom model training
- [ ] Webhook notifications

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

### Development Workflow

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## Security

### Reporting Vulnerabilities

Please report security vulnerabilities to security@your-domain.com. Do not open public issues for security concerns.

### Security Features

- API keys hashed with PBKDF2 (100,000 iterations, SHA-512)
- User AI keys encrypted with AES-256-GCM
- Rate limiting to prevent abuse
- Input validation and sanitization
- SQL injection prevention via parameterized queries
- XSS protection via React's built-in escaping

## License

MIT License - see [LICENSE](../LICENSE) for details

## Support

- **Documentation**: https://your-domain.your-platform.example.com/docs
- **Email**: support@your-domain.com
- **Discord**: https://discord.gg/your-server
- **GitHub Issues**: https://github.com/your-org/ai-model-comparator/issues

## Acknowledgments

- Built with [Manus Platform](https://your-platform.example.com)
- UI components from [shadcn/ui](https://ui.shadcn.com)
- Icons from [Lucide](https://lucide.dev)
- Inspired by [theMultiplicity.ai](https://themultiplicity.ai)

---

**Made with ❤️ by the AI Comparator Team**
