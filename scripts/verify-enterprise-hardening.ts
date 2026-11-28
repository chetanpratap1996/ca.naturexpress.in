import assert from "node:assert/strict";
import {
  encryptSecretValue,
  decryptSecretValue,
  isEncryptedSecret,
  maskSecretValue,
} from "../src/lib/security/vaultCrypto.ts";

async function run() {
  console.log("Running Enterprise Hardening Verification Suite...");

  // 1. AES-256-GCM Credential Vault Encryption Round-Trip
  const secret = "GstPortal#2026!Strong";
  const encrypted = encryptSecretValue(secret);
  assert.ok(isEncryptedSecret(encrypted), "Encrypted secret must have enc_v1: prefix");
  assert.notEqual(encrypted, secret, "Encrypted secret must not equal plaintext");
  assert.equal(decryptSecretValue(encrypted), secret, "Decrypted secret must match original");
  assert.equal(encryptSecretValue(encrypted), encrypted, "Double encryption must be idempotent");
  assert.equal(maskSecretValue(encrypted), "••••••••", "Masked secret must hide value");

  // 2. Legacy plaintext compatibility (until rotated)
  assert.equal(decryptSecretValue("legacyPlain123"), "legacyPlain123");

  console.log("All enterprise hardening unit assertions passed!");
}

run().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
