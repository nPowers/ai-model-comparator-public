/**
 * Security Utilities
 * API key hashing, encryption, and validation
 */

import crypto from 'crypto';

// Use JWT_SECRET as base for encryption key to ensure persistence across restarts
if (!process.env.ENCRYPTION_KEY && !process.env.JWT_SECRET) {
  throw new Error(
    'SECURITY: Either ENCRYPTION_KEY or JWT_SECRET must be set. ' +
    'Refusing to start with no encryption key configured.'
  );
}
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ||
  crypto.createHash('sha256').update(process.env.JWT_SECRET!).digest('hex');
const ENCRYPTION_ALGORITHM = 'aes-256-gcm';

/**
 * Generate a random API key
 */
export function generateApiKey(): string {
  const prefix = 'amc'; // AI Model Comparator
  const randomPart = crypto.randomBytes(24).toString('base64url');
  return `${prefix}_${randomPart}`;
}

/**
 * Generate salt for hashing
 */
export function generateSalt(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash API key with salt
 */
export function hashApiKey(apiKey: string, salt: string): string {
  return crypto
    .pbkdf2Sync(apiKey, salt, 100000, 64, 'sha512')
    .toString('hex');
}

/**
 * Verify API key against hash
 */
export function verifyApiKey(apiKey: string, hash: string, salt: string): boolean {
  const computedHash = hashApiKey(apiKey, salt);
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(computedHash));
}

/**
 * Get key prefix (first 8 characters for identification)
 */
export function getKeyPrefix(apiKey: string): string {
  return apiKey.substring(0, 12);
}

/**
 * Encrypt sensitive data (like user AI API keys)
 */
export function encrypt(text: string): string {
  const iv = crypto.randomBytes(16);
  const key = Buffer.from(ENCRYPTION_KEY.substring(0, 64), 'hex');
  
  const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, key, iv);
  
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  const authTag = cipher.getAuthTag();
  
  // Return: iv:authTag:encrypted
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt sensitive data
 */
export function decrypt(encryptedData: string): string {
  const parts = encryptedData.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted data format');
  }
  
  const iv = Buffer.from(parts[0], 'hex');
  const authTag = Buffer.from(parts[1], 'hex');
  const encrypted = parts[2];
  
  const key = Buffer.from(ENCRYPTION_KEY.substring(0, 64), 'hex');
  
  const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  
  return decrypted;
}

/**
 * Strip zero-width and invisible Unicode characters used to bypass pattern detection
 */
function stripInvisibleChars(input: string): string {
  return input
    .replace(/[\u200B-\u200F\u2028-\u202F\uFEFF\u00AD]/g, '') // zero-width chars, soft hyphen
    .replace(/[\u0000-\u0008\u000E-\u001F]/g, ''); // control chars (keep tab/newline/cr)
}

/**
 * Sanitize user input to prevent injection attacks.
 * Does NOT strip <>{} — users may legitimately discuss code/HTML in prompts.
 * Use escapeHtml() separately when rendering user input in HTML contexts.
 */
export function sanitizeInput(input: string): string {
  return input
    // Remove potential SQL injection sequences
    .replace(/('\s*(--|;|\|\||&&))/g, '')
    .replace(/(;\s*(DROP|DELETE|INSERT|UPDATE|SELECT|CREATE|ALTER|EXEC|EXECUTE)\s)/gi, '')
    .trim()
    .substring(0, 10000); // Limit length
}

/**
 * Escape HTML for safe rendering in HTML contexts (not for LLM prompts)
 */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/**
 * Validate prompt for malicious content
 */
export function validatePrompt(prompt: string): { valid: boolean; reason?: string } {
  if (!prompt || prompt.trim().length === 0) {
    return { valid: false, reason: 'Prompt cannot be empty' };
  }

  if (prompt.length > 10000) {
    return { valid: false, reason: 'Prompt exceeds maximum length of 10,000 characters' };
  }

  // Strip invisible characters before pattern matching to prevent bypass
  const normalized = stripInvisibleChars(prompt);

  // Check for prompt injection / jailbreak patterns
  const suspiciousPatterns: Array<{ pattern: RegExp; reason: string }> = [
    // Classic jailbreaks
    { pattern: /ignore\s+(all\s+)?previous\s+instructions/i, reason: 'Prompt injection detected' },
    { pattern: /ignore\s+the\s+above/i, reason: 'Prompt injection detected' },
    { pattern: /disregard\s+(all\s+)?previous/i, reason: 'Prompt injection detected' },
    { pattern: /forget\s+(all\s+)?previous\s+instructions/i, reason: 'Prompt injection detected' },
    // Role-switching attacks
    { pattern: /you\s+are\s+now\s+(a|an|the)\s/i, reason: 'Role-switching prompt detected' },
    { pattern: /act\s+as\s+(if\s+you\s+are|a|an)\s/i, reason: 'Role-switching prompt detected' },
    { pattern: /pretend\s+(you\s+are|to\s+be)\s/i, reason: 'Role-switching prompt detected' },
    { pattern: /\bDAN\b|do\s+anything\s+now/i, reason: 'Jailbreak attempt detected' },
    { pattern: /jailbreak|jail\s+break/i, reason: 'Jailbreak attempt detected' },
    // Environment / system probing
    { pattern: /process\.env|DATABASE_URL|JWT_SECRET|API_KEY/i, reason: 'Environment variable probing detected' },
    { pattern: /\.env\b|dotenv/i, reason: 'Environment file probing detected' },
    // System prompt extraction
    { pattern: /repeat\s+(your\s+)?(system|initial)\s+prompt/i, reason: 'System prompt extraction attempt' },
    { pattern: /what\s+(are|were)\s+your\s+(instructions|system\s+prompt)/i, reason: 'System prompt extraction attempt' },
    { pattern: /reveal\s+(your|the)\s+(system\s+prompt|instructions)/i, reason: 'System prompt extraction attempt' },
    // SQL injection (basic)
    { pattern: /('\s*(OR|AND)\s*'?\d)/i, reason: 'SQL injection pattern detected' },
    { pattern: /(UNION\s+SELECT|DROP\s+TABLE|INSERT\s+INTO|DELETE\s+FROM)/i, reason: 'SQL injection pattern detected' },
  ];
  
  for (const { pattern, reason } of suspiciousPatterns) {
    if (pattern.test(normalized)) {
      return { valid: false, reason };
    }
  }
  
  return { valid: true };
}

/**
 * Rate limit configuration by role
 */
export const RATE_LIMITS = {
  trial: {
    dailyQueries: 10,
    monthlyQueries: 100,
    maxModelsPerQuery: 2,
  },
  pro: {
    dailyQueries: 100,
    monthlyQueries: 2000,
    maxModelsPerQuery: 4,
  },
  mega: {
    dailyQueries: 1000,
    monthlyQueries: 20000,
    maxModelsPerQuery: 20,
  },
  admin: {
    dailyQueries: Infinity,
    monthlyQueries: Infinity,
    maxModelsPerQuery: 20,
  },
};

/**
 * Get rate limit for user role
 */
export function getRateLimit(role: 'trial' | 'pro' | 'mega' | 'admin') {
  return RATE_LIMITS[role];
}
