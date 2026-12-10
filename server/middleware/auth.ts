import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { logEvent } from '../utils/logger.ts';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  rawToken: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

interface FirebaseConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey?: string;
  storageBucket?: string;
}

let cachedConfig: FirebaseConfig | null = null;

export function getFirebaseServerConfig(): FirebaseConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    cachedConfig = JSON.parse(raw) as FirebaseConfig;
    return cachedConfig;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || '';
  const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID || '(default)';
  cachedConfig = { projectId, firestoreDatabaseId };
  return cachedConfig;
}

const JWKS_URL = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
);
const jwks = createRemoteJWKSet(JWKS_URL);

export async function verifyFirebaseIdToken(token: string): Promise<AuthenticatedUser> {
  const { projectId } = getFirebaseServerConfig();
  if (!projectId) {
    throw new Error('Firebase projectId is not configured on the server.');
  }

  const { payload } = await jwtVerify(token, jwks, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  if (!uid) {
    throw new Error('Invalid Firebase token subject.');
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    rawToken: token,
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty token.' });
    return;
  }

  try {
    const user = await verifyFirebaseIdToken(token);
    req.user = user;
    next();
  } catch (err) {
    logEvent('WARNING', 'Firebase token verification failed', {
      path: req.path,
      reason: err instanceof Error ? err.message : 'unknown',
    });
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireVerifiedEmail(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.emailVerified) {
    res.status(403).json({
      error: 'Please verify your email address or sign in with Google before performing this action.',
    });
    return;
  }
  next();
}
