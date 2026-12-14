import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { adminUsers, users } from '../db/schema.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  isAdmin: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

const getSessionSecret = (): string => {
  return (
    process.env['APP_SESSION_SECRET'] ||
    process.env['SQL_PASSWORD'] ||
    'redicon-concepts-dev-ephemeral-key'
  );
};

export function createSessionToken(payload: { userId: number; email: string }): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `rc.${body}.${sig}`;
}

export function verifySessionToken(token: string): { userId: number; email: string } | null {
  if (!token.startsWith('rc.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return { userId: Number(parsed.userId), email: String(parsed.email) };
  } catch {
    return null;
  }
}

function getConfiguredAdminEmails(): string[] {
  const raw = process.env['ADMIN_EMAILS'] || 'rediconconcepts@gmail.com,sheetalriyan249@gmail.com';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function resolveIsAdmin(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (getConfiguredAdminEmails().includes(normalized)) {
    return true;
  }
  const rows = await db
    .select({ id: adminUsers.id, isActive: adminUsers.isActive })
    .from(adminUsers)
    .where(eq(adminUsers.email, normalized))
    .limit(1);
  return Boolean(rows[0]?.isActive);
}

export async function syncFirebaseUser(uid: string, email: string, fullName = ''): Promise<AuthenticatedUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const isAdmin = await resolveIsAdmin(normalizedEmail);
  const role = isAdmin ? 'admin' : 'customer';

  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  let userRow;
  if (existingByEmail[0]) {
    const updated = await db
      .update(users)
      .set({
        uid,
        fullName: existingByEmail[0].fullName || fullName,
        role: existingByEmail[0].role === 'admin' || isAdmin ? 'admin' : 'customer',
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingByEmail[0].id))
      .returning();
    userRow = updated[0];
  } else {
    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName,
        role,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail, updatedAt: new Date() },
      })
      .returning();
    userRow = inserted[0];
  }

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    fullName: userRow.fullName,
    phone: userRow.phone ?? '',
    role: userRow.role,
    isAdmin: isAdmin || userRow.role === 'admin',
  };
}

export async function resolveOptionalAuth(req: AuthRequest): Promise<AuthenticatedUser | undefined> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return undefined;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return undefined;

  if (token.startsWith('rc.')) {
    const session = verifySessionToken(token);
    if (!session) return undefined;
    const found = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    const u = found[0];
    if (!u) return undefined;
    const isAdmin = (await resolveIsAdmin(u.email)) || u.role === 'admin';
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone ?? '',
      role: isAdmin ? 'admin' : u.role,
      isAdmin,
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? '';
    if (!email) return undefined;
    return await syncFirebaseUser(decoded.uid, email, decoded.name ?? '');
  } catch {
    return undefined;
  }
}

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction): Promise<void> => {
  try {
    req.authUser = await resolveOptionalAuth(req);
  } catch {
    req.authUser = undefined;
  }
  next();
};

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await resolveOptionalAuth(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await resolveOptionalAuth(req);
    if (!user) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    if (!user.isAdmin) {
      res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error('Admin auth error:', err);
    res.status(403).json({ error: 'Forbidden: Unable to verify admin access.' });
  }
};
