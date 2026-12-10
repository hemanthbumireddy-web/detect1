import { describe, expect, it } from 'vitest';
import {
  classifyConfidenceLabel,
  computeDeterministicCompatibility,
} from '../server/agents/matchIntelligence.ts';
import { detectImageMagicBytes } from '../server/utils/uploads.ts';

describe('TRACE Hybrid Matching Engine - Deterministic Filters', () => {
  const baseLost = {
    reportType: 'lost' as const,
    category: 'Electronics' as const,
    color: 'Black',
    brand: 'Sony',
    city: 'Seattle',
    approximateLocation: 'Central Transit Station',
    eventTimestamp: '2026-12-08T10:00',
    status: 'open' as const,
  };

  const baseFound = {
    reportType: 'found' as const,
    category: 'Electronics' as const,
    color: 'Matte Black',
    brand: 'Sony',
    city: 'Seattle',
    approximateLocation: 'Transit Station Concourse',
    eventTimestamp: '2026-12-08T14:00',
    status: 'open' as const,
  };

  it('scores highly compatible lost and found items accurately', () => {
    const res = computeDeterministicCompatibility(baseLost, baseFound);
    expect(res.compatible).toBe(true);
    expect(res.deterministicScore).toBeGreaterThanOrEqual(85);
    expect(res.locationCompatibility).toContain('Seattle');
    expect(res.timeCompatibility).toContain('12 hours');
    expect(res.deterministicSignals).toContain('Category: Electronics');
  });

  it('rejects items from incompatible concrete categories', () => {
    const res = computeDeterministicCompatibility(baseLost, {
      ...baseFound,
      category: 'Wallets & Keys',
    });
    expect(res.compatible).toBe(false);
    expect(res.deterministicScore).toBe(0);
  });

  it('rejects items found more than 48 hours before the lost timestamp', () => {
    const res = computeDeterministicCompatibility(baseLost, {
      ...baseFound,
      eventTimestamp: '2026-12-05T08:00',
    });
    expect(res.compatible).toBe(false);
    expect(res.reasonIfIncompatible).toContain('48 hours');
  });

  it('rejects closed reports and same-type comparisons', () => {
    expect(
      computeDeterministicCompatibility(baseLost, { ...baseFound, status: 'closed' }).compatible
    ).toBe(false);
    expect(
      computeDeterministicCompatibility(baseLost, { ...baseFound, reportType: 'lost' }).compatible
    ).toBe(false);
  });

  it('maps weighted scores to transparent non-probabilistic confidence labels', () => {
    expect(classifyConfidenceLabel(82)).toBe('Strong match');
    expect(classifyConfidenceLabel(62)).toBe('Possible match');
    expect(classifyConfidenceLabel(41)).toBe('Low-confidence match');
  });
});

describe('Image Magic-Byte Upload Validation', () => {
  it('accepts valid JPEG, PNG, and WEBP signatures and rejects spoofed files', () => {
    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webpBuf = Buffer.from('RIFF0000WEBP');
    const fakeScriptBuf = Buffer.from('<script>alert(1)</script>');

    expect(detectImageMagicBytes(jpegBuf)).toBe('image/jpeg');
    expect(detectImageMagicBytes(pngBuf)).toBe('image/png');
    expect(detectImageMagicBytes(webpBuf)).toBe('image/webp');
    expect(detectImageMagicBytes(fakeScriptBuf)).toBeNull();
  });
});
