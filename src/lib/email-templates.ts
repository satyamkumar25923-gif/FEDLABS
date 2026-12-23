function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmailShell(options: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const safePreheader = escapeHtml(options.preheader);
  const safeHeading = escapeHtml(options.heading);
  const ctaBlock =
    options.ctaLabel && options.ctaUrl
      ? `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:28px 0;">
          <tr>
            <td align="center">
              <a href="${escapeHtml(options.ctaUrl)}"
                 style="display:inline-block;background:linear-gradient(135deg,#ffb347 0%,#ff7a00 50%,#ff3c00 100%);background-color:#ff7a00;color:#ffffff;padding:14px 30px;border-radius:8px;text-decoration:none;font-weight:600;font-size:15px;letter-spacing:0.2px;">
                ${escapeHtml(options.ctaLabel)}
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 18px;color:#9ca3af;font-size:13px;line-height:1.5;word-break:break-all;">
          If the button above doesn&apos;t work, copy and paste this link into your browser:<br />
          <a href="${escapeHtml(options.ctaUrl)}" style="color:#ff8a00;text-decoration:underline;">${escapeHtml(options.ctaUrl)}</a>
        </p>
      `
      : '';

  const footerNote = options.footerNote
    ? `<p style="margin:18px 0 0;color:#71717a;font-size:12px;line-height:1.5;">${escapeHtml(options.footerNote)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b0b0e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b0b0e;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#18181b;border:1px solid rgba(255,255,255,0.1);border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#18181b 0%,#271812 100%);border-bottom:1px solid rgba(255,138,0,0.28);padding:26px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,138,0,0.15);border:1px solid rgba(255,138,0,0.35);color:#ffb347;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">
                      FED Labs · Unify
                    </span>
                    <h1 style="margin:12px 0 0;font-size:24px;line-height:1.3;font-weight:700;color:#ffffff;">
                      ${safeHeading}
                    </h1>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 32px;font-size:15px;line-height:1.65;color:#e4e4e7;">
              ${options.bodyHtml}
              ${ctaBlock}
              <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:24px 0 0;" />
              ${footerNote}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#121215;border-top:1px solid rgba(255,255,255,0.06);text-align:center;color:#71717a;font-size:12px;">
              © ${new Date().getFullYear()} FED Labs · Unify Marketing Workspace.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderWelcomeEmail(params: {
  name: string;
  dashboardUrl: string;
}) {
  const safeName = escapeHtml(params.name || 'Founder');
  const subject = 'Welcome to Unify by FED Labs';
  const text = [
    `Hi ${params.name || 'Founder'},`,
    '',
    'Welcome to Unify by FED Labs! Your workspace account is ready.',
    'You can now create team workspaces, connect social media accounts, collaborate on drafts, and schedule posts.',
    '',
    `Open your dashboard: ${params.dashboardUrl}`,
  ].join('\n');

  const html = renderEmailShell({
    preheader: 'Your Unify by FED Labs workspace account is ready.',
    heading: `Welcome to Unify, ${params.name || 'Founder'}`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;">
        Thanks for joining <strong>Unify by FED Labs</strong> — your team workspace for collaborative content creation,
        review workflows, and automated social publishing.
      </p>
      <p style="margin:0;">
        Head to your dashboard to create a workspace, invite your team, and connect your social accounts.
      </p>
    `,
    ctaLabel: 'Open Dashboard',
    ctaUrl: params.dashboardUrl,
    footerNote: 'You received this email because you registered an account on Unify by FED Labs.',
  });

  return { subject, text, html };
}

export function renderVerificationEmail(params: {
  name?: string | null;
  verificationUrl: string;
  expiresInHours?: number;
}) {
  const hours = params.expiresInHours ?? 24;
  const safeName = escapeHtml(params.name || 'there');
  const subject = 'Verify your email address — Unify by FED Labs';
  const text = [
    `Hi ${params.name || 'there'},`,
    '',
    'Please verify your email address to activate full access to your Unify account:',
    params.verificationUrl,
    '',
    `This verification link expires in ${hours} hours.`,
    'If you did not create this account, you can safely ignore this email.',
  ].join('\n');

  const html = renderEmailShell({
    preheader: 'Confirm your email address to verify your Unify account.',
    heading: 'Verify your email address',
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;">
        Click the button below to confirm your email address and complete your Unify account verification.
      </p>
      <p style="margin:0;color:#a1a1aa;font-size:14px;">
        For your security, this link expires in <strong>${hours} hours</strong>.
      </p>
    `,
    ctaLabel: 'Verify Email Address',
    ctaUrl: params.verificationUrl,
    footerNote: "If you didn't sign up for Unify, you can safely ignore this message.",
  });

  return { subject, text, html };
}

export function renderPasswordResetEmail(params: {
  name?: string | null;
  resetUrl: string;
  expiresInMinutes?: number;
}) {
  const minutes = params.expiresInMinutes ?? 30;
  const safeName = escapeHtml(params.name || 'there');
  const subject = 'Reset your password — Unify by FED Labs';
  const text = [
    `Hi ${params.name || 'there'},`,
    '',
    'We received a request to reset the password for your Unify account.',
    'Use the link below to set a new password:',
    params.resetUrl,
    '',
    `This link expires in ${minutes} minutes and can only be used once.`,
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = renderEmailShell({
    preheader: `Reset your Unify password (link valid for ${minutes} minutes).`,
    heading: 'Reset your password',
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;">
        We received a request to reset the password for your Unify account. Click below to choose a new password.
      </p>
      <p style="margin:0;color:#a1a1aa;font-size:14px;">
        This link expires in <strong>${minutes} minutes</strong> and can only be used once.
      </p>
    `,
    ctaLabel: 'Reset Password',
    ctaUrl: params.resetUrl,
    footerNote: "If you didn't request a password reset, no action is needed and your password remains unchanged.",
  });

  return { subject, text, html };
}

export function renderInvitationEmail(params: {
  recipientName?: string | null;
  workspaceName: string;
  inviterName: string;
  inviterEmail?: string | null;
  role: string;
  permissionSummary?: string[];
  personalMessage?: string | null;
  invitationUrl: string;
  expiresAt: Date;
  otpCode?: string | null;
  otpExpiresInMinutes?: number;
}) {
  const formattedRole = params.role.replace(/_/g, ' ');
  const greetingName = params.recipientName?.trim() || 'there';
  const safeGreeting = escapeHtml(greetingName);
  const perms = (params.permissionSummary || []).filter(Boolean);
  const cleanMessage = params.personalMessage?.trim();
  const cleanOtp = params.otpCode?.trim() || null;
  const otpMinutes = params.otpExpiresInMinutes ?? 10;
  const cleanInviterEmail = params.inviterEmail?.trim() || null;
  const inviterDisplay = cleanInviterEmail
    ? `${params.inviterName} (${cleanInviterEmail})`
    : params.inviterName;

  const subject = `You are invited to join ${params.workspaceName} on Unify`;
  const text = [
    `Hi ${greetingName},`,
    '',
    `${inviterDisplay} has invited you to join the "${params.workspaceName}" workspace on Unify as ${formattedRole}.`,
    ...(perms.length > 0 ? ['', `Permissions included: ${perms.join(', ')}`] : []),
    ...(cleanMessage ? ['', `Message from ${params.inviterName}:`, `"${cleanMessage}"`] : []),
    ...(cleanOtp
      ? [
          '',
          `Your 6-digit email verification code: ${cleanOtp}`,
          `This verification code expires in ${otpMinutes} minutes.`,
        ]
      : []),
    '',
    'Open your invitation and verify your email here:',
    params.invitationUrl,
    '',
    `This invitation expires on ${params.expiresAt.toUTCString()}.`,
  ].join('\n');

  const html = renderEmailShell({
    preheader: cleanOtp
      ? `${params.inviterName} invited you to ${params.workspaceName}. Your verification code is ${cleanOtp}.`
      : `${params.inviterName} invited you to join ${params.workspaceName} on Unify.`,
    heading: `Join ${params.workspaceName} on Unify`,
    bodyHtml: `
      <p style="margin:0 0 14px;">Hi <strong>${safeGreeting}</strong>,</p>
      <p style="margin:0 0 16px;">
        <strong>${escapeHtml(params.inviterName)}</strong>${cleanInviterEmail ? ` (<a href="mailto:${escapeHtml(cleanInviterEmail)}" style="color:#ffb347;text-decoration:none;">${escapeHtml(cleanInviterEmail)}</a>)` : ''} has invited you to collaborate in the
        <strong>${escapeHtml(params.workspaceName)}</strong> shared workspace as
        <span style="display:inline-block;padding:2px 8px;border-radius:6px;background:rgba(255,138,0,0.16);color:#ffb347;font-weight:600;font-size:13px;">${escapeHtml(formattedRole)}</span>.
      </p>
      ${
        perms.length > 0
          ? `<div style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background-color:#14171d;border:1px solid rgba(255,255,255,0.08);">
               <p style="margin:0 0 6px;color:#ffb347;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.6px;">Assigned Permissions</p>
               <p style="margin:0;color:#d4d4d8;font-size:13px;line-height:1.6;">${perms.map((p) => escapeHtml(p)).join(' &bull; ')}</p>
             </div>`
          : ''
      }
      ${
        cleanMessage
          ? `<div style="margin:0 0 16px;padding:14px 16px;border-left:3px solid #ff8a00;border-radius:6px;background-color:rgba(255,138,0,0.06);color:#f4f4f5;font-style:italic;">
               &ldquo;${escapeHtml(cleanMessage)}&rdquo;
             </div>`
          : ''
      }
      ${
        cleanOtp
          ? `<div style="margin:20px 0;padding:18px 24px;border-radius:12px;background-color:#111111;border:1px solid rgba(255,138,0,0.4);text-align:center;">
               <p style="margin:0 0 8px;color:#ffb347;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">
                 Email Verification Code
               </p>
               <span style="font-size:32px;font-weight:700;letter-spacing:8px;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
                 ${escapeHtml(cleanOtp)}
               </span>
               <p style="margin:10px 0 0;color:#a1a1aa;font-size:12px;">
                 Enter this 6-digit code after opening your invitation link. Expires in <strong>${otpMinutes} minutes</strong>.
               </p>
             </div>`
          : ''
      }
      <p style="margin:0;color:#a1a1aa;font-size:14px;">
        ${cleanOtp ? 'Click below to verify your email with this code and join your team.' : 'Click below to accept your invitation and get started with your team.'}
      </p>
    `,
    ctaLabel: 'Accept Invitation',
    ctaUrl: params.invitationUrl,
    footerNote: `This invitation expires on ${params.expiresAt.toUTCString()}. You received this email via Unify by FED Labs.`,
  });

  return { subject, text, html };
}

export function renderSignInCodeEmail(params: {
  name?: string | null;
  code: string;
  signInUrl: string;
  expiresInMinutes?: number;
}) {
  const minutes = params.expiresInMinutes ?? 10;
  const safeName = escapeHtml(params.name || 'there');
  const subject = `Your sign-in code: ${params.code} — Unify by FED Labs`;
  const text = [
    `Hi ${params.name || 'there'},`,
    '',
    `Your Unify sign-in verification code is: ${params.code}`,
    '',
    'Or click this link to sign in directly:',
    params.signInUrl,
    '',
    `This code and link expire in ${minutes} minutes.`,
    'If you did not try to sign in, you can safely ignore this email.',
  ].join('\n');

  const html = renderEmailShell({
    preheader: `Use code ${params.code} to sign in to Unify.`,
    heading: 'Sign in to Unify',
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;">
        Enter the verification code below on the sign-in screen, or click the button to sign in right away:
      </p>
      <div style="margin:20px 0;padding:18px 24px;border-radius:12px;background-color:#111111;border:1px solid rgba(255,138,0,0.4);text-align:center;">
        <span style="font-size:32px;font-weight:700;letter-spacing:8px;color:#ffb347;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
          ${escapeHtml(params.code)}
        </span>
      </div>
      <p style="margin:0;color:#a1a1aa;font-size:14px;">
        This code expires in <strong>${minutes} minutes</strong> and can only be used once.
      </p>
    `,
    ctaLabel: 'Sign in to Unify',
    ctaUrl: params.signInUrl,
    footerNote: "If you didn't request this sign-in email, you can safely ignore it.",
  });

  return { subject, text, html };
}

export function renderNotificationEmail(params: {
  recipientName?: string | null;
  title: string;
  message: string;
  workspaceName?: string;
  actionUrl?: string;
}) {
  const safeName = escapeHtml(params.recipientName || 'there');
  const prefix = params.workspaceName ? `[${params.workspaceName}] ` : '';
  const subject = `${prefix}${params.title}`;
  const text = [
    `Hi ${params.recipientName || 'there'},`,
    '',
    params.title,
    params.message,
    ...(params.actionUrl ? ['', `View in Unify: ${params.actionUrl}`] : []),
  ].join('\n');

  const html = renderEmailShell({
    preheader: params.message,
    heading: params.title,
    bodyHtml: `
      <p style="margin:0 0 14px;">Hi <strong>${safeName}</strong>,</p>
      ${
        params.workspaceName
          ? `<p style="margin:0 0 10px;color:#ffb347;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.8px;">Workspace: ${escapeHtml(params.workspaceName)}</p>`
          : ''
      }
      <div style="padding:16px;border-radius:10px;background-color:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:#f4f4f5;">
        ${escapeHtml(params.message)}
      </div>
    `,
    ctaLabel: params.actionUrl ? 'View in Unify' : undefined,
    ctaUrl: params.actionUrl,
    footerNote: 'You received this notification from your Unify workspace.',
  });

  return { subject, text, html };
}
