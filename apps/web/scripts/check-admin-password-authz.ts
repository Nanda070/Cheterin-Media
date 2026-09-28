/**
 * Phase A1: admin password reset authz invariants.
 * Usage: npx tsx scripts/check-admin-password-authz.ts
 */
import fs from "node:fs";
import path from "node:path";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "src/app/api/admin/users/route.ts"), "utf8");
const panel = fs.readFileSync(
  path.join(root, "src/components/admin-users-panel.tsx"),
  "utf8",
);

assert(src.includes('typeof body.password === "string"'), "password branch exists");
assert(src.includes("!admin.isAdmin"), "moderator forbidden gate present");
assert(
  src.includes("cannot_reset_admin_password") || src.includes("targetIsAdmin && !isSelf"),
  "cannot reset another admin",
);
assert(src.includes("canResetPasswords: gate.user.isAdmin"), "GET exposes canResetPasswords");
assert(
  /if\s*\(\s*!admin\.isAdmin\s*\)[\s\S]{0,200}password|password[\s\S]{0,200}!admin\.isAdmin/.test(
    src,
  ) || src.indexOf("Только администратор может сбрасывать пароли") > 0,
  "admin-only password message",
);

// Ensure password gate appears before hashPassword for password branch
const pwIdx = src.indexOf('typeof body.password === "string"');
const hashIdx = src.indexOf("hashPassword(body.password)", pwIdx);
const adminGateIdx = src.indexOf("!admin.isAdmin", pwIdx);
assert(pwIdx > 0 && adminGateIdx > pwIdx && adminGateIdx < hashIdx, "authz before hash");

assert(panel.includes("canResetPasswords"), "admin UI gates password reset");
assert(
  panel.includes('u.role === "admin"') || panel.includes("cannot_reset_admin"),
  "UI hides reset for other admins",
);

if (failed) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log("\ncheck-admin-password-authz: all ok");
