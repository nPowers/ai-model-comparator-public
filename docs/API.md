# AI Model Comparator API Documentation

## Overview

The AI Model Comparator provides a comprehensive REST API for programmatic access to multi-model AI comparison capabilities. The API uses tRPC for type-safe communication and supports both web and programmatic access.

## Base URL

```
https://your-domain.your-platform.example.com/api/trpc
```

## Authentication

### API Key Authentication

Generate an API key from the Settings page and include it in your requests:

```bash
curl -H "Authorization: Bearer amc_your_api_key_here" \
  https://your-domain.your-platform.example.com/api/trpc/query.submit
```

### Session Authentication

For web applications, authentication is handled via session cookies after OAuth login.

## Rate Limits

Rate limits are enforced based on your subscription tier:

| Tier | Daily Queries | Monthly Queries | Max Models per Query |
|------|--------------|-----------------|---------------------|
| Trial | 10 | 100 | 2 |
| Pro | 100 | 2,000 | 4 |
| Mega | 1,000 | 20,000 | 10 |
| Admin | Unlimited | Unlimited | 10 |

## Endpoints

### Query Submission

#### POST /query.submit

Submit a prompt to multiple AI models for comparison.

**Request:**

```json
{
  "prompt": "Explain quantum computing in simple terms",
  "modelIds": [1, 2, 3, 4],
  "slashCommand": "rank"
}
```

**Parameters:**

- `prompt` (string, required): The prompt to send to AI models (max 10,000 characters)
- `modelIds` (array of integers, required): IDs of models to query (1-10 models)
- `slashCommand` (string, optional): Either "rank" or "estimate" for specialized analysis

**Response:**

```json
{
  "queryId": 123,
  "success": true
}
```

### Get Query Results

#### GET /query.getResults

Retrieve results for a specific query.

**Request:**

```json
{
  "queryId": 123
}
```

**Response:**

```json
{
  "query": {
    "id": 123,
    "prompt": "Explain quantum computing",
    "status": "completed",
    "totalDurationMs": 3450
  },
  "responses": [
    {
      "id": 1,
      "modelId": 1,
      "response": "Quantum computing uses quantum mechanics...",
      "durationMs": 1200,
      "qualityScore": 87,
      "tokenCount": 150
    }
  ],
  "analysis": {
    "summary": "All models agree that quantum computing...",
    "agreements": ["Uses quantum mechanics", "Faster than classical"],
    "disagreements": ["Timeline for practical applications"],
    "rankings": [
      {
        "modelId": 1,
        "rank": 1,
        "score": 95,
        "reasoning": "Most comprehensive and accurate"
      }
    ]
  }
}
```

### Export Results

#### GET /query.export

Export query results in JSON, CSV, or Markdown format.

**Request:**

```json
{
  "queryId": 123,
  "format": "markdown"
}
```

**Parameters:**

- `queryId` (integer, required): ID of the query to export
- `format` (string, required): Export format - "json", "csv", or "markdown"

**Response:**

```json
{
  "content": "# AI Model Comparison Results\n\n...",
  "filename": "query-123.md",
  "mimeType": "text/markdown"
}
```

### List Models

#### GET /models.list

Get a list of available AI models.

**Response:**

```json
[
  {
    "id": 1,
    "name": "GPT-4",
    "provider": "openai",
    "modelId": "gpt-4",
    "isActive": true,
    "maxTokens": 8192
  },
  {
    "id": 2,
    "name": "Claude 3 Opus",
    "provider": "anthropic",
    "modelId": "claude-3-opus-20240229",
    "isActive": true,
    "maxTokens": 4096
  }
]
```

### Query History

#### GET /query.getHistory

Retrieve your query history.

**Request:**

```json
{
  "limit": 50
}
```

**Response:**

```json
[
  {
    "id": 123,
    "prompt": "Explain quantum computing",
    "status": "completed",
    "totalDurationMs": 3450,
    "createdAt": "2025-12-25T19:00:00Z",
    "selectedModels": ["1", "2", "3"]
  }
]
```

## Slash Commands

### /rank

Automatically ranks model responses based on quality metrics.

**Example:**

```json
{
  "prompt": "Which is better: Python or JavaScript?",
  "modelIds": [1, 2, 3],
  "slashCommand": "rank"
}
```

**Analysis Output:**

```json
{
  "rankings": [
    {
      "modelId": 1,
      "rank": 1,
      "score": 92,
      "reasoning": "Provided balanced comparison with specific use cases"
    },
    {
      "modelId": 2,
      "rank": 2,
      "score": 85,
      "reasoning": "Good overview but lacked specific examples"
    }
  ]
}
```

### /estimate

Generates consensus estimates from multiple models.

**Example:**

```json
{
  "prompt": "How many users will a typical SaaS have in year 1?",
  "modelIds": [1, 2, 3],
  "slashCommand": "estimate"
}
```

**Analysis Output:**

```json
{
  "estimateResult": {
    "value": "500-2000 users",
    "confidence": 75,
    "range": "100-5000",
    "reasoning": "Based on industry averages and growth patterns"
  }
}
```

## Error Handling

All API errors follow this format:

```json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": "Prompt exceeds maximum length of 10,000 characters"
  }
}
```

**Common Error Codes:**

- `BAD_REQUEST`: Invalid input parameters
- `UNAUTHORIZED`: Missing or invalid API key
- `FORBIDDEN`: Insufficient permissions
- `NOT_FOUND`: Resource not found
- `TOO_MANY_REQUESTS`: Rate limit exceeded
- `INTERNAL_SERVER_ERROR`: Server error

## Code Examples

### Python

```python
import requests

API_KEY = "amc_your_api_key_here"
BASE_URL = "https://your-domain.your-platform.example.com/api/trpc"

headers = {
    "Authorization": f"Bearer {API_KEY}",
    "Content-Type": "application/json"
}

# Submit query
response = requests.post(
    f"{BASE_URL}/query.submit",
    headers=headers,
    json={
        "prompt": "Explain machine learning",
        "modelIds": [1, 2, 3],
        "slashCommand": "rank"
    }
)

query_id = response.json()["queryId"]

# Get results
results = requests.get(
    f"{BASE_URL}/query.getResults",
    headers=headers,
    params={"queryId": query_id}
)

print(results.json())
```

### JavaScript/Node.js

```javascript
const API_KEY = "amc_your_api_key_here";
const BASE_URL = "https://your-domain.your-platform.example.com/api/trpc";

async function compareModels() {
  // Submit query
  const submitResponse = await fetch(`${BASE_URL}/query.submit`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      prompt: "Explain machine learning",
      modelIds: [1, 2, 3],
      slashCommand: "rank"
    })
  });

  const { queryId } = await submitResponse.json();

  // Get results
  const resultsResponse = await fetch(
    `${BASE_URL}/query.getResults?queryId=${queryId}`,
    {
      headers: {
        "Authorization": `Bearer ${API_KEY}`
      }
    }
  );

  const results = await resultsResponse.json();
  console.log(results);
}

compareModels();
```

### cURL

```bash
# Submit query
curl -X POST https://your-domain.your-platform.example.com/api/trpc/query.submit \
  -H "Authorization: Bearer amc_your_api_key_here" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Explain machine learning",
    "modelIds": [1, 2, 3],
    "slashCommand": "rank"
  }'

# Get results
curl https://your-domain.your-platform.example.com/api/trpc/query.getResults?queryId=123 \
  -H "Authorization: Bearer amc_your_api_key_here"
```

## Best Practices

1. **Cache Results**: Store query results locally to avoid redundant API calls
2. **Batch Queries**: Group similar prompts to maximize efficiency
3. **Handle Rate Limits**: Implement exponential backoff for rate limit errors
4. **Validate Input**: Check prompt length and model selection before submission
5. **Monitor Usage**: Track your API usage to stay within tier limits
6. **Secure Keys**: Never expose API keys in client-side code or public repositories

## Support

For API support and questions:
- Documentation: https://your-domain.your-platform.example.com/docs
- Email: support@your-domain.com
- GitHub Issues: https://github.com/your-org/ai-model-comparator
