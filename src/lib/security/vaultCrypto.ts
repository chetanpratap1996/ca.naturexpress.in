import crypto from "crypto";

const ENC_PREFIX = "enc_v1:";

function getVaultKey(): Buffer {
  const raw =
    process.env.CREDENTIALS_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET;

  if (!raw || raw.length < 16 || raw.includes("generate-secure")) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("CRITICAL: CREDENTIALS_ENCRYPTION_KEY or AUTH_SECRET is required in production.");
    }
    return crypto.createHash("sha256").update("dev_only_vault_key_change_me_2026").digest();
  }
  return crypto.createHash("sha256").update(raw).digest();
}

export function isEncryptedSecret(value?: string | null): boolean {
  return typeof value === "string" && value.startsWith(ENC_PREFIX);
}

export function encryptSecretValue(plaintext: string): string {
  if (!plaintext) return "";
  if (isEncryptedSecret(plaintext)) return plaintext;
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecretValue(stored: string): string {
  if (!stored) return "";
  if (!isEncryptedSecret(stored)) return stored;
  const parts = stored.slice(ENC_PREFIX.length).split(":");
  if (parts.length !== 3) return "";
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

export function maskSecretValue(value?: string | null): string {
  return value ? "••••••••" : "";
}
