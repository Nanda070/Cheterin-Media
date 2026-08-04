import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Public id for wall posts, e.g. `t_x7K2mQp1`. */
export function generateThreadPublicId(size = 8): string {
  const bytes = randomBytes(size);
  let out = "t_";
  for (let i = 0; i < size; i++) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}
