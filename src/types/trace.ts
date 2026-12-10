export const ITEM_CATEGORIES = [
  'Electronics',
  'Wallets & Keys',
  'Bags & Luggage',
  'Watches & Jewelry',
  'Documents & IDs',
  'Accessories',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export type ReportType = 'lost' | 'found';
export type ReportStatus = 'open' | 'matched' | 'verifying' | 'recovered' | 'closed';
export type ConfidenceLabel = 'Strong match' | 'Possible match' | 'Low-confidence match';
export type MatchStatus = 'pending' | 'confirmed' | 'rejected' | 'verification_requested';
export type VerificationStatus =
  | 'pending'
  | 'evidence_requested'
  | 'under_review'
  | 'verified'
  | 'rejected';
export type RecoveryStatus =
  | 'match_detected'
  | 'verification_initiated'
  | 'verification_completed'
  | 'recovery_arranged'
  | 'successfully_recovered'
  | 'closed';
export type NotificationType = 'match' | 'verification' | 'recovery' | 'report';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  city?: string;
  notificationsEnabled: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ItemReport {
  reportId: string;
  userId: string;
  reportType: ReportType;
  itemName: string;
  category: ItemCategory;
  description: string;
  imageURL?: string;
  aiSummary?: string;
  aiTags?: string[];
  color: string;
  brand?: string;
  city: string;
  approximateLocation: string;
  custodyStatus?: string;
  distinctiveFeatures?: string;
  eventTimestamp: string;
  status: ReportStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ReportSecret {
  reportId: string;
  userId: string;
  privateDetails: string;
  serialOrMarkings?: string;
  createdAt: unknown;
}

export interface MatchRecord {
  matchId: string;
  lostReportId: string;
  foundReportId: string;
  lostUserId: string;
  foundUserId: string;
  lostItemName: string;
  foundItemName: string;
  lostImageURL?: string;
  foundImageURL?: string;
  score: number;
  confidenceLabel: ConfidenceLabel;
  explanation: string;
  matchedAttributes: string[];
  locationCompatibility: string;
  timeCompatibility: string;
  status: MatchStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface VerificationRecord {
  verificationId: string;
  matchId: string;
  claimantId: string;
  finderId: string;
  evidenceSummary: string;
  identifyingMarks?: string;
  purchaseOrContextProof?: string;
  agentRecommendation?: string;
  agentConfidenceNote?: string;
  missingInformation?: string[];
  reviewStatus: VerificationStatus;
  reviewerNotes?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface RecoveryRecord {
  recoveryId: string;
  matchId: string;
  claimantId: string;
  finderId: string;
  itemName: string;
  status: RecoveryStatus;
  suggestedMeetingSpot?: string;
  proposedTimeWindow?: string;
  safetyChecklist?: string[];
  lastActionNote?: string;
  createdAt: unknown;
  updatedAt: unknown;
  completedAt?: unknown;
}

export interface RecoveryEvent {
  eventId: string;
  actorId: string;
  actorName: string;
  actionType: 'status_change' | 'message' | 'arrangement' | 'safety_note';
  message: string;
  createdAt: unknown;
}

export interface NotificationRecord {
  notificationId: string;
  userId: string;
  actorId: string;
  title: string;
  message: string;
  type: NotificationType;
  linkPath?: string;
  read: boolean;
  createdAt: unknown;
}

export interface VisionAnalysisResult {
  itemType: string;
  category: ItemCategory;
  dominantColors: string[];
  brandDetected: string;
  visibleFeatures: string[];
  suggestedItemName: string;
  suggestedDescription: string;
}

export interface MatchCandidateResult {
  lostReportId: string;
  foundReportId: string;
  score: number;
  confidenceLabel: ConfidenceLabel;
  explanation: string;
  matchedAttributes: string[];
  locationCompatibility: string;
  timeCompatibility: string;
}

export interface VerificationEvaluationResult {
  recommendation:
    | 'Recommend manual approval'
    | 'Request additional evidence'
    | 'Insufficient or conflicting evidence';
  summary: string;
  missingInformation: string[];
  confidenceNote: string;
}

export interface RecoveryPlanResult {
  suggestedMeetingSpots: string[];
  recommendedTimeWindow: string;
  safetyChecklist: string[];
  coordinatorGuidance: string;
}
