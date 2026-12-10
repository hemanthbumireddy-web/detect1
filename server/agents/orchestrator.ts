import { runVisionDetectiveAgent } from './visionDetective.ts';
import { runMatchIntelligenceAgent } from './matchIntelligence.ts';
import { runVerificationAgent } from './verificationAgent.ts';
import { runRecoveryCoordinatorAgent } from './recoveryCoordinator.ts';
import { logEvent } from '../utils/logger.ts';
import type {
  ItemReport,
  MatchCandidateResult,
  RecoveryPlanResult,
  VerificationEvaluationResult,
  VisionAnalysisResult,
} from '../../src/types/trace.ts';

export const TraceOrchestrator = {
  async analyzeItemImage(input: {
    actorUid: string;
    imageBase64?: string;
    mimeType?: string;
    imageURL?: string;
    userHint?: string;
  }): Promise<VisionAnalysisResult> {
    logEvent('INFO', 'Orchestrator invoking Vision Detective', {
      actorUid: input.actorUid,
      hasImageURL: Boolean(input.imageURL),
    });
    const result = await runVisionDetectiveAgent(input);
    logEvent('INFO', 'Vision Detective completed', {
      actorUid: input.actorUid,
      category: result.category,
    });
    return result;
  },

  async discoverMatches(input: {
    actorUid: string;
    sourceReport: ItemReport;
    candidateReports: ItemReport[];
  }): Promise<MatchCandidateResult[]> {
    logEvent('INFO', 'Orchestrator invoking Match Intelligence Agent', {
      actorUid: input.actorUid,
      sourceReportId: input.sourceReport.reportId,
      candidateCount: input.candidateReports.length,
    });
    const matches = await runMatchIntelligenceAgent({
      sourceReport: input.sourceReport,
      candidateReports: input.candidateReports,
    });
    logEvent('INFO', 'Match Intelligence completed', {
      actorUid: input.actorUid,
      matchesFound: matches.length,
    });
    return matches;
  },

  async evaluateVerification(input: {
    actorUid: string;
    itemName: string;
    publicDescription: string;
    evidenceSummary: string;
    identifyingMarks?: string;
    purchaseOrContextProof?: string;
    reviewerPrivateClues?: string;
  }): Promise<VerificationEvaluationResult> {
    logEvent('INFO', 'Orchestrator invoking Verification Agent', {
      actorUid: input.actorUid,
      hasReviewerClues: Boolean(input.reviewerPrivateClues),
    });
    const evaluation = await runVerificationAgent(input);
    logEvent('INFO', 'Verification Agent completed', {
      actorUid: input.actorUid,
      recommendation: evaluation.recommendation,
    });
    return evaluation;
  },

  async planRecovery(input: {
    actorUid: string;
    itemName: string;
    category: string;
    city: string;
    approximateLocation: string;
    custodyStatus?: string;
  }): Promise<RecoveryPlanResult> {
    logEvent('INFO', 'Orchestrator invoking Recovery Coordinator Agent', {
      actorUid: input.actorUid,
      city: input.city,
    });
    const plan = await runRecoveryCoordinatorAgent(input);
    logEvent('INFO', 'Recovery Coordinator completed', {
      actorUid: input.actorUid,
      spotsCount: plan.suggestedMeetingSpots.length,
    });
    return plan;
  },
};
