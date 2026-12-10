import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApiApp } from '../server/app.ts';
import { reportFormSchema, uploadPayloadSchema, verificationFormSchema } from '../src/lib/validation.ts';

const app = createApiApp();

describe('TRACE Backend API Security, Health & Validation', () => {
  it('returns healthy status on /health and /api/health', async () => {
    const r1 = await request(app).get('/health');
    expect(r1.status).toBe(200);
    expect(r1.body.status).toBe('ok');
    expect(r1.body.service).toBe('trace');

    const r2 = await request(app).get('/api/health');
    expect(r2.status).toBe(200);
    expect(r2.body.status).toBe('ok');
  });

  it('rejects unauthenticated requests to protected endpoints with 401', async () => {
    const endpoints: Array<{ method: 'get' | 'post' | 'patch' | 'delete'; path: string }> = [
      { method: 'get', path: '/api/me' },
      { method: 'post', path: '/api/reports' },
      { method: 'patch', path: '/api/reports/rep_123' },
      { method: 'delete', path: '/api/reports/rep_123' },
      { method: 'post', path: '/api/uploads' },
      { method: 'post', path: '/api/agents/vision' },
      { method: 'post', path: '/api/matches/analyze' },
      { method: 'get', path: '/api/matches' },
      { method: 'post', path: '/api/verifications' },
      { method: 'post', path: '/api/recoveries' },
      { method: 'get', path: '/api/notifications' },
    ];

    for (const ep of endpoints) {
      const res = await request(app)[ep.method](ep.path).send({});
      expect(res.status).toBe(401);
      expect(res.body.error).toBeDefined();
    }
  });

  it('rejects forged bearer tokens with 401', async () => {
    const res = await request(app)
      .get('/api/me')
      .set('Authorization', 'Bearer forged.jwt.token');
    expect(res.status).toBe(401);
  });

  it('validates report, verification, and upload schemas strictly', () => {
    const badReport = reportFormSchema.safeParse({
      reportType: 'lost',
      itemName: 'A',
      category: 'Electronics',
      description: 'Short',
      color: '',
      city: '',
      approximateLocation: 'X',
      eventTimestamp: '2026',
    });
    expect(badReport.success).toBe(false);

    const goodReport = reportFormSchema.safeParse({
      reportType: 'lost',
      itemName: 'Sony WH-1000XM5 Headphones',
      category: 'Electronics',
      description: 'Matte black over-ear wireless headphones lost near transit platform.',
      color: 'Black',
      brand: 'Sony',
      city: 'Seattle',
      approximateLocation: 'Westlake Station',
      eventTimestamp: '2026-12-09T14:30',
      privateDetails: 'Small scratch on right earcup hinge',
    });
    expect(goodReport.success).toBe(true);

    const badUpload = uploadPayloadSchema.safeParse({
      filename: 'payload.svg',
      mimeType: 'image/svg+xml',
      dataBase64: 'PHN2Zz48L3N2Zz4=',
    });
    expect(badUpload.success).toBe(false);

    const badVerification = verificationFormSchema.safeParse({
      evidenceSummary: 'mine',
    });
    expect(badVerification.success).toBe(false);
  });
});
