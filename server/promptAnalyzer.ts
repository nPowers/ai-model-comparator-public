/**
 * Prompt Quality Analyzer
 * Analyzes prompts and provides quality scores with improvement suggestions
 */

export interface PromptScore {
  overall: number; // 0-100
  dimensions: {
    clarity: number;
    specificity: number;
    context: number;
    structure: number;
    actionability: number;
  };
  suggestions: string[];
  examples: string[];
  detectedIntent: string;
}

/**
 * Analyze prompt clarity
 * Checks for ambiguous language, unclear requests, and vague terms
 */
function analyzeClarity(prompt: string): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 100;

  // Check for vague terms
  const vagueTerms = ['something', 'anything', 'somehow', 'maybe', 'kind of', 'sort of', 'stuff', 'things'];
  const foundVague = vagueTerms.filter(term => prompt.toLowerCase().includes(term));
  if (foundVague.length > 0) {
    score -= foundVague.length * 10;
    issues.push(`Avoid vague terms: "${foundVague.join('", "')}"`);
  }

  // Check for multiple questions without clear priority
  const questionMarks = (prompt.match(/\?/g) || []).length;
  if (questionMarks > 2) {
    score -= 15;
    issues.push('Too many questions - focus on one clear request');
  }

  // Check for contradictory instructions
  const contradictions = [
    { words: ['brief', 'detailed'], penalty: 20 },
    { words: ['simple', 'comprehensive'], penalty: 20 },
    { words: ['quick', 'thorough'], penalty: 15 },
  ];
  
  for (const { words, penalty } of contradictions) {
    if (words.every(word => prompt.toLowerCase().includes(word))) {
      score -= penalty;
      issues.push(`Contradictory requirements: "${words.join('" and "')}"`);
    }
  }

  // Check minimum length
  if (prompt.length < 10) {
    score -= 30;
    issues.push('Prompt is too short - add more detail');
  }

  return { score: Math.max(0, score), issues };
}

/**
 * Analyze prompt specificity
 * Checks for concrete details, examples, and constraints
 */
function analyzeSpecificity(prompt: string): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 100;

  // Check for specific numbers, dates, or quantities
  const hasNumbers = /\d+/.test(prompt);
  if (!hasNumbers && prompt.length > 50) {
    score -= 15;
    issues.push('Add specific numbers, dates, or quantities if relevant');
  }

  // Check for format specifications
  const formatKeywords = ['format', 'style', 'tone', 'length', 'structure', 'output'];
  const hasFormatSpec = formatKeywords.some(kw => prompt.toLowerCase().includes(kw));
  if (!hasFormatSpec && prompt.length > 30) {
    score -= 20;
    issues.push('Specify desired format or output style');
  }

  // Check for examples
  const hasExamples = /example|such as|like|e\.g\.|for instance/i.test(prompt);
  if (!hasExamples && prompt.length > 100) {
    score -= 10;
    issues.push('Consider adding examples to clarify expectations');
  }

  // Check for constraints
  const hasConstraints = /must|should|need to|require|limit|maximum|minimum/i.test(prompt);
  if (!hasConstraints && prompt.length > 80) {
    score -= 15;
    issues.push('Define constraints or requirements');
  }

  return { score: Math.max(0, score), issues };
}

/**
 * Analyze prompt context
 * Checks for background information and necessary details
 */
function analyzeContext(prompt: string): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 100;

  // Check for pronouns without antecedents
  const pronouns = ['it', 'this', 'that', 'these', 'those', 'they', 'them'];
  const words = prompt.toLowerCase().split(/\s+/);
  const firstWord = words[0];
  
  if (pronouns.includes(firstWord)) {
    score -= 25;
    issues.push(`Starts with "${firstWord}" - provide context first`);
  }

  // Check for assumed knowledge
  const technicalAcronyms = prompt.match(/\b[A-Z]{2,}\b/g);
  if (technicalAcronyms && technicalAcronyms.length > 3) {
    score -= 10;
    issues.push('Define acronyms or technical terms');
  }

  // Check for audience specification
  const hasAudience = /for (beginners|experts|students|professionals|audience|readers)/i.test(prompt);
  if (!hasAudience && prompt.length > 100) {
    score -= 10;
    issues.push('Specify target audience level');
  }

  // Check for purpose statement
  const hasPurpose = /because|to|in order to|for the purpose of|goal is/i.test(prompt);
  if (!hasPurpose && prompt.length > 80) {
    score -= 15;
    issues.push('Explain the purpose or goal');
  }

  return { score: Math.max(0, score), issues };
}

/**
 * Analyze prompt structure
 * Checks for organization and logical flow
 */
function analyzeStructure(prompt: string): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 100;

  // Check for run-on sentences
  const sentences = prompt.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const longSentences = sentences.filter(s => s.split(/\s+/).length > 30);
  
  if (longSentences.length > 0) {
    score -= longSentences.length * 10;
    issues.push('Break long sentences into shorter ones');
  }

  // Check for paragraph structure (for longer prompts)
  if (prompt.length > 200 && !prompt.includes('\n')) {
    score -= 15;
    issues.push('Use paragraphs or line breaks for better organization');
  }

  // Check for logical markers
  const hasMarkers = /first|second|then|next|finally|additionally|furthermore/i.test(prompt);
  if (sentences.length > 3 && !hasMarkers) {
    score -= 10;
    issues.push('Use transition words to improve flow');
  }

  // Check for proper capitalization
  if (prompt === prompt.toLowerCase() && prompt.length > 20) {
    score -= 5;
    issues.push('Use proper capitalization');
  }

  return { score: Math.max(0, score), issues };
}

/**
 * Analyze prompt actionability
 * Checks if the prompt can produce useful outputs
 */
function analyzeActionability(prompt: string): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 100;

  // Check for action verbs
  const actionVerbs = [
    'write', 'create', 'generate', 'explain', 'analyze', 'compare',
    'list', 'describe', 'summarize', 'translate', 'convert', 'calculate',
    'design', 'develop', 'build', 'review', 'evaluate', 'recommend'
  ];
  
  const hasActionVerb = actionVerbs.some(verb => 
    new RegExp(`\\b${verb}\\b`, 'i').test(prompt)
  );
  
  if (!hasActionVerb) {
    score -= 30;
    issues.push('Start with a clear action verb (write, create, analyze, etc.)');
  }

  // Check for open-ended questions that are too broad
  const broadQuestions = ['what do you think', 'tell me about', 'anything about'];
  if (broadQuestions.some(q => prompt.toLowerCase().includes(q))) {
    score -= 20;
    issues.push('Make the request more specific and focused');
  }

  // Check for success criteria
  const hasCriteria = /should include|must have|need to|criteria|requirements/i.test(prompt);
  if (!hasCriteria && prompt.length > 100) {
    score -= 15;
    issues.push('Define success criteria or expected outcomes');
  }

  return { score: Math.max(0, score), issues };
}

/**
 * Detect prompt intent
 */
function detectIntent(prompt: string): string {
  const lower = prompt.toLowerCase();
  
  if (/\b(code|function|script|program|debug|implement)\b/i.test(prompt)) {
    return 'code';
  }
  if (/\b(write|essay|article|blog|content|story)\b/i.test(prompt)) {
    return 'writing';
  }
  if (/\b(analyze|analysis|evaluate|assess|compare)\b/i.test(prompt)) {
    return 'analysis';
  }
  if (/\b(explain|describe|what is|how does)\b/i.test(prompt)) {
    return 'explanation';
  }
  if (/\b(summarize|summary|tldr|brief)\b/i.test(prompt)) {
    return 'summarization';
  }
  if (/\b(translate|translation|convert)\b/i.test(prompt)) {
    return 'translation';
  }
  if (/\b(create|generate|design|build)\b/i.test(prompt)) {
    return 'creation';
  }
  if (/\b(list|enumerate|steps|how to)\b/i.test(prompt)) {
    return 'instruction';
  }
  
  return 'general';
}

/**
 * Generate improvement examples based on issues
 */
function generateExamples(prompt: string, intent: string, allIssues: string[]): string[] {
  const examples: string[] = [];
  
  // Add intent-specific examples
  switch (intent) {
    case 'code':
      examples.push('Instead of "write code", try: "Write a Python function that validates email addresses using regex, with error handling and unit tests"');
      break;
    case 'writing':
      examples.push('Instead of "write about AI", try: "Write a 500-word blog post explaining how transformers work in AI, targeted at software developers with no ML background"');
      break;
    case 'analysis':
      examples.push('Instead of "analyze this", try: "Analyze the pros and cons of microservices vs monolithic architecture for a startup with 5 developers, focusing on scalability and maintenance"');
      break;
  }
  
  // Add issue-specific examples
  if (allIssues.some(i => i.includes('vague'))) {
    examples.push('Replace vague terms with specific details: "something" → "a REST API endpoint", "somehow" → "using JWT authentication"');
  }
  
  if (allIssues.some(i => i.includes('format'))) {
    examples.push('Specify output format: Add "Format as a markdown table with columns for..."');
  }
  
  return examples.slice(0, 3); // Return top 3 examples
}

/**
 * Main analysis function
 */
export function analyzePrompt(prompt: string): PromptScore {
  if (!prompt || prompt.trim().length === 0) {
    return {
      overall: 0,
      dimensions: {
        clarity: 0,
        specificity: 0,
        context: 0,
        structure: 0,
        actionability: 0,
      },
      suggestions: ['Enter a prompt to get quality analysis'],
      examples: [],
      detectedIntent: 'none',
    };
  }

  const clarity = analyzeClarity(prompt);
  const specificity = analyzeSpecificity(prompt);
  const context = analyzeContext(prompt);
  const structure = analyzeStructure(prompt);
  const actionability = analyzeActionability(prompt);

  const dimensions = {
    clarity: clarity.score,
    specificity: specificity.score,
    context: context.score,
    structure: structure.score,
    actionability: actionability.score,
  };

  // Calculate weighted overall score
  const overall = Math.round(
    (clarity.score * 0.25) +
    (specificity.score * 0.20) +
    (context.score * 0.15) +
    (structure.score * 0.15) +
    (actionability.score * 0.25)
  );

  // Combine all suggestions
  const allIssues = [
    ...clarity.issues,
    ...specificity.issues,
    ...context.issues,
    ...structure.issues,
    ...actionability.issues,
  ];

  const intent = detectIntent(prompt);
  const examples = generateExamples(prompt, intent, allIssues);

  return {
    overall,
    dimensions,
    suggestions: allIssues.slice(0, 5), // Top 5 suggestions
    examples,
    detectedIntent: intent,
  };
}
