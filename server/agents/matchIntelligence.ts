import crypto from 'node:crypto';
import { Type, ThinkingLevel } from '@google/genai';
import { getGeminiClient, GEMINI_MODEL } from '../gemini.ts';
import type { ConfidenceLabel, ItemReport, MatchCandidateResult } from '../../src/types/trace.ts';

export interface DeterministicFilterResult {
  compatible: boolean;
  reasonIfIncompatible?: string;
  deterministicScore: number; // 0 to 100
  locationCompatibility: string;
  timeCompatibility: string;
  deterministicSignals: string[];
}

function normalize(text?: string): string {
  return (text || '').trim().toLowerCase();
}

export function computeDeterministicCompatibility(
  lostReport: Pick<
    ItemReport,
    'reportType' | 'category' | 'color' | 'brand' | 'city' | 'approximateLocation' | 'eventTimestamp' | 'status'
  >,
  foundReport: Pick<
    ItemReport,
    'reportType' | 'category' | 'color' | 'brand' | 'city' | 'approximateLocation' | 'eventTimestamp' | 'status'
  >
): DeterministicFilterResult {
  if (lostReport.status === 'closed' || foundReport.status === 'closed') {
    return {
      compatible: false,
      reasonIfIncompatible: 'Report is closed.',
      deterministicScore: 0,
      locationCompatibility: 'Closed',
      timeCompatibility: 'Closed',
      deterministicSignals: [],
    };
  }

  if (lostReport.reportType === foundReport.reportType) {
    return {
      compatible: false,
      reasonIfIncompatible: 'Both reports have the same report type.',
      deterministicScore: 0,
      locationCompatibility: 'Incompatible',
      timeCompatibility: 'Incompatible',
      deterministicSignals: [],
    };
  }

  // Category gate: eliminate clearly incompatible categories unless one is 'Other'
  if (
    lostReport.category !== foundReport.category &&
    lostReport.category !== 'Other' &&
    foundReport.category !== 'Other'
  ) {
    return {
      compatible: false,
      reasonIfIncompatible: `Incompatible categories (${lostReport.category} vs ${foundReport.category}).`,
      deterministicScore: 0,
      locationCompatibility: 'Skipped',
      timeCompatibility: 'Skipped',
      deterministicSignals: [],
    };
  }

  // Time gate: an item cannot normally be found more than 48h BEFORE it was lost
  const lostDate = Date.parse(lostReport.eventTimestamp);
  const foundDate = Date.parse(foundReport.eventTimestamp);
  let timeScore = 10;
  let timeCompatibility = 'Timestamps could not be strictly compared';

  if (!Number.isNaN(lostDate) && !Number.isNaN(foundDate)) {
    const diffHours = (foundDate - lostDate) / (1000 * 60 * 60);
    if (diffHours < -48) {
      return {
        compatible: false,
        reasonIfIncompatible: 'Found timestamp precedes lost timestamp by more than 48 hours.',
        deterministicScore: 0,
        locationCompatibility: 'N/A',
        timeCompatibility: 'Found significantly earlier than lost date',
        deterministicSignals: [],
      };
    }
    const absHours = Math.abs(diffHours);
    if (absHours <= 12) {
      timeScore = 25;
      timeCompatibility = 'Within 12 hours of reported event';
    } else if (absHours <= 72) {
      timeScore = 20;
      timeCompatibility = 'Within 3 days of reported event';
    } else if (absHours <= 14 * 24) {
      timeScore = 14;
      timeCompatibility = 'Within 2 weeks of reported event';
    } else {
      timeScore = 6;
      timeCompatibility = 'More than 2 weeks apart';
    }
  }

  const signals: string[] = [];
  let score = 0;

  // Category (max 25)
  if (lostReport.category === foundReport.category) {
    score += 25;
    signals.push(`Category: ${lostReport.category}`);
  } else {
    score += 10;
  }

  // City & Location (max 25)
  const lostCity = normalize(lostReport.city);
  const foundCity = normalize(foundReport.city);
  let locationCompatibility = 'Different cities';
  if (lostCity && foundCity && lostCity === foundCity) {
    score += 20;
    locationCompatibility = `Same city (${foundReport.city})`;
    signals.push(`City: ${foundReport.city}`);
    const lostLocTokens = new Set(normalize(lostReport.approximateLocation).split(/\W+/).filter((w) => w.length > 2));
    const foundLocTokens = normalize(foundReport.approximateLocation).split(/\W+/).filter((w) => w.length > 2);
    if (foundLocTokens.some((t) => lostLocTokens.has(t))) {
      score += 5;
      locationCompatibility = `Same city & overlapping area (${foundReport.city})`;
      signals.push('Overlapping neighborhood/venue');
    }
  } else if (lostCity && foundCity && (lostCity.includes(foundCity) || foundCity.includes(lostCity))) {
    score += 14;
    locationCompatibility = `Adjacent metro (${foundReport.city})`;
  }

  // Color (max 15)
  const lostColor = normalize(lostReport.color);
  const foundColor = normalize(foundReport.color);
  if (lostColor && foundColor && (lostColor === foundColor || lostColor.includes(foundColor) || foundColor.includes(lostColor))) {
    score += 15;
    signals.push(`Color: ${foundReport.color}`);
  }

  // Brand (max 10)
  const lostBrand = normalize(lostReport.brand);
  const foundBrand = normalize(foundReport.brand);
  if (lostBrand && foundBrand && (lostBrand === foundBrand || lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand))) {
    score += 10;
    signals.push(`Brand: ${foundReport.brand}`);
  }

  score += timeScore;

  return {
    compatible: true,
    deterministicScore: Math.min(100, Math.round(score)),
    locationCompatibility,
    timeCompatibility,
    deterministicSignals: signals,
  };
}

export function classifyConfidenceLabel(score: number): ConfidenceLabel {
  if (score >= 75) return 'Strong match';
  if (score >= 50) return 'Possible match';
  return 'Low-confidence match';
}

const matchCache = new Map<string, MatchCandidateResult[]>();

export async function runMatchIntelligenceAgent(params: {
  sourceReport: ItemReport;
  candidateReports: ItemReport[];
}): Promise<MatchCandidateResult[]> {
  const { sourceReport, candidateReports } = params;

  const preFiltered = candidateReports
    .filter((c) => c.reportId !== sourceReport.reportId && c.userId !== sourceReport.userId)
    .map((candidate) => {
      const lost = sourceReport.reportType === 'lost' ? sourceReport : candidate;
      const found = sourceReport.reportType === 'found' ? sourceReport : candidate;
      const det = computeDeterministicCompatibility(lost, found);
      return { candidate, lost, found, det };
    })
    .filter((item) => item.det.compatible)
    .sort((a, b) => b.det.deterministicScore - a.det.deterministicScore)
    .slice(0, 8);

  if (preFiltered.length === 0) {
    return [];
  }

  const cacheSignature = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        source: [sourceReport.reportId, sourceReport.updatedAt, sourceReport.description],
        candidates: preFiltered.map((p) => [p.candidate.reportId, p.candidate.updatedAt]),
      })
    )
    .digest('hex');

  const cached = matchCache.get(cacheSignature);
  if (cached) {
    return cached;
  }

  const ai = getGeminiClient();

  const candidatePayload = preFiltered.map(({ candidate, lost, found, det }) => ({
    candidateReportId: candidate.reportId,
    lostReportId: lost.reportId,
    foundReportId: found.reportId,
    deterministicScore: det.deterministicScore,
    locationCompatibility: det.locationCompatibility,
    timeCompatibility: det.timeCompatibility,
    candidateSummary: {
      itemName: candidate.itemName,
      category: candidate.category,
      color: candidate.color,
      brand: candidate.brand || '',
      city: candidate.city,
      approximateLocation: candidate.approximateLocation,
      description: candidate.description,
      distinctiveFeatures: candidate.distinctiveFeatures || '',
      aiTags: candidate.aiTags || [],
      aiSummary: candidate.aiSummary || '',
    },
  }));

  const sourcePayload = {
    reportId: sourceReport.reportId,
    reportType: sourceReport.reportType,
    itemName: sourceReport.itemName,
    category: sourceReport.category,
    color: sourceReport.color,
    brand: sourceReport.brand || '',
    city: sourceReport.city,
    approximateLocation: sourceReport.approximateLocation,
    description: sourceReport.description,
    distinctiveFeatures: sourceReport.distinctiveFeatures || '',
    aiTags: sourceReport.aiTags || [],
    aiSummary: sourceReport.aiSummary || '',
  };

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Compare the source ${sourceReport.reportType} item report against each pre-filtered candidate report. Evaluate semantic, functional, and visual alignment.\n\nSOURCE REPORT:\n${JSON.stringify(sourcePayload)}\n\nCANDIDATES:\n${JSON.stringify(candidatePayload)}`,
    config: {
      systemInstruction:
        'You are the TRACE Match Intelligence Agent. Score semantic and visual compatibility (0-100) honestly without fabricating details. Never call a heuristic score a statistical probability. Provide concise, evidence-grounded explanations.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          evaluations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                candidateReportId: { type: Type.STRING },
                semanticScore: {
                  type: Type.INTEGER,
                  description: '0-100 semantic and visual compatibility score.',
                },
                matchedAttributes: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Up to 6 concrete matching characteristics.',
                },
                explanation: {
                  type: Type.STRING,
                  description: 'Concise 2-3 sentence explanation citing matching and differing signals.',
                },
              },
              required: ['candidateReportId', 'semanticScore', 'matchedAttributes', 'explanation'],
            },
          },
        },
        required: ['evaluations'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Match Intelligence Agent returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as {
    evaluations: Array<{
      candidateReportId: string;
      semanticScore: number;
      matchedAttributes: string[];
      explanation: string;
    }>;
  };

  const results: MatchCandidateResult[] = [];

  for (const item of preFiltered) {
    const evalItem = parsed.evaluations.find(
      (e) => e.candidateReportId === item.candidate.reportId
    );
    if (!evalItem) continue;

    const boundedSemantic = Math.max(0, Math.min(100, Number(evalItem.semanticScore) || 0));
    const weightedScore = Math.round(item.det.deterministicScore * 0.4 + boundedSemantic * 0.6);

    if (weightedScore < 35) continue;

    const mergedAttributes = Array.from(
      new Set([
        ...item.det.deterministicSignals,
        ...(evalItem.matchedAttributes || []),
      ])
    ).slice(0, 10);

    results.push({
      lostReportId: item.lost.reportId,
      foundReportId: item.found.reportId,
      score: weightedScore,
      confidenceLabel: classifyConfidenceLabel(weightedScore),
      explanation: evalItem.explanation.slice(0, 1400),
      matchedAttributes: mergedAttributes,
      locationCompatibility: item.det.locationCompatibility,
      timeCompatibility: item.det.timeCompatibility,
    });
  }

  results.sort((a, b) => b.score - a.score);

  if (matchCache.size > 100) {
    const firstKey = matchCache.keys().next().value;
    if (firstKey) matchCache.delete(firstKey);
  }
  matchCache.set(cacheSignature, results);

  return results;
}
