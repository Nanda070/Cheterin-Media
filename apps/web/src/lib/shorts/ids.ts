import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Short public id for share/report URLs, e.g. `s_x7K2mQp1`. */
export function generateShortPublicId(size = 8): string {
  const bytes = randomBytes(size);
  let out = "s_";
  for (let i = 0; i < size; i++) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}
