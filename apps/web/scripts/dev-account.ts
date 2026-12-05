// Vývojové účty pro lokální hraní bez registrace a ověřování e-mailu – sdílí je seed-dev-user.ts
// a seed-test-world.ts. Ve vývoji se přihlásí i samotným jménem (lib/dev-login.ts doplní doménu).
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { schema, type Database } from '@bohemia/db';

/** Heslo všech vývojových účtů – jen pro lokální databázi. */
export const DEV_PASSWORD = 'prdel';

export interface DevAccount {
  name: string;
  email: string;
}

/** Vývojové účty se v produkci nezakládají. */
export function refuseInProduction(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Vývojové účty se v produkci nezakládají.');
  }
}

/**
 * Založí vývojový účet, nebo obnoví existující (heslo, ověřený e-mail, vývojový režim – v liště
 * vedle data přeskočí čas o měsíc nebo rok). Vrátí id uživatele.
 */
export async function ensureDevAccount(db: Database, account: DevAccount): Promise<string> {
  const passwordHash = await hashPassword(DEV_PASSWORD);
  const now = new Date();
  const [existing] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, account.email));
  const userId = existing?.id ?? randomUUID();

  if (existing) {
    await db
      .update(schema.user)
      .set({ emailVerified: true, devMode: true, updatedAt: now })
      .where(eq(schema.user.id, userId));
  } else {
    await db.insert(schema.user).values({
      id: userId,
      name: account.name,
      email: account.email,
      emailVerified: true,
      devMode: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Better Auth drží heslo v účtu poskytovatele „credential“ (accountId = id uživatele).
  const [credential] = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'credential')));
  if (credential) {
    await db
      .update(schema.account)
      .set({ password: passwordHash, updatedAt: now })
      .where(eq(schema.account.id, credential.id));
  } else {
    await db.insert(schema.account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: 'credential',
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
  }
  return userId;
}
