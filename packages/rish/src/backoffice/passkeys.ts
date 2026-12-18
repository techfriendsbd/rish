import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { z } from "zod";
import { getDatabase } from "@rish/db";
import { staffAccounts, staffChallenges, staffPasskeys } from "@rish/db/backoffice-schema";
import { tokenHash, validOpaqueToken } from "../auth/tokens";
import { backofficeKey, backofficeOrigin } from "./config";
import { StaffError } from "./contracts";
import { recordStaffAudit } from "./audit";
import { accessSnapshot } from "./staff-store";
import { issueStaffSession } from "./session";

const challengeLifetime = 5 * 60 * 1000;
const userHandle = (accountId: string) => Buffer.from(accountId, "utf8").toString("base64url");
const base64url = z.string().regex(/^[A-Za-z0-9_-]+$/).max(48000);
const commonResponse = {
  id: base64url, rawId: base64url, type: z.literal("public-key"),
  clientExtensionResults: z.object({}).loose()
};
const registrationResponse = z.object({
  ...commonResponse,
  response: z.object({ clientDataJSON: base64url, attestationObject: base64url, transports: z.array(z.string().max(32)).max(10).optional() })
});
const authenticationResponse = z.object({
  ...commonResponse,
  response: z.object({ clientDataJSON: base64url, authenticatorData: base64url, signature: base64url, userHandle: base64url })
});

export const passkeyRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("register-options"), invitation: z.string().max(43) }),
  z.object({ action: z.literal("register"), challengeId: z.uuid(), response: registrationResponse }),
  z.object({ action: z.literal("sign-in-options") }),
  z.object({ action: z.literal("sign-in"), challengeId: z.uuid(), response: authenticationResponse })
]);

function configuration() {
  const origin = backofficeOrigin();
  if (!origin || !backofficeKey()) throw new StaffError("unavailable");
  return { expectedOrigin: origin.origin, expectedRPID: origin.hostname };
}

async function storeChallenge(purpose: "register" | "sign-in", challenge: string, accountId?: string, invitationHash?: string) {
  return getDatabase().transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(921704, 0)`);
    await tx.delete(staffChallenges).where(lt(staffChallenges.expiresAt, new Date()));
    const [active] = await tx.select({ count: count() }).from(staffChallenges);
    if (active.count >= 600) throw new StaffError("rateLimited");
    const [row] = await tx.insert(staffChallenges).values({
      challenge, purpose, accountId, invitationHash, expiresAt: new Date(Date.now() + challengeLifetime)
    }).returning({ id: staffChallenges.id });
    return row.id;
  });
}

async function consumeChallenge(id: string, purpose: "register" | "sign-in") {
  const [row] = await getDatabase().delete(staffChallenges).where(and(
    eq(staffChallenges.id, id), eq(staffChallenges.purpose, purpose), gt(staffChallenges.expiresAt, new Date())
  )).returning();
  if (!row) throw new StaffError("expired");
  return row;
}

export async function registrationOptions(invitation: string) {
  const { expectedRPID } = configuration();
  if (!validOpaqueToken(invitation)) throw new StaffError("expired");
  const hashed = tokenHash(invitation);
  const [staff] = await getDatabase().select().from(staffAccounts).where(and(
    eq(staffAccounts.invitationHash, hashed), eq(staffAccounts.status, "invited"),
    gt(staffAccounts.invitationExpiresAt, new Date())
  ));
  if (!staff) throw new StaffError("expired");
  const options = await generateRegistrationOptions({
    rpName: "Rish BackOffice", rpID: expectedRPID, userName: staff.email,
    userID: Buffer.from(staff.accountId, "utf8"), attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    supportedAlgorithmIDs: [-7, -257], timeout: 120000
  });
  return { options, challengeId: await storeChallenge("register", options.challenge, staff.accountId, hashed) };
}

export async function completeRegistration(challengeId: string, response: z.infer<typeof registrationResponse>) {
  const config = configuration();
  const challenge = await consumeChallenge(challengeId, "register");
  if (!challenge.accountId || !challenge.invitationHash) throw new StaffError("expired");
  const result = await verifyRegistrationResponse({
    ...config, response, expectedChallenge: challenge.challenge, requireUserVerification: true, supportedAlgorithmIDs: [-7, -257]
  }).catch(() => null);
  if (!result?.verified) throw new StaffError("proof");
  const credential = result.registrationInfo.credential;
  return getDatabase().transaction(async tx => {
    const [before] = await tx.select().from(staffAccounts).where(eq(staffAccounts.accountId, challenge.accountId!)).for("update");
    if (!before || before.status !== "invited" || before.invitationHash !== challenge.invitationHash ||
        !before.invitationExpiresAt || before.invitationExpiresAt <= new Date()) throw new StaffError("expired");
    const [inserted] = await tx.insert(staffPasskeys).values({
      id: credential.id, accountId: before.accountId, publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter, transports: credential.transports ?? []
    }).onConflictDoNothing().returning({ id: staffPasskeys.id });
    if (!inserted) throw new StaffError("proof");
    const [active] = await tx.update(staffAccounts).set({
      status: "active", activatedAt: new Date(), invitationHash: null, invitationExpiresAt: null
    }).where(eq(staffAccounts.accountId, before.accountId)).returning();
    await recordStaffAudit(tx, active, {
      action: "staff.activated", targetType: "staff", targetId: active.accountId, targetLabel: active.email,
      before: accessSnapshot(before), after: accessSnapshot(active)
    });
    return issueStaffSession(tx, active.accountId);
  });
}

export async function authenticationOptions() {
  const { expectedRPID } = configuration();
  const options = await generateAuthenticationOptions({
    rpID: expectedRPID, userVerification: "required", timeout: 120000, allowCredentials: []
  });
  return { options, challengeId: await storeChallenge("sign-in", options.challenge) };
}

export async function completeAuthentication(challengeId: string, response: z.infer<typeof authenticationResponse>) {
  const config = configuration();
  const challenge = await consumeChallenge(challengeId, "sign-in");
  return getDatabase().transaction(async tx => {
    const [candidate] = await tx.select({ accountId: staffPasskeys.accountId }).from(staffPasskeys).where(eq(staffPasskeys.id, response.id));
    if (!candidate) throw new StaffError("proof");
    if (userHandle(candidate.accountId) !== response.response.userHandle) throw new StaffError("proof");
    const [staff] = await tx.select().from(staffAccounts).where(eq(staffAccounts.accountId, candidate.accountId)).for("update");
    if (!staff || staff.status !== "active") throw new StaffError("proof");
    const [passkey] = await tx.select().from(staffPasskeys).where(and(
      eq(staffPasskeys.id, response.id), eq(staffPasskeys.accountId, staff.accountId)
    )).for("update");
    if (!passkey) throw new StaffError("proof");
    const result = await verifyAuthenticationResponse({
      ...config, response, expectedChallenge: challenge.challenge, requireUserVerification: true,
      credential: { id: passkey.id, publicKey: Buffer.from(passkey.publicKey, "base64url"), counter: passkey.counter, transports: passkey.transports }
    }).catch(() => null);
    if (!result?.verified) throw new StaffError("proof");
    await tx.update(staffPasskeys).set({ counter: result.authenticationInfo.newCounter }).where(eq(staffPasskeys.id, passkey.id));
    return issueStaffSession(tx, staff.accountId);
  });
}
