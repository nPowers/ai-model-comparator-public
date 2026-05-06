import sgMail from '@sendgrid/mail';

// Initialize SendGrid with API key from environment
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
const FROM_EMAIL = process.env.SENDGRID_FROM_EMAIL || 'admin@your-domain.com';

if (!SENDGRID_API_KEY) {
  console.warn('[Email] SENDGRID_API_KEY not configured - emails will not be sent');
} else {
  sgMail.setApiKey(SENDGRID_API_KEY);
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Send an email using SendGrid
 */
export async function sendEmail(options: SendEmailOptions): Promise<boolean> {
  if (!SENDGRID_API_KEY) {
    console.error('[Email] Cannot send email - SENDGRID_API_KEY not configured');
    return false;
  }

  try {
    const msg = {
      to: options.to,
      from: FROM_EMAIL,
      subject: options.subject,
      text: options.text,
      html: options.html,
    };

    await sgMail.send(msg);
    console.log(`[Email] Sent email to ${options.to}: ${options.subject}`);
    return true;
  } catch (error) {
    console.error('[Email] Failed to send email:', error);
    return false;
  }
}

/**
 * Send magic link code email
 */
export async function sendMagicLinkEmail(email: string, code: string): Promise<boolean> {
  const subject = 'Your Magic Link Code';
  const baseUrl = process.env.VITE_APP_DOMAIN || 'http://localhost:3000';
  const verificationUrl = `${baseUrl}/verify-code?code=${code}&email=${encodeURIComponent(email)}`;
  
  console.log('[Email] Generating magic link with base URL:', baseUrl);
  console.log('[Email] Full verification URL:', verificationUrl);
  
  const text = `
Welcome to AI Model Comparator!

Your magic link code is: ${code}

This code will expire in 15 minutes.

Enter this code on the verification page to complete your login.

If you didn't request this code, you can safely ignore this email.

---
AI Model Comparator
Compare AI models in real-time
  `.trim();

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Magic Link Code</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600;">✨ Your Magic Link Code</h1>
            </td>
          </tr>
          
          <!-- Body -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 20px; color: #333333; font-size: 16px; line-height: 1.5;">
                Welcome to <strong>AI Model Comparator</strong>!
              </p>
              
              <p style="margin: 0 0 30px; color: #666666; font-size: 14px; line-height: 1.5;">
                Your magic link code is:
              </p>
              
              <!-- Code Box -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding: 20px; background-color: #f8f9fa; border-radius: 8px; border: 2px dashed #667eea;">
                    <span style="font-size: 32px; font-weight: 700; color: #667eea; letter-spacing: 4px; font-family: 'Courier New', monospace;">
                      ${code}
                    </span>
                  </td>
                </tr>
              </table>
              
              <p style="margin: 30px 0 20px; color: #666666; font-size: 14px; line-height: 1.5;">
                This code will <strong>expire in 15 minutes</strong>.
              </p>
              
              <!-- Click to Verify Button -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin: 20px 0;">
                <tr>
                  <td align="center">
                    <a href="${verificationUrl}" 
                       style="display: inline-block; padding: 14px 32px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
                      Click to Verify
                    </a>
                  </td>
                </tr>
              </table>
              
              <p style="margin: 20px 0; color: #666666; font-size: 14px; line-height: 1.5; text-align: center;">
                Or enter this code manually on the verification page.
              </p>
              
              <p style="margin: 30px 0 0; color: #999999; font-size: 12px; line-height: 1.5;">
                If you didn't request this code, you can safely ignore this email.
              </p>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="padding: 30px 40px; background-color: #f8f9fa; border-radius: 0 0 8px 8px; text-align: center;">
              <p style="margin: 0 0 10px; color: #333333; font-size: 16px; font-weight: 600;">
                AI Model Comparator
              </p>
              <p style="margin: 0; color: #999999; font-size: 12px;">
                Compare AI models in real-time
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  return sendEmail({ to: email, subject, text, html });
}

/**
 * Send invitation email
 */
export async function sendInvitationEmail(email: string, inviteUrl: string): Promise<boolean> {
  const subject = 'You\'ve been invited to AI Model Comparator';
  
  const text = `
You've been invited to join AI Model Comparator!

Click the link below to accept your invitation:
${inviteUrl}

This invitation will expire in 7 days.

AI Model Comparator lets you compare responses from multiple AI models in real-time, helping you choose the best model for your needs.

---
AI Model Comparator
Compare AI models in real-time
  `.trim();

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>You've been invited!</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600;">📧 You've Been Invited!</h1>
            </td>
          </tr>
          
          <!-- Body -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 20px; color: #333333; font-size: 16px; line-height: 1.5;">
                You've been invited to join <strong>AI Model Comparator</strong>!
              </p>
              
              <p style="margin: 0 0 30px; color: #666666; font-size: 14px; line-height: 1.5;">
                AI Model Comparator lets you compare responses from multiple AI models in real-time, helping you choose the best model for your needs.
              </p>
              
              <!-- CTA Button -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding: 20px 0;">
                    <a href="${inviteUrl}" style="display: inline-block; padding: 16px 40px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; text-decoration: none; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);">
                      Accept Invitation
                    </a>
                  </td>
                </tr>
              </table>
              
              <p style="margin: 30px 0 0; color: #999999; font-size: 12px; line-height: 1.5; text-align: center;">
                Or copy and paste this link into your browser:<br>
                <span style="color: #667eea; word-break: break-all;">${inviteUrl}</span>
              </p>
              
              <p style="margin: 30px 0 0; color: #999999; font-size: 12px; line-height: 1.5;">
                This invitation will expire in 7 days.
              </p>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="padding: 30px 40px; background-color: #f8f9fa; border-radius: 0 0 8px 8px; text-align: center;">
              <p style="margin: 0 0 10px; color: #333333; font-size: 16px; font-weight: 600;">
                AI Model Comparator
              </p>
              <p style="margin: 0; color: #999999; font-size: 12px;">
                Compare AI models in real-time
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  return sendEmail({ to: email, subject, text, html });
}


/**
 * Send branded AICompare extension alpha signup confirmation email to the new signup user.
 */
export async function sendExtensionSignupEmail(
  userEmail: string,
  userName: string | null | undefined,
  referredByName: string | null | undefined,
  appDomain: string,
): Promise<boolean> {
  const displayName = userName ? userName.split(' ')[0] : 'there';
  const subject = "You're on the AICompare Extension Waitlist! 🎉";
  const compareUrl = `https://${appDomain}`;
  const referralNote = referredByName
    ? `<p style="margin: 0 0 20px; color: #6b7280; font-size: 14px; line-height: 1.6; background: #f0fdf4; border-left: 3px solid #22c55e; padding: 12px 16px; border-radius: 0 6px 6px 0;">You were referred by <strong>${referredByName}</strong> — they'll earn bonus credits when you start comparing!</p>`
    : '';

  const text = `Hi ${displayName},\n\nYou're on the list! 🎉\n\nThanks for signing up for the AICompare Browser Extension alpha. We'll notify you the moment it's ready.\n\nWhile you wait, try AICompare now:\n${compareUrl}\n\nThe AICompare Team`;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>AICompare Extension Waitlist</title></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#f5f5f5;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 20px;"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,0.08);">
<tr><td style="padding:40px;text-align:center;background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:12px 12px 0 0;">
  <h1 style="margin:0 0 8px;color:#fff;font-size:26px;font-weight:700;">AICompare</h1>
  <p style="margin:0;color:rgba(255,255,255,0.85);font-size:12px;letter-spacing:1px;text-transform:uppercase;">Browser Extension Alpha</p>
</td></tr>
<tr><td style="padding:40px;">
  <h2 style="margin:0 0 16px;color:#111827;font-size:22px;font-weight:700;">You're on the list! 🎉</h2>
  <p style="margin:0 0 20px;color:#374151;font-size:16px;line-height:1.6;">Hi ${displayName}, thanks for signing up. We'll notify you the moment the <strong>AICompare Browser Extension</strong> is ready for alpha testing.</p>
  ${referralNote}
  <p style="margin:0 0 30px;color:#6b7280;font-size:14px;line-height:1.6;">While you wait, compare GPT-4, Claude, Gemini, and more — side by side, right now.</p>
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:10px 0 30px;">
    <a href="${compareUrl}" style="display:inline-block;padding:16px 44px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Try AICompare Now →</a>
  </td></tr></table>
</td></tr>
<tr><td style="padding:24px 40px 32px;background:#f9fafb;border-radius:0 0 12px 12px;text-align:center;border-top:1px solid #e5e7eb;">
  <p style="margin:0 0 4px;color:#111827;font-size:15px;font-weight:600;">AICompare</p>
  <p style="margin:0;color:#9ca3af;font-size:12px;">Compare AI models. Make smarter decisions.</p>
  <p style="margin:10px 0 0;font-size:11px;"><a href="${compareUrl}" style="color:#6366f1;text-decoration:none;">${appDomain}</a></p>
</td></tr>
</table></td></tr></table>
</body></html>`;

  return sendEmail({ to: userEmail, subject, text, html });
}
