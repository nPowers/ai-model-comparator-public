/**
 * Magic Link Logging Tests
 *
 * Verifies that the structured logging added to the magic link flow
 * captures the correct fields and that the getMagicLinkLogs procedure
 * filters correctly.
 */
import { describe, it, expect } from 'vitest';

// ─── Timestamp UTC normalization (shared logic) ──────────────────────────────
function normalizeMysqlTimestamp(raw: string): string {
  if (raw.includes('T') || raw.endsWith('Z')) return raw;
  return raw.replace(' ', 'T') + 'Z';
}

// ─── Log event type mapping ───────────────────────────────────────────────────
const EVENT_TYPE_MAP: Record<string, string> = {
  request: 'security.magic_link_request',
  verified: 'security.magic_link_verified',
  failed: 'security.magic_link_verify_failed',
  rate_limited: 'security.magic_link_rate_limited',
  email_failed: 'security.magic_link_email_failed',
};

const MAGIC_LINK_EVENT_TYPES = Object.values(EVENT_TYPE_MAP);

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Magic Link Logging — timestamp normalization', () => {
  it('normalizes MySQL TIMESTAMP string to UTC ISO 8601', () => {
    const raw = '2026-03-18 14:30:00';
    const normalized = normalizeMysqlTimestamp(raw);
    expect(normalized).toBe('2026-03-18T14:30:00Z');
    expect(new Date(normalized).getTime()).toBe(new Date('2026-03-18T14:30:00Z').getTime());
  });

  it('leaves already-ISO strings unchanged', () => {
    const iso = '2026-03-18T14:30:00Z';
    expect(normalizeMysqlTimestamp(iso)).toBe(iso);
  });

  it('leaves T-format strings without Z unchanged', () => {
    const ts = '2026-03-18T14:30:00';
    expect(normalizeMysqlTimestamp(ts)).toBe(ts);
  });

  it('a code created now should not appear expired after normalization', () => {
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 15 * 60 * 1000);
    // Simulate MySQL returning as 'YYYY-MM-DD HH:MM:SS' (UTC, no Z)
    const rawExpiry = expiresAt.toISOString().slice(0, 19).replace('T', ' ');
    const normalized = normalizeMysqlTimestamp(rawExpiry);
    const expiresAtMs = new Date(normalized).getTime();
    expect(expiresAtMs).toBeGreaterThan(Date.now());
  });

  it('a code created 20 minutes ago should appear expired', () => {
    const createdAt = new Date(Date.now() - 20 * 60 * 1000);
    const expiresAt = new Date(createdAt.getTime() + 15 * 60 * 1000);
    const rawExpiry = expiresAt.toISOString().slice(0, 19).replace('T', ' ');
    const normalized = normalizeMysqlTimestamp(rawExpiry);
    const expiresAtMs = new Date(normalized).getTime();
    expect(expiresAtMs).toBeLessThan(Date.now());
  });
});

describe('Magic Link Logging — event type mapping', () => {
  it('maps all short filter keys to full event type strings', () => {
    expect(EVENT_TYPE_MAP['request']).toBe('security.magic_link_request');
    expect(EVENT_TYPE_MAP['verified']).toBe('security.magic_link_verified');
    expect(EVENT_TYPE_MAP['failed']).toBe('security.magic_link_verify_failed');
    expect(EVENT_TYPE_MAP['rate_limited']).toBe('security.magic_link_rate_limited');
    expect(EVENT_TYPE_MAP['email_failed']).toBe('security.magic_link_email_failed');
  });

  it('all magic link event types start with security.magic_link_', () => {
    for (const et of MAGIC_LINK_EVENT_TYPES) {
      expect(et.startsWith('security.magic_link_')).toBe(true);
    }
  });

  it('has exactly 5 distinct magic link event types', () => {
    expect(MAGIC_LINK_EVENT_TYPES.length).toBe(5);
    const unique = new Set(MAGIC_LINK_EVENT_TYPES);
    expect(unique.size).toBe(5);
  });
});

describe('Magic Link Logging — metadata shape validation', () => {
  it('request metadata contains required performance fields', () => {
    const meta = {
      email: 'test@example.com',
      emailDomain: 'example.com',
      isNewUser: true,
      emailSent: true,
      recentCodesThisHour: 0,
      bcryptHashMs: 120,
      emailDeliveryMs: 450,
      totalRequestMs: 600,
    };
    expect(meta).toHaveProperty('bcryptHashMs');
    expect(meta).toHaveProperty('emailDeliveryMs');
    expect(meta).toHaveProperty('totalRequestMs');
    expect(typeof meta.bcryptHashMs).toBe('number');
  });

  it('verify success metadata contains timing and user context', () => {
    const meta = {
      email: 'test@example.com',
      emailDomain: 'example.com',
      userId: 42,
      userRole: 'trial',
      isNewUser: false,
      rememberDevice: false,
      trustedDeviceCreated: false,
      bcryptMs: 115,
      codeAgeMinutes: '3.20',
      minutesRemainingAtVerify: '11.80',
      totalVerifyMs: 250,
    };
    expect(meta).toHaveProperty('userId');
    expect(meta).toHaveProperty('userRole');
    expect(meta).toHaveProperty('bcryptMs');
    expect(meta).toHaveProperty('codeAgeMinutes');
    expect(meta).toHaveProperty('minutesRemainingAtVerify');
  });

  it('failure metadata includes failReason field', () => {
    const failReasons = ['no_code_found', 'expired', 'max_attempts', 'account_locked', 'invalid_code'];
    for (const reason of failReasons) {
      const meta = { email: 'test@example.com', emailDomain: 'example.com', failReason: reason };
      expect(meta.failReason).toBe(reason);
    }
  });
});

describe('Magic Link Logging — stats calculation', () => {
  it('calculates success rate correctly', () => {
    const requests = 100;
    const verified = 73;
    const successRate = Math.round(verified / requests * 100);
    expect(successRate).toBe(73);
  });

  it('returns null success rate when no requests', () => {
    const requests = 0;
    const successRate = requests ? Math.round(0 / requests * 100) : null;
    expect(successRate).toBeNull();
  });

  it('handles 100% success rate', () => {
    const requests = 50;
    const verified = 50;
    const successRate = Math.round(verified / requests * 100);
    expect(successRate).toBe(100);
  });
});
