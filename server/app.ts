import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  getFirebaseServerConfig,
  requireAuth,
  requireVerifiedEmail,
  type AuthenticatedRequest,
} from './middleware/auth.ts';
import { createRateLimiter } from './middleware/rateLimit.ts';
import { GeminiConfigError } from './gemini.ts';
import { TraceOrchestrator } from './agents/orchestrator.ts';
import {
  fsCreateWithServerTimestamps,
  fsDeleteDoc,
  fsGetDoc,
  fsPatchWithServerTimestamp,
  fsQueryCollection,
} from './services/firestoreRest.ts';
import {
  ensureUploadDir,
  UPLOAD_DIR,
  validateAndSaveBase64Image,
} from './utils/uploads.ts';
import { logEvent } from './utils/logger.ts';
import {
  recoveryArrangementSchema,
  reportFormSchema,
  safeIdRegex,
  uploadPayloadSchema,
  verificationFormSchema,
} from '../src/lib/validation.ts';
import type { ItemReport } from '../src/types/trace.ts';

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);

  ensureUploadDir();

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const origin = req.headers.origin;
    const allowedOrigins = [
      process.env.APP_URL,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ].filter(Boolean) as string[];

    if (origin && (allowedOrigins.includes(origin) || origin.endsWith('.run.app'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  // Serve validated uploaded images safely
  app.use(
    '/uploads',
    express.static(UPLOAD_DIR, {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    })
  );

  // Rate limiters
  const aiRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    keyPrefix: 'ai',
  });
  const uploadRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
    keyPrefix: 'upload',
  });
  const writeRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 40,
    keyPrefix: 'write',
  });

  // Health Check Endpoints
  const healthHandler = (_req: Request, res: Response) => {
    const fb = getFirebaseServerConfig();
    res.json({
      status: 'ok',
      service: 'trace',
      timestamp: new Date().toISOString(),
      firebaseConfigured: Boolean(fb.projectId),
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Public real database statistics for Landing Page (no fake numbers)
  app.get('/api/stats', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const reports = (await fsQueryCollection({
        collectionId: 'reports',
        filters: [{ field: 'reportType', op: 'IN', value: ['lost', 'found'] }],
        limitCount: 250,
      })) as unknown as ItemReport[];

      const totalReports = reports.length;
      const lostReports = reports.filter((r) => r.reportType === 'lost').length;
      const foundReports = reports.filter((r) => r.reportType === 'found').length;
      const recoveredItems = reports.filter((r) => r.status === 'recovered').length;
      const activeCities = new Set(
        reports.map((r) => (r.city || '').trim().toLowerCase()).filter(Boolean)
      ).size;

      res.json({
        totalReports,
        lostReports,
        foundReports,
        recoveredItems,
        activeCities,
      });
    } catch (err) {
      next(err);
    }
  });

  // Authenticated User Info
  app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      uid: req.user!.uid,
      email: req.user!.email,
      emailVerified: req.user!.emailVerified,
      name: req.user!.name,
      picture: req.user!.picture,
    });
  });

  // Secure Image Upload Endpoint
  app.post(
    '/api/uploads',
    requireAuth,
    requireVerifiedEmail,
    uploadRateLimit,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = uploadPayloadSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'Invalid image upload payload.',
            details: parsed.error.flatten(),
          });
          return;
        }
        const saved = validateAndSaveBase64Image({
          mimeType: parsed.data.mimeType,
          dataBase64: parsed.data.dataBase64,
        });
        logEvent('INFO', 'Image uploaded securely', {
          uid: req.user!.uid,
          bytes: saved.byteLength,
          mime: saved.detectedMime,
        });
        res.status(201).json(saved);
      } catch (err) {
        if (err instanceof Error && err.message.includes('Image')) {
          res.status(400).json({ error: err.message });
          return;
        }
        if (err instanceof Error && err.message.includes('File contents')) {
          res.status(415).json({ error: err.message });
          return;
        }
        next(err);
      }
    }
  );

  // Agent 1: Vision Detective
  app.post(
    '/api/agents/vision',
    requireAuth,
    requireVerifiedEmail,
    aiRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const schema = z.object({
          imageBase64: z.string().max(6_000_000).optional(),
          mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
          imageURL: z.string().max(1000).optional(),
          userHint: z.string().max(300).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid Vision Detective input.' });
          return;
        }
        const analysis = await TraceOrchestrator.analyzeItemImage({
          actorUid: req.user!.uid,
          ...parsed.data,
        });
        res.json({ analysis });
      } catch (err) {
        next(err);
      }
    }
  );

  // Agent 2: Match Intelligence Discovery
  app.post(
    '/api/matches/analyze',
    requireAuth,
    requireVerifiedEmail,
    aiRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const schema = z.object({
          reportId: z.string().regex(safeIdRegex),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Valid reportId is required.' });
          return;
        }

        const sourceReport = (await fsGetDoc(
          'reports',
          parsed.data.reportId,
          req.user!.rawToken
        )) as ItemReport | null;

        if (!sourceReport) {
          res.status(404).json({ error: 'Source report not found.' });
          return;
        }

        if (sourceReport.userId !== req.user!.uid) {
          res.status(403).json({ error: 'You can only analyze matches for your own reports.' });
          return;
        }

        const targetType = sourceReport.reportType === 'lost' ? 'found' : 'lost';
        const candidates = (await fsQueryCollection({
          collectionId: 'reports',
          filters: [{ field: 'reportType', op: 'EQUAL', value: targetType }],
          limitCount: 60,
          idToken: req.user!.rawToken,
        })) as unknown as ItemReport[];

        const discovered = await TraceOrchestrator.discoverMatches({
          actorUid: req.user!.uid,
          sourceReport,
          candidateReports: candidates,
        });

        // Enrich with candidate metadata so caller can persist or inspect immediately
        const enriched = discovered.map((m) => {
          const otherId =
            sourceReport.reportType === 'lost' ? m.foundReportId : m.lostReportId;
          const other = candidates.find((c) => c.reportId === otherId);
          return {
            ...m,
            lostUserId:
              sourceReport.reportType === 'lost' ? sourceReport.userId : other?.userId || '',
            foundUserId:
              sourceReport.reportType === 'found' ? sourceReport.userId : other?.userId || '',
            lostItemName:
              sourceReport.reportType === 'lost' ? sourceReport.itemName : other?.itemName || '',
            foundItemName:
              sourceReport.reportType === 'found' ? sourceReport.itemName : other?.itemName || '',
            lostImageURL:
              sourceReport.reportType === 'lost'
                ? sourceReport.imageURL || ''
                : other?.imageURL || '',
            foundImageURL:
              sourceReport.reportType === 'found'
                ? sourceReport.imageURL || ''
                : other?.imageURL || '',
          };
        });

        res.json({ matches: enriched });
      } catch (err) {
        next(err);
      }
    }
  );

  // Agent 3: Ownership Verification Evaluation
  app.post(
    '/api/verifications/evaluate',
    requireAuth,
    requireVerifiedEmail,
    aiRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const schema = z.object({
          itemName: z.string().min(1).max(140),
          publicDescription: z.string().min(1).max(2000),
          evidenceSummary: z.string().min(5).max(2000),
          identifyingMarks: z.string().max(1000).optional(),
          purchaseOrContextProof: z.string().max(1000).optional(),
          reviewerPrivateClues: z.string().max(1500).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid verification evaluation payload.' });
          return;
        }
        const evaluation = await TraceOrchestrator.evaluateVerification({
          actorUid: req.user!.uid,
          ...parsed.data,
        });
        res.json({ evaluation });
      } catch (err) {
        next(err);
      }
    }
  );

  // Agent 4: Recovery Coordinator Plan
  app.post(
    '/api/recoveries/plan',
    requireAuth,
    requireVerifiedEmail,
    aiRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const schema = z.object({
          itemName: z.string().min(1).max(140),
          category: z.string().min(1).max(80),
          city: z.string().min(1).max(100),
          approximateLocation: z.string().min(1).max(200),
          custodyStatus: z.string().max(80).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid recovery plan request.' });
          return;
        }
        const plan = await TraceOrchestrator.planRecovery({
          actorUid: req.user!.uid,
          ...parsed.data,
        });
        res.json({ plan });
      } catch (err) {
        next(err);
      }
    }
  );

  // Reports REST Endpoints (Auth & Ownership verified via Firestore Rules + Token)
  app.get('/api/reports', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reportType = req.query.reportType;
      const filters: Array<{ field: string; op: 'EQUAL' | 'IN'; value: unknown }> =
        reportType === 'lost' || reportType === 'found'
          ? [{ field: 'reportType', op: 'EQUAL', value: reportType }]
          : [{ field: 'reportType', op: 'IN', value: ['lost', 'found'] }];

      const reports = await fsQueryCollection({
        collectionId: 'reports',
        filters,
        limitCount: Math.min(Number(req.query.limit) || 50, 100),
      });
      res.json({ reports });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/reports/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!safeIdRegex.test(req.params.id)) {
        res.status(400).json({ error: 'Invalid report ID.' });
        return;
      }
      const report = await fsGetDoc('reports', req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.json({ report });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/reports',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = reportFormSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Validation failed.', details: parsed.error.flatten() });
          return;
        }
        const reportId = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
        const data = {
          reportId,
          userId: req.user!.uid,
          reportType: parsed.data.reportType,
          itemName: parsed.data.itemName,
          category: parsed.data.category,
          description: parsed.data.description,
          imageURL: typeof req.body.imageURL === 'string' ? req.body.imageURL.slice(0, 2000) : '',
          aiSummary: typeof req.body.aiSummary === 'string' ? req.body.aiSummary.slice(0, 800) : '',
          aiTags: Array.isArray(req.body.aiTags) ? req.body.aiTags.slice(0, 12) : [],
          color: parsed.data.color,
          brand: parsed.data.brand || '',
          city: parsed.data.city,
          approximateLocation: parsed.data.approximateLocation,
          custodyStatus: parsed.data.custodyStatus || '',
          distinctiveFeatures: parsed.data.distinctiveFeatures || '',
          eventTimestamp: parsed.data.eventTimestamp,
          status: 'open',
        };
        await fsCreateWithServerTimestamps({
          collectionPath: 'reports',
          docId: reportId,
          data,
          timestampFields: ['createdAt', 'updatedAt'],
          idToken: req.user!.rawToken,
        });
        if (parsed.data.privateDetails) {
          await fsCreateWithServerTimestamps({
            collectionPath: 'report_secrets',
            docId: reportId,
            data: {
              reportId,
              userId: req.user!.uid,
              privateDetails: parsed.data.privateDetails,
              serialOrMarkings: parsed.data.serialOrMarkings || '',
            },
            timestampFields: ['createdAt'],
            idToken: req.user!.rawToken,
          });
        }
        res.status(201).json({ reportId });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/reports/:id',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!safeIdRegex.test(req.params.id)) {
          res.status(400).json({ error: 'Invalid report ID.' });
          return;
        }
        const existing = (await fsGetDoc(
          'reports',
          req.params.id,
          req.user!.rawToken
        )) as ItemReport | null;
        if (!existing) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
        if (existing.userId !== req.user!.uid) {
          res.status(403).json({ error: 'Forbidden: you do not own this report.' });
          return;
        }
        const statusSchema = z.object({
          status: z.enum(['open', 'matched', 'verifying', 'recovered', 'closed']),
        });
        const parsed = statusSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid report status update.' });
          return;
        }
        await fsPatchWithServerTimestamp({
          collectionPath: 'reports',
          docId: req.params.id,
          updates: { status: parsed.data.status },
          timestampField: 'updatedAt',
          idToken: req.user!.rawToken,
        });
        res.json({ updated: true });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/reports/:id',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!safeIdRegex.test(req.params.id)) {
          res.status(400).json({ error: 'Invalid report ID.' });
          return;
        }
        const existing = (await fsGetDoc(
          'reports',
          req.params.id,
          req.user!.rawToken
        )) as ItemReport | null;
        if (!existing) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
        if (existing.userId !== req.user!.uid) {
          res.status(403).json({ error: 'Forbidden: you do not own this report.' });
          return;
        }
        await fsDeleteDoc('reports', req.params.id, req.user!.rawToken);
        res.json({ deleted: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Matches REST Endpoints
  app.get('/api/matches', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [asLost, asFound] = await Promise.all([
        fsQueryCollection({
          collectionId: 'matches',
          filters: [{ field: 'lostUserId', op: 'EQUAL', value: req.user!.uid }],
          idToken: req.user!.rawToken,
        }),
        fsQueryCollection({
          collectionId: 'matches',
          filters: [{ field: 'foundUserId', op: 'EQUAL', value: req.user!.uid }],
          idToken: req.user!.rawToken,
        }),
      ]);
      const dedup = new Map<string, Record<string, unknown>>();
      for (const m of [...asLost, ...asFound]) {
        dedup.set(String(m.matchId), m);
      }
      res.json({ matches: Array.from(dedup.values()) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!safeIdRegex.test(req.params.id)) {
        res.status(400).json({ error: 'Invalid match ID.' });
        return;
      }
      const match = await fsGetDoc('matches', req.params.id, req.user!.rawToken);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (match.lostUserId !== req.user!.uid && match.foundUserId !== req.user!.uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      res.json({ match });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/matches/:id/status',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!safeIdRegex.test(req.params.id)) {
          res.status(400).json({ error: 'Invalid match ID.' });
          return;
        }
        const parsed = z
          .object({ status: z.enum(['pending', 'confirmed', 'rejected', 'verification_requested']) })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid match status.' });
          return;
        }
        await fsPatchWithServerTimestamp({
          collectionPath: 'matches',
          docId: req.params.id,
          updates: { status: parsed.data.status },
          timestampField: 'updatedAt',
          idToken: req.user!.rawToken,
        });
        res.json({ updated: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Verifications REST Endpoints
  app.post(
    '/api/verifications',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const schema = verificationFormSchema.extend({
          matchId: z.string().regex(safeIdRegex),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid verification payload.' });
          return;
        }
        const match = await fsGetDoc('matches', parsed.data.matchId, req.user!.rawToken);
        if (!match) {
          res.status(404).json({ error: 'Match not found.' });
          return;
        }
        if (match.lostUserId !== req.user!.uid) {
          res.status(403).json({ error: 'Only the lost-item owner can submit a verification claim.' });
          return;
        }
        const verificationId = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
        await fsCreateWithServerTimestamps({
          collectionPath: 'verifications',
          docId: verificationId,
          data: {
            verificationId,
            matchId: parsed.data.matchId,
            claimantId: req.user!.uid,
            finderId: String(match.foundUserId),
            evidenceSummary: parsed.data.evidenceSummary,
            identifyingMarks: parsed.data.identifyingMarks || '',
            purchaseOrContextProof: parsed.data.purchaseOrContextProof || '',
            reviewStatus: 'pending',
          },
          timestampFields: ['createdAt', 'updatedAt'],
          idToken: req.user!.rawToken,
        });
        res.status(201).json({ verificationId });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/verifications/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!safeIdRegex.test(req.params.id)) {
        res.status(400).json({ error: 'Invalid verification ID.' });
        return;
      }
      const verification = await fsGetDoc('verifications', req.params.id, req.user!.rawToken);
      if (!verification) {
        res.status(404).json({ error: 'Verification not found.' });
        return;
      }
      res.json({ verification });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/verifications/:id/review',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!safeIdRegex.test(req.params.id)) {
          res.status(400).json({ error: 'Invalid verification ID.' });
          return;
        }
        const parsed = z
          .object({
            reviewStatus: z.enum(['evidence_requested', 'under_review', 'verified', 'rejected']),
            reviewerNotes: z.string().max(1000).optional(),
          })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid verification review update.' });
          return;
        }
        await fsPatchWithServerTimestamp({
          collectionPath: 'verifications',
          docId: req.params.id,
          updates: {
            reviewStatus: parsed.data.reviewStatus,
            reviewerNotes: parsed.data.reviewerNotes || '',
          },
          timestampField: 'updatedAt',
          idToken: req.user!.rawToken,
        });
        res.json({ updated: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Recoveries REST Endpoints
  app.post(
    '/api/recoveries',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const schema = z.object({
          matchId: z.string().regex(safeIdRegex),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid recovery request.' });
          return;
        }
        const match = await fsGetDoc('matches', parsed.data.matchId, req.user!.rawToken);
        if (!match) {
          res.status(404).json({ error: 'Match not found.' });
          return;
        }
        if (match.lostUserId !== req.user!.uid && match.foundUserId !== req.user!.uid) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }
        const recoveryId = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
        await fsCreateWithServerTimestamps({
          collectionPath: 'recoveries',
          docId: recoveryId,
          data: {
            recoveryId,
            matchId: parsed.data.matchId,
            claimantId: String(match.lostUserId),
            finderId: String(match.foundUserId),
            itemName: String(match.lostItemName || match.foundItemName || 'Recovered Item'),
            status: 'verification_completed',
          },
          timestampFields: ['createdAt', 'updatedAt'],
          idToken: req.user!.rawToken,
        });
        res.status(201).json({ recoveryId });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/recoveries', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [asClaimant, asFinder] = await Promise.all([
        fsQueryCollection({
          collectionId: 'recoveries',
          filters: [{ field: 'claimantId', op: 'EQUAL', value: req.user!.uid }],
          idToken: req.user!.rawToken,
        }),
        fsQueryCollection({
          collectionId: 'recoveries',
          filters: [{ field: 'finderId', op: 'EQUAL', value: req.user!.uid }],
          idToken: req.user!.rawToken,
        }),
      ]);
      const dedup = new Map<string, Record<string, unknown>>();
      for (const r of [...asClaimant, ...asFinder]) {
        dedup.set(String(r.recoveryId), r);
      }
      res.json({ recoveries: Array.from(dedup.values()) });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/recoveries/:id/status',
    requireAuth,
    requireVerifiedEmail,
    writeRateLimit,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!safeIdRegex.test(req.params.id)) {
          res.status(400).json({ error: 'Invalid recovery ID.' });
          return;
        }
        const parsed = z
          .object({
            status: z.enum([
              'match_detected',
              'verification_initiated',
              'verification_completed',
              'recovery_arranged',
              'successfully_recovered',
              'closed',
            ]),
            suggestedMeetingSpot: z.string().max(300).optional(),
            proposedTimeWindow: z.string().max(120).optional(),
            lastActionNote: z.string().max(500).optional(),
          })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid recovery status update.' });
          return;
        }

        if (parsed.data.suggestedMeetingSpot && parsed.data.proposedTimeWindow) {
          const arrangementCheck = recoveryArrangementSchema.safeParse({
            suggestedMeetingSpot: parsed.data.suggestedMeetingSpot,
            proposedTimeWindow: parsed.data.proposedTimeWindow,
          });
          if (!arrangementCheck.success) {
            res.status(400).json({ error: 'Invalid meeting arrangement details.' });
            return;
          }
        }

        await fsPatchWithServerTimestamp({
          collectionPath: 'recoveries',
          docId: req.params.id,
          updates: parsed.data,
          timestampField: 'updatedAt',
          idToken: req.user!.rawToken,
        });
        res.json({ updated: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Notifications REST Endpoints
  app.get('/api/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const notifications = await fsQueryCollection({
        collectionId: 'notifications',
        filters: [{ field: 'userId', op: 'EQUAL', value: req.user!.uid }],
        limitCount: 50,
        idToken: req.user!.rawToken,
      });
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/notifications/:id/read',
    requireAuth,
    requireVerifiedEmail,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!safeIdRegex.test(req.params.id)) {
          res.status(400).json({ error: 'Invalid notification ID.' });
          return;
        }
        await fsPatchWithServerTimestamp({
          collectionPath: 'notifications',
          docId: req.params.id,
          updates: { read: true },
          idToken: req.user!.rawToken,
        });
        res.json({ updated: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Global Safe Error Handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof GeminiConfigError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    const message = err instanceof Error ? err.message : 'Unexpected server error';
    logEvent('ERROR', 'Unhandled API error', {
      path: req.path,
      method: req.method,
      error: message,
    });

    if (message.includes('PERMISSION_DENIED') || message.includes('(403)')) {
      res.status(403).json({ error: 'Access denied for this resource.' });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({ error: 'AI quota reached. Please check API tier or try again shortly.' });
      return;
    }

    res.status(500).json({
      error: process.env.NODE_ENV === 'production' ? 'Internal server error.' : message,
    });
  });

  return app;
}
