import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Authenticated encryption for OAuth tokens at rest.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS FILE EXISTS
 * ---------------------------------------------------------------------------
 * A refresh token is a long-lived credential. Anyone holding it can mint fresh
 * access tokens and act as the user until it is revoked. If the database is
 * ever dumped - a backup left in a bucket, a compromised read replica, a stray
 * `SELECT *` in a log - plaintext tokens are a full account takeover for every
 * connected user. Encrypting at rest means a database dump alone is useless:
 * the attacker also needs the key, which lives in the environment, not the DB.
 *
 * ---------------------------------------------------------------------------
 * WHY AES-256-GCM AND NOT AES-CBC
 * ---------------------------------------------------------------------------
 * GCM is *authenticated* encryption: it produces an authentication tag, and
 * decryption fails loudly if even one bit of the ciphertext was altered. CBC
 * has no such check, so a tampered ciphertext decrypts to garbage that your
 * code then happily uses. For anything an attacker might be able to write to,
 * always choose an authenticated mode.
 *
 * ---------------------------------------------------------------------------
 * WHY THE `aad` ARGUMENT MATTERS (the part most tutorials skip)
 * ---------------------------------------------------------------------------
 * GCM can authenticate extra data that is NOT encrypted, called Additional
 * Authenticated Data. We pass `${connectionId}:${field}`.
 *
 * That binds a ciphertext to one specific row AND one specific column. Without
 * it, these attacks all succeed silently against someone with write access to
 * the database:
 *
 *   - copy `access_token_enc` from row A into row B  -> B now acts as A
 *   - move `refresh_token_enc` into `access_token_enc` within the same row
 *
 * Both still decrypt cleanly under a plain GCM scheme, because the bytes are
 * genuine. With AAD they fail, because the context no longer matches what was
 * sealed in. It costs nothing and removes a whole class of bug.
 *
 * Consequence to remember: the connection id must be decided BEFORE the tokens
 * are encrypted, so the OAuth callback generates the id up front and reuses an
 * existing id when it is updating a row.
 *
 * ---------------------------------------------------------------------------
 * STORAGE FORMAT
 * ---------------------------------------------------------------------------
 *   v<keyVersion>.<iv>.<authTag>.<ciphertext>      (each part base64url)
 *
 * The key version travels inside the string, so rotating keys never requires a
 * schema migration. Old rows keep decrypting with the old key while new writes
 * use the new one.
 */

/** Separator is "." because base64url never produces it. */
const PART_SEPARATOR = ".";

/** GCM's standard IV length. 96 bits is the recommended size. */
const IV_BYTES = 12;

/** GCM authentication tag length. */
const AUTH_TAG_BYTES = 16;

const KEY_BYTES = 32; // AES-256

export class SecretBoxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretBoxError";
  }
}

/**
 * Load a key by version from the environment.
 *
 * Read lazily, inside the function, NOT at module load. If this threw at
 * import time, a missing env var would break `next build` rather than
 * producing a clear runtime error on the one route that needs it.
 *
 * The error message names the missing variable but never prints a key.
 */
function loadKey(version: number): Buffer {
  const varName = `TOKEN_ENC_KEY_V${version}`;
  const raw = process.env[varName];

  if (!raw) {
    throw new SecretBoxError(
      `Missing ${varName}. Generate one with: openssl rand -base64 32`
    );
  }

  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_BYTES) {
    throw new SecretBoxError(
      `${varName} must decode to exactly ${KEY_BYTES} bytes (got ${key.length}). ` +
        `Generate one with: openssl rand -base64 32`
    );
  }

  return key;
}

/** Which key version new ciphertext is written with. */
function activeKeyVersion(): number {
  const raw = process.env.TOKEN_ENC_ACTIVE_KEY_VERSION ?? "1";
  const version = Number.parseInt(raw, 10);
  if (!Number.isInteger(version) || version < 1) {
    throw new SecretBoxError(
      `TOKEN_ENC_ACTIVE_KEY_VERSION must be a positive integer, got "${raw}".`
    );
  }
  return version;
}

const b64 = (buf: Buffer) => buf.toString("base64url");

/**
 * Encrypt a token for storage.
 *
 * @param plaintext The raw token. Never log this value.
 * @param aad       Context to bind the ciphertext to, e.g.
 *                  `${connectionId}:access_token`. The SAME value must be
 *                  passed to decryptSecret or decryption will fail.
 */
export function encryptSecret(plaintext: string, aad: string): string {
  if (!aad) {
    throw new SecretBoxError(
      "aad is required - it binds the ciphertext to its row and column."
    );
  }

  const version = activeKeyVersion();
  const key = loadKey(version);
  const iv = randomBytes(IV_BYTES);

  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(aad, "utf8"));

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [`v${version}`, b64(iv), b64(authTag), b64(ciphertext)].join(
    PART_SEPARATOR
  );
}

/**
 * Decrypt a stored token.
 *
 * Throws if the ciphertext was altered, if the wrong AAD is supplied, or if
 * the key for that version is not configured. It never returns partial or
 * unverified plaintext.
 */
export function decryptSecret(stored: string, aad: string): string {
  if (!aad) {
    throw new SecretBoxError("aad is required and must match encryption.");
  }

  const parts = stored.split(PART_SEPARATOR);
  if (parts.length !== 4) {
    throw new SecretBoxError(
      "Malformed ciphertext: expected v<n>.<iv>.<tag>.<ciphertext>."
    );
  }

  const [versionPart, ivPart, tagPart, ciphertextPart] = parts;
  if (!versionPart.startsWith("v")) {
    throw new SecretBoxError("Malformed ciphertext: missing key version.");
  }

  const version = Number.parseInt(versionPart.slice(1), 10);
  if (!Number.isInteger(version) || version < 1) {
    throw new SecretBoxError("Malformed ciphertext: bad key version.");
  }

  const key = loadKey(version);
  const iv = Buffer.from(ivPart, "base64url");
  const authTag = Buffer.from(tagPart, "base64url");
  const ciphertext = Buffer.from(ciphertextPart, "base64url");

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new SecretBoxError("Malformed ciphertext: bad IV or tag length.");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(authTag);

  try {
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Deliberately opaque: do not tell a caller whether the tag, the key or
    // the AAD was wrong. Details go to server logs, not to the caller.
    throw new SecretBoxError(
      "Could not decrypt: wrong key, wrong context, or the value was tampered with."
    );
  }
}

/** Build the AAD for a token column. Use this rather than hand-formatting. */
export function tokenAad(
  connectionId: string,
  field: "access_token" | "refresh_token"
): string {
  return `${connectionId}:${field}`;
}

/**
 * Constant-time string comparison, for OAuth `state`.
 *
 * A plain `a === b` short-circuits on the first differing byte, so how long it
 * takes leaks how much of the prefix was correct. That is enough to guess a
 * secret byte by byte given enough attempts. Always compare secrets this way.
 */
export function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  // timingSafeEqual throws on length mismatch, so check length separately.
  // Length is not the secret here; the contents are.
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
