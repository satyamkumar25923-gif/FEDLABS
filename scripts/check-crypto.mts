/**
 * Proves the guarantees secret-box.ts claims. Run: npm run check:crypto
 *
 * These are the properties we actually rely on. If any fails, stored tokens
 * are not as safe as the code says they are.
 */
import { randomBytes } from "node:crypto";

// Keys must exist before the module reads them.
process.env.TOKEN_ENC_KEY_V1 ??= randomBytes(32).toString("base64");
process.env.TOKEN_ENC_ACTIVE_KEY_VERSION ??= "1";

const { encryptSecret, decryptSecret, tokenAad, safeEquals } = await import(
  "../src/lib/crypto/secret-box.ts"
);

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (e) {
    console.log(`  FAIL  ${name}`);
    console.log(`        ${e instanceof Error ? e.message : String(e)}`);
    failed++;
  }
}

function expectThrows(fn: () => unknown, label: string) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  if (!threw) throw new Error(`expected "${label}" to throw, but it did not`);
}

const CONN_A = "11111111-1111-1111-1111-111111111111";
const CONN_B = "22222222-2222-2222-2222-222222222222";
const TOKEN = "rdt_refresh_abcdef1234567890";

console.log("\nsecret-box guarantees\n");

check("round trip returns the original token", () => {
  const aad = tokenAad(CONN_A, "access_token");
  const out = decryptSecret(encryptSecret(TOKEN, aad), aad);
  if (out !== TOKEN) throw new Error(`got "${out}"`);
});

check("ciphertext does not contain the plaintext", () => {
  const enc = encryptSecret(TOKEN, tokenAad(CONN_A, "access_token"));
  if (enc.includes(TOKEN)) throw new Error("plaintext leaked into ciphertext");
});

check("same plaintext encrypts differently each time (random IV)", () => {
  const aad = tokenAad(CONN_A, "access_token");
  if (encryptSecret(TOKEN, aad) === encryptSecret(TOKEN, aad)) {
    throw new Error("identical ciphertexts - IV is not random");
  }
});

check("tampered ciphertext is rejected", () => {
  const aad = tokenAad(CONN_A, "access_token");
  const enc = encryptSecret(TOKEN, aad);
  const parts = enc.split(".");
  const body = Buffer.from(parts[3], "base64url");
  body[0] ^= 0xff; // flip one bit
  parts[3] = body.toString("base64url");
  expectThrows(() => decryptSecret(parts.join("."), aad), "tampered ciphertext");
});

check("ATTACK: token copied to another connection fails (AAD binding)", () => {
  const stolen = encryptSecret(TOKEN, tokenAad(CONN_A, "access_token"));
  expectThrows(
    () => decryptSecret(stolen, tokenAad(CONN_B, "access_token")),
    "cross-row token reuse"
  );
});

check("ATTACK: refresh token moved into access_token column fails", () => {
  const refresh = encryptSecret(TOKEN, tokenAad(CONN_A, "refresh_token"));
  expectThrows(
    () => decryptSecret(refresh, tokenAad(CONN_A, "access_token")),
    "cross-column token reuse"
  );
});

check("wrong key cannot decrypt", () => {
  const aad = tokenAad(CONN_A, "access_token");
  const enc = encryptSecret(TOKEN, aad);
  const original = process.env.TOKEN_ENC_KEY_V1;
  process.env.TOKEN_ENC_KEY_V1 = randomBytes(32).toString("base64");
  try {
    expectThrows(() => decryptSecret(enc, aad), "wrong key");
  } finally {
    process.env.TOKEN_ENC_KEY_V1 = original;
  }
});

check("key rotation: v1 still decrypts after active version moves to v2", () => {
  const aad = tokenAad(CONN_A, "access_token");
  const oldCiphertext = encryptSecret(TOKEN, aad); // written under v1

  process.env.TOKEN_ENC_KEY_V2 = randomBytes(32).toString("base64");
  process.env.TOKEN_ENC_ACTIVE_KEY_VERSION = "2";
  try {
    const fresh = encryptSecret(TOKEN, aad);
    if (!fresh.startsWith("v2.")) throw new Error("new writes should use v2");
    if (decryptSecret(oldCiphertext, aad) !== TOKEN) {
      throw new Error("old v1 ciphertext stopped decrypting");
    }
  } finally {
    process.env.TOKEN_ENC_ACTIVE_KEY_VERSION = "1";
    delete process.env.TOKEN_ENC_KEY_V2;
  }
});

check("malformed ciphertext is rejected, not guessed at", () => {
  const aad = tokenAad(CONN_A, "access_token");
  expectThrows(() => decryptSecret("not-a-ciphertext", aad), "garbage input");
  expectThrows(() => decryptSecret("v1.aa.bb", aad), "too few parts");
});

check("safeEquals compares correctly", () => {
  if (!safeEquals("abc123", "abc123")) throw new Error("equal strings failed");
  if (safeEquals("abc123", "abc124")) throw new Error("different strings passed");
  if (safeEquals("abc", "abcd")) throw new Error("length mismatch passed");
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
