import { auth } from '../lib/firebase.ts';
import type {
  MatchCandidateResult,
  RecoveryPlanResult,
  VerificationEvaluationResult,
  VisionAnalysisResult,
} from '../types/trace.ts';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export async function fetchPublicStats(): Promise<{
  totalReports: number;
  lostReports: number;
  foundReports: number;
  recoveredItems: number;
  activeCities: number;
}> {
  const res = await fetch('/api/stats');
  return parseApiResponse(res);
}

export async function uploadItemImage(params: {
  filename: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}): Promise<{ imageURL: string; byteLength: number; detectedMime: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseApiResponse(res);
}

export async function analyzeImageWithVisionAgent(params: {
  imageBase64?: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  imageURL?: string;
  userHint?: string;
}): Promise<VisionAnalysisResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/agents/vision', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseApiResponse<{ analysis: VisionAnalysisResult }>(res);
  return data.analysis;
}

export interface EnrichedMatchCandidate extends MatchCandidateResult {
  lostUserId: string;
  foundUserId: string;
  lostItemName: string;
  foundItemName: string;
  lostImageURL?: string;
  foundImageURL?: string;
}

export async function analyzeMatchesForReport(
  reportId: string
): Promise<EnrichedMatchCandidate[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/matches/analyze', {
    method: 'POST',
    headers,
    body: JSON.stringify({ reportId }),
  });
  const data = await parseApiResponse<{ matches: EnrichedMatchCandidate[] }>(res);
  return data.matches;
}

export async function evaluateVerificationWithAgent(params: {
  itemName: string;
  publicDescription: string;
  evidenceSummary: string;
  identifyingMarks?: string;
  purchaseOrContextProof?: string;
  reviewerPrivateClues?: string;
}): Promise<VerificationEvaluationResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/verifications/evaluate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseApiResponse<{ evaluation: VerificationEvaluationResult }>(res);
  return data.evaluation;
}

export async function generateRecoveryPlanWithAgent(params: {
  itemName: string;
  category: string;
  city: string;
  approximateLocation: string;
  custodyStatus?: string;
}): Promise<RecoveryPlanResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/recoveries/plan', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseApiResponse<{ plan: RecoveryPlanResult }>(res);
  return data.plan;
}
