import { describe, it, expect } from 'vitest';
import { sendEmail } from './email';

describe('SendGrid Email Service', () => {
  it('should have SENDGRID_API_KEY configured', () => {
    expect(process.env.SENDGRID_API_KEY).toBeDefined();
    expect(process.env.SENDGRID_API_KEY).toContain('SG.');
  });

  it('should have SENDGRID_FROM_EMAIL configured', () => {
    expect(process.env.SENDGRID_FROM_EMAIL).toBeDefined();
    expect(process.env.SENDGRID_FROM_EMAIL).toContain('@');
  });

  // Note: This test sends a real email - only run manually
  it.skip('should send a test email successfully', async () => {
    const result = await sendEmail({
      to: 'admin@your-domain.com',
      subject: 'SendGrid Test Email',
      text: 'This is a test email from AI Model Comparator',
      html: '<p>This is a test email from <strong>AI Model Comparator</strong></p>',
    });

    expect(result).toBe(true);
  }, 10000);
});
