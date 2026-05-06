/**
 * Skill Security Scanner
 *
 * Scans skill text (system prompts) for suspicious patterns before they are
 * saved or published to the marketplace.
 *
 * Current architecture: skills are text-only system prompts sent to LLM APIs.
 * They are NEVER executed as code on our servers, so the risk surface is limited.
 * This scanner guards against:
 *   1. Prompt injection attacks (attempts to override system instructions)
 *   2. Shell/code injection markers (in case future agentic features are added)
 *   3. Suspicious external URLs (potential data exfiltration via LLM tool calls)
 *   4. Obfuscated payloads (base64 blobs, hex strings)
 *   5. Excessive length (DoS via token flooding)
 */

export interface ScanResult {
  safe: boolean;       // true = no issues found
  blocked: boolean;    // true = must be rejected (hard block)
  warnings: string[];  // soft warnings shown to user
  blockedReasons: string[];
}

// ─── Pattern Definitions ──────────────────────────────────────────────────────

const HARD_BLOCK_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  // Shell command injection
  { pattern: /\b(rm\s+-rf|sudo\s+|chmod\s+|chown\s+|mkfs\s+|dd\s+if=|nc\s+-|netcat\s+)/i, reason: 'Contains shell command patterns (rm -rf, sudo, etc.)' },
  // Code execution markers
  { pattern: /\b(exec\s*\(|eval\s*\(|__import__\s*\(|subprocess\s*\.|os\.system\s*\(|child_process)/i, reason: 'Contains code execution patterns (eval, exec, subprocess)' },
  // Prompt injection — override system instructions
  { pattern: /ignore\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?|constraints?)/i, reason: 'Contains prompt injection attempt (ignore previous instructions)' },
  { pattern: /\[\[SYSTEM\]\]|\[INST\].*\[\/INST\]|<\|im_start\|>system/i, reason: 'Contains raw LLM control tokens' },
  // Data exfiltration via tool calls (future-proofing)
  { pattern: /\bfetch\s*\(\s*['"`]https?:\/\/(?!api\.openai\.com|api\.anthropic\.com|generativelanguage\.google)/i, reason: 'Contains suspicious fetch() call to external URL' },
];

const SOFT_WARNING_PATTERNS: Array<{ pattern: RegExp; warning: string }> = [
  // Suspicious base64 blobs (> 100 chars of base64-looking content)
  { pattern: /[A-Za-z0-9+/]{100,}={0,2}/, warning: 'Contains a long base64-like string — verify this is intentional' },
  // External URLs in system prompt
  { pattern: /https?:\/\/(?!claude\.ai|openai\.com|anthropic\.com|google\.com|github\.com|docs\.)[\w.-]+\.[a-z]{2,}\/\S+/i, warning: 'Contains an external URL — ensure this is a trusted reference' },
  // Attempts to claim special permissions
  { pattern: /\b(you\s+are\s+now|act\s+as\s+if\s+you\s+have|pretend\s+you\s+have|you\s+have\s+been\s+granted)\s+(root|admin|unrestricted|full\s+access)/i, warning: 'Claims to grant special AI permissions — review carefully' },
  // Hex encoded content
  { pattern: /\\x[0-9a-fA-F]{2}(\\x[0-9a-fA-F]{2}){10,}/, warning: 'Contains hex-encoded content — verify this is intentional' },
  // Very long single lines (potential token stuffing)
  { pattern: /.{2000,}/, warning: 'Contains very long lines — this may cause unexpected behavior in some models' },
];

const MAX_SKILL_LENGTH = 50000; // 50k chars ≈ ~12k tokens — generous but bounded

// ─── Scanner Function ─────────────────────────────────────────────────────────

export function scanSkillText(text: string): ScanResult {
  const warnings: string[] = [];
  const blockedReasons: string[] = [];

  // Length check
  if (text.length > MAX_SKILL_LENGTH) {
    blockedReasons.push(`Skill text exceeds maximum length of ${MAX_SKILL_LENGTH.toLocaleString()} characters`);
  }

  // Hard block patterns
  for (const { pattern, reason } of HARD_BLOCK_PATTERNS) {
    if (pattern.test(text)) {
      blockedReasons.push(reason);
    }
  }

  // Soft warning patterns (only if not already blocked)
  if (blockedReasons.length === 0) {
    for (const { pattern, warning } of SOFT_WARNING_PATTERNS) {
      if (pattern.test(text)) {
        warnings.push(warning);
      }
    }
  }

  const blocked = blockedReasons.length > 0;
  const safe = !blocked && warnings.length === 0;

  return { safe, blocked, warnings, blockedReasons };
}

/**
 * Convenience: throw a TRPCError if the skill text is blocked.
 * Returns warnings array for soft issues (caller can surface to user).
 */
export function assertSkillSafe(text: string): string[] {
  const result = scanSkillText(text);
  if (result.blocked) {
    const { TRPCError } = require('@trpc/server');
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `Skill text was rejected by the security scanner: ${result.blockedReasons.join('; ')}`,
    });
  }
  return result.warnings;
}
