/**
 * Invariant checks for parental PIN hashing (Phase I2):
 *   - format 4–8 digits
 *   - new hashes use bcrypt (slow; salt included)
 *   - verify accepts bcrypt + legacy unsalted SHA-256
 *   - mega route uses hashParentalPin (no raw createHash for PIN)
 *
 * Usage (from apps/web): npx tsx scripts/check-parental-pin.ts
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  hashParentalPin,
  isLegacyParentalPinHash,
  isValidParentalPinFormat,
  verifyParentalPin,
} from "../src/lib/auth/parental-pin";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

async function main() {
  assert(isValidParentalPinFormat("1234"), "4-digit PIN ok");
  assert(isValidParentalPinFormat("12345678"), "8-digit PIN ok");
  assert(!isValidParentalPinFormat("123"), "3-digit rejected");
  assert(!isValidParentalPinFormat("123456789"), "9-digit rejected");
  assert(!isValidParentalPinFormat("12ab"), "non-digit rejected");
  assert(!isValidParentalPinFormat(""), "empty rejected");

  const pin = "482917";
  const hashed = await hashParentalPin(pin);
  assert(hashed.startsWith("$2"), "new hash is bcrypt");
  assert(!isLegacyParentalPinHash(hashed), "bcrypt is not legacy");
  assert(await verifyParentalPin(pin, hashed), "bcrypt verify ok");
  assert(!(await verifyParentalPin("0000", hashed)), "wrong PIN rejected");
  assert(!(await verifyParentalPin("48291", hashed)), "wrong-length PIN rejected");

  const legacy = createHash("sha256").update(pin, "utf8").digest("hex");
  assert(isLegacyParentalPinHash(legacy), "64-hex detected as legacy");
  assert(await verifyParentalPin(pin, legacy), "legacy SHA-256 still verifies");
  assert(!(await verifyParentalPin("9999", legacy)), "legacy wrong PIN rejected");

  let threw = false;
  try {
    await hashParentalPin("12");
  } catch {
    threw = true;
  }
  assert(threw, "hashParentalPin rejects invalid format");

  const helperPath = join(__dirname, "..", "src", "lib", "auth", "parental-pin.ts");
  const megaPath = join(__dirname, "..", "src", "app", "api", "mega", "route.ts");

  assert(existsSync(helperPath), "parental-pin helper exists");
  assert(existsSync(megaPath), "mega route exists");

  const megaSrc = readFileSync(megaPath, "utf8");
  assert(megaSrc.includes("hashParentalPin"), "mega route uses hashParentalPin");
  assert(
    megaSrc.includes("isValidParentalPinFormat"),
    "mega route uses isValidParentalPinFormat",
  );
  assert(
    !/createHash\("sha256"\)\.update\(pin\)/.test(megaSrc),
    "mega route does not unsalted-SHA256 the PIN",
  );

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall parental-pin checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
