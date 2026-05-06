import { describe, it, expect } from 'vitest';

describe('Email Domain Configuration', () => {
  it('should have VITE_APP_DOMAIN environment variable set', () => {
    const domain = process.env.VITE_APP_DOMAIN;
    expect(domain).toBeDefined();
    expect(domain).toBe('https://your-domain.com');
  });

  it('should generate correct verification URL', () => {
    const domain = process.env.VITE_APP_DOMAIN || 'http://localhost:3000';
    const code = '123456';
    const email = 'test@example.com';
    
    const verificationUrl = `${domain}/verify-code?code=${code}&email=${encodeURIComponent(email)}`;
    
    expect(verificationUrl).toContain('https://your-domain.com');
    expect(verificationUrl).toContain('/verify-code');
    expect(verificationUrl).toContain('code=123456');
    expect(verificationUrl).toContain('email=test%40example.com');
  });

  it('should not use localhost in production URLs', () => {
    const domain = process.env.VITE_APP_DOMAIN;
    expect(domain).not.toContain('localhost');
    expect(domain).not.toContain('127.0.0.1');
  });
});
