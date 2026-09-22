import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { and, eq, gt, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users, webauthnChallenges, webauthnCredentials } from "@/lib/db/schema";
import { getSiteOrigin } from "@/lib/site-url";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** Legacy stub rows from `register_passkey_stub` — not usable for WebAuthn. */
const STUB_PUBLIC_KEY = "pending";

export type WebAuthnRpConfig = {
  rpID: string;
  rpName: string;
  origin: string;
};

export function getWebAuthnRpConfig(): WebAuthnRpConfig {
  const origin = getSiteOrigin();
  let hostname = "localhost";
  try {
    hostname = new URL(origin).hostname || "localhost";
  } catch {
    /* keep default */
  }
  return {
    rpID: hostname,
    rpName: "ChetMedia",
    origin,
  };
}

function parseTransports(raw: string | null | undefined): AuthenticatorTransport[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    return parsed.filter((t): t is AuthenticatorTransport => typeof t === "string");
  } catch {
    return undefined;
  }
}

function isRealCredential(row: { publicKey: string }): boolean {
  return Boolean(row.publicKey) && row.publicKey !== STUB_PUBLIC_KEY;
}

export function listUserPasskeys(userId: string) {
  const db = getDb();
  return db
    .select({
      id: webauthnCredentials.id,
      deviceName: webauthnCredentials.deviceName,
      createdAt: webauthnCredentials.createdAt,
      credentialId: webauthnCredentials.credentialId,
      publicKey: webauthnCredentials.publicKey,
    })
    .from(webauthnCredentials)
    .where(eq(webauthnCredentials.userId, userId))
    .all()
    .filter(isRealCredential)
    .map((p) => ({
      id: p.id,
      deviceName: p.deviceName,
      createdAt: p.createdAt,
    }));
}

function loadUserCredentials(userId: string) {
  return getDb()
    .select()
    .from(webauthnCredentials)
    .where(eq(webauthnCredentials.userId, userId))
    .all()
    .filter(isRealCredential);
}

function purgeStubCredentials(userId: string) {
  getDb()
    .delete(webauthnCredentials)
    .where(
      and(
        eq(webauthnCredentials.userId, userId),
        eq(webauthnCredentials.publicKey, STUB_PUBLIC_KEY),
      ),
    )
    .run();
}

function storeChallenge(opts: {
  userId: string | null;
  challenge: string;
  type: "registration" | "authentication";
}): string {
  const db = getDb();
  const now = new Date();
  const id = crypto.randomUUID();
  if (opts.userId) {
    db.delete(webauthnChallenges)
      .where(
        and(
          eq(webauthnChallenges.userId, opts.userId),
          eq(webauthnChallenges.type, opts.type),
        ),
      )
      .run();
  }
  db.insert(webauthnChallenges)
    .values({
      id,
      userId: opts.userId,
      challenge: opts.challenge,
      type: opts.type,
      expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS),
      createdAt: now,
    })
    .run();
  return id;
}

function consumeChallenge(
  challengeId: string,
  type: "registration" | "authentication",
): { challenge: string; userId: string | null } | null {
  const db = getDb();
  const row = db
    .select()
    .from(webauthnChallenges)
    .where(
      and(
        eq(webauthnChallenges.id, challengeId),
        eq(webauthnChallenges.type, type),
        gt(webauthnChallenges.expiresAt, new Date()),
      ),
    )
    .get();
  if (!row) return null;
  db.delete(webauthnChallenges).where(eq(webauthnChallenges.id, challengeId)).run();
  return { challenge: row.challenge, userId: row.userId };
}

function toWebAuthnCredential(row: typeof webauthnCredentials.$inferSelect): WebAuthnCredential {
  return {
    id: row.credentialId,
    publicKey: isoBase64URL.toBuffer(row.publicKey),
    counter: row.counter,
    transports: parseTransports(row.transports),
  };
}

export async function beginPasskeyRegistration(user: {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
}): Promise<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }> {
  const { rpID, rpName } = getWebAuthnRpConfig();
  purgeStubCredentials(user.id);
  const existing = loadUserCredentials(user.id);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email || user.username,
    userID: new TextEncoder().encode(user.id),
    userDisplayName: user.displayName || user.username,
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({
      id: c.credentialId,
      transports: parseTransports(c.transports),
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });
  const challengeId = storeChallenge({
    userId: user.id,
    challenge: options.challenge,
    type: "registration",
  });
  return { challengeId, options };
}

export async function finishPasskeyRegistration(opts: {
  userId: string;
  challengeId: string;
  response: RegistrationResponseJSON;
  deviceName?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const pending = consumeChallenge(opts.challengeId, "registration");
  if (!pending || pending.userId !== opts.userId) {
    return { ok: false, error: "challenge_expired" };
  }
  const { origin, rpID } = getWebAuthnRpConfig();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: opts.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });
  } catch {
    return { ok: false, error: "verification_failed" };
  }
  if (!verification.verified || !verification.registrationInfo) {
    return { ok: false, error: "verification_failed" };
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const db = getDb();
  const existing = db
    .select({ id: webauthnCredentials.id })
    .from(webauthnCredentials)
    .where(eq(webauthnCredentials.credentialId, credential.id))
    .get();
  if (existing) {
    return { ok: false, error: "already_registered" };
  }

  const id = crypto.randomUUID();
  const transports = opts.response.response.transports;
  db.insert(webauthnCredentials)
    .values({
      id,
      userId: opts.userId,
      credentialId: credential.id,
      publicKey: isoBase64URL.fromBuffer(credential.publicKey),
      counter: credential.counter,
      deviceName: (opts.deviceName || "Passkey").slice(0, 64),
      transports: transports?.length ? JSON.stringify(transports) : null,
      backedUp: credentialBackedUp,
      deviceType: credentialDeviceType,
      createdAt: new Date(),
    })
    .run();

  return { ok: true, id };
}

export async function beginPasskeyLogin(loginHint?: string): Promise<{
  challengeId: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}> {
  const { rpID } = getWebAuthnRpConfig();
  const db = getDb();
  let allowCredentials:
    | { id: string; transports?: AuthenticatorTransport[] }[]
    | undefined;

  const hint = loginHint?.trim().toLowerCase();
  if (hint) {
    const user = db
      .select()
      .from(users)
      .where(
        or(eq(users.email, hint), sql`lower(${users.username}) = ${hint}`),
      )
      .get();
    if (user && !user.banned) {
      const creds = loadUserCredentials(user.id);
      if (creds.length) {
        allowCredentials = creds.map((c) => ({
          id: c.credentialId,
          transports: parseTransports(c.transports),
        }));
      }
    }
  }

  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials,
    userVerification: "preferred",
  });
  const challengeId = storeChallenge({
    userId: null,
    challenge: options.challenge,
    type: "authentication",
  });
  return { challengeId, options };
}

export async function finishPasskeyLogin(opts: {
  challengeId: string;
  response: AuthenticationResponseJSON;
}): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const pending = consumeChallenge(opts.challengeId, "authentication");
  if (!pending) {
    return { ok: false, error: "challenge_expired" };
  }

  const db = getDb();
  const credRow = db
    .select()
    .from(webauthnCredentials)
    .where(eq(webauthnCredentials.credentialId, opts.response.id))
    .get();
  if (!credRow || !isRealCredential(credRow)) {
    return { ok: false, error: "unknown_credential" };
  }

  const user = db.select().from(users).where(eq(users.id, credRow.userId)).get();
  if (!user || user.banned) {
    return { ok: false, error: "account_unavailable" };
  }

  const { origin, rpID } = getWebAuthnRpConfig();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: opts.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: toWebAuthnCredential(credRow),
      requireUserVerification: false,
    });
  } catch {
    return { ok: false, error: "verification_failed" };
  }

  if (!verification.verified) {
    return { ok: false, error: "verification_failed" };
  }

  db.update(webauthnCredentials)
    .set({
      counter: verification.authenticationInfo.newCounter,
      backedUp: verification.authenticationInfo.credentialBackedUp,
      deviceType: verification.authenticationInfo.credentialDeviceType,
    })
    .where(eq(webauthnCredentials.id, credRow.id))
    .run();

  return { ok: true, userId: user.id };
}

export function deletePasskey(userId: string, passkeyId: string): boolean {
  const result = getDb()
    .delete(webauthnCredentials)
    .where(
      and(eq(webauthnCredentials.id, passkeyId), eq(webauthnCredentials.userId, userId)),
    )
    .run();
  return result.changes > 0;
}
