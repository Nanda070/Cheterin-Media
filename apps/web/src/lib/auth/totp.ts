import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";

export function generateTotpSecret() {
  return generateSecret();
}

export function getTotpUri(secret: string, accountName: string) {
  return generateURI({
    issuer: "ChetMedia",
    label: accountName,
    secret,
  });
}

export async function getTotpQrDataUrl(secret: string, accountName: string) {
  const uri = getTotpUri(secret, accountName);
  return QRCode.toDataURL(uri, {
    margin: 1,
    width: 220,
    color: { dark: "#090909", light: "#ffffff" },
  });
}

export function verifyTotpCode(secret: string, token: string) {
  const code = token.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return false;
  try {
    const result = verifySync({ token: code, secret });
    return Boolean(result?.valid);
  } catch {
    return false;
  }
}

export function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}

export function parseBackupCodes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function consumeBackupCode(raw: string | null | undefined, code: string) {
  const codes = parseBackupCodes(raw);
  const normalized = code.trim().toUpperCase().replace(/\s/g, "");
  const idx = codes.findIndex((c) => c.replace(/-/g, "") === normalized.replace(/-/g, ""));
  if (idx < 0) return null;
  const next = [...codes.slice(0, idx), ...codes.slice(idx + 1)];
  return JSON.stringify(next);
}

export function slugifyCategoryName(name: string) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || `cat-${crypto.randomUUID().slice(0, 8)}`;
}
