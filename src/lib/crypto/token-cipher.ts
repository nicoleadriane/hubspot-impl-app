import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM symmetric cipher for HubSpot OAuth tokens at rest.
// Key: 32 bytes, base64-encoded, in env var HUBSPOT_TOKEN_ENCRYPTION_KEY.
// Generate one with: `openssl rand -base64 32`
//
// Payload format (base64-encoded):
//   [12-byte IV][16-byte auth tag][ciphertext]

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function getKey(): Buffer {
  const raw = process.env.HUBSPOT_TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "HUBSPOT_TOKEN_ENCRYPTION_KEY is not set. Generate one with `openssl rand -base64 32` and add to .env.local.",
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_LENGTH) {
    throw new Error(
      `HUBSPOT_TOKEN_ENCRYPTION_KEY must decode to ${KEY_LENGTH} bytes (got ${key.length}). Use a base64-encoded 256-bit key.`,
    );
  }
  return key;
}

export function encrypt(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

export function decrypt(payload: string): string {
  const buf = Buffer.from(payload, "base64");
  if (buf.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error("Ciphertext is too short to contain IV + auth tag.");
  }
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = buf.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
