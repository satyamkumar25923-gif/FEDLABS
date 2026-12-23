import crypto from 'crypto';
import { prisma } from './prisma';

export type TokenPurpose = 'verify' | 'reset' | 'signin-code' | 'signin-link';

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function makeIdentifier(purpose: TokenPurpose, email: string): string {
  return `${purpose}:${email.trim().toLowerCase()}`;
}

function extractEmail(purpose: TokenPurpose, identifier: string): string | null {
  const prefix = `${purpose}:`;
  if (!identifier.startsWith(prefix)) return null;
  return identifier.slice(prefix.length);
}

/**
 * Issues a short numeric OTP and a companion magic-link token for email sign-in,
 * invalidating any prior sign-in codes/links for the same email.
 */
export async function issueEmailSignInCredentials(
  email: string,
  ttlMs: number
): Promise<{ code: string; rawToken: string; expiresAt: Date }> {
  const normalized = email.trim().toLowerCase();
  const code = String(crypto.randomInt(100_000, 1_000_000));
  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + ttlMs);

  const codeIdentifier = makeIdentifier('signin-code', normalized);
  const linkIdentifier = makeIdentifier('signin-link', normalized);

  await prisma.verificationToken.deleteMany({
    where: { identifier: { in: [codeIdentifier, linkIdentifier] } },
  });

  await prisma.verificationToken.create({
    data: {
      identifier: codeIdentifier,
      token: hashToken(`${normalized}:${code}`),
      expires: expiresAt,
    },
  });

  await prisma.verificationToken.create({
    data: {
      identifier: linkIdentifier,
      token: hashToken(rawToken),
      expires: expiresAt,
    },
  });

  return { code, rawToken, expiresAt };
}

/**
 * Validates and consumes a 6-digit email sign-in OTP bound to a specific email address.
 */
export async function consumeEmailSignInCode(
  email: string,
  code: string
): Promise<{ valid: true; email: string } | { valid: false; reason: string }> {
  const normalized = email.trim().toLowerCase();
  const cleanedCode = code.trim();
  if (!/^\d{6}$/.test(cleanedCode)) {
    return { valid: false, reason: 'Please enter the 6-digit sign-in code' };
  }

  const tokenHash = hashToken(`${normalized}:${cleanedCode}`);
  const record = await prisma.verificationToken.findUnique({
    where: { token: tokenHash },
  });

  if (!record || record.identifier !== makeIdentifier('signin-code', normalized)) {
    return { valid: false, reason: 'Invalid or expired sign-in code' };
  }

  if (record.expires < new Date()) {
    await prisma.verificationToken.delete({ where: { token: tokenHash } }).catch(() => {});
    return { valid: false, reason: 'Sign-in code has expired. Please request a new one.' };
  }

  // Consume both the code and companion magic link for this email
  await prisma.verificationToken.deleteMany({
    where: {
      identifier: {
        in: [makeIdentifier('signin-code', normalized), makeIdentifier('signin-link', normalized)],
      },
    },
  });

  return { valid: true, email: normalized };
}

/**
 * Generates a single-use cryptographic token, invalidating any prior tokens
 * for the same user email and purpose.
 */
export async function issueAuthToken(
  purpose: TokenPurpose,
  email: string,
  ttlMs: number
): Promise<{ rawToken: string; expiresAt: Date }> {
  const identifier = makeIdentifier(purpose, email);
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMs);

  await prisma.verificationToken.deleteMany({
    where: { identifier },
  });

  await prisma.verificationToken.create({
    data: {
      identifier,
      token: tokenHash,
      expires: expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

/**
 * Validates and consumes a single-use token, returning the associated email if valid.
 */
export async function consumeAuthToken(
  purpose: TokenPurpose,
  rawToken: string
): Promise<{ valid: true; email: string } | { valid: false; reason: string }> {
  if (!rawToken || rawToken.length < 16) {
    return { valid: false, reason: 'Invalid or malformed token' };
  }

  const tokenHash = hashToken(rawToken);
  const record = await prisma.verificationToken.findUnique({
    where: { token: tokenHash },
  });

  if (!record) {
    return { valid: false, reason: 'Invalid or already used token' };
  }

  const email = extractEmail(purpose, record.identifier);
  if (!email) {
    return { valid: false, reason: 'Token purpose mismatch' };
  }

  if (record.expires < new Date()) {
    await prisma.verificationToken.delete({ where: { token: tokenHash } }).catch(() => {});
    return { valid: false, reason: 'Token has expired. Please request a new one.' };
  }

  await prisma.verificationToken.delete({ where: { token: tokenHash } });
  return { valid: true, email };
}
