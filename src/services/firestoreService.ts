import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { makeSafeId } from '../lib/utils.ts';
import type { EnrichedMatchCandidate } from './api.ts';
import type {
  ItemReport,
  MatchRecord,
  MatchStatus,
  NotificationRecord,
  NotificationType,
  RecoveryEvent,
  RecoveryPlanResult,
  RecoveryRecord,
  RecoveryStatus,
  ReportSecret,
  ReportStatus,
  ReportType,
  UserProfile,
  VerificationEvaluationResult,
  VerificationRecord,
  VerificationStatus,
} from '../types/trace.ts';
import type {
  ReportFormInput,
  VerificationFormInput,
} from '../lib/validation.ts';

export async function ensureUserProfile(user: User): Promise<UserProfile | null> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    if (!user.emailVerified) {
      return null;
    }
    const profilePayload = {
      uid: user.uid,
      displayName: (user.displayName || user.email?.split('@')[0] || 'TRACE Member').slice(0, 100),
      email: (user.email || '').slice(0, 200),
      photoURL: (user.photoURL || '').slice(0, 1000),
      city: '',
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profilePayload);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() as UserProfile) || null;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: { displayName: string; city: string; notificationsEnabled: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 100),
      city: updates.city.trim().slice(0, 100),
      notificationsEnabled: updates.notificationsEnabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createReport(params: {
  uid: string;
  input: ReportFormInput;
  imageURL?: string;
  aiSummary?: string;
  aiTags?: string[];
}): Promise<string> {
  const reportId = makeSafeId('rep');
  const reportPath = `reports/${reportId}`;
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reportId,
      userId: params.uid,
      reportType: params.input.reportType,
      itemName: params.input.itemName.trim().slice(0, 140),
      category: params.input.category,
      description: params.input.description.trim().slice(0, 2000),
      imageURL: (params.imageURL || '').slice(0, 2000),
      aiSummary: (params.aiSummary || '').slice(0, 800),
      aiTags: (params.aiTags || []).slice(0, 12).map((t) => String(t).slice(0, 60)),
      color: params.input.color.trim().slice(0, 60),
      brand: (params.input.brand || '').trim().slice(0, 80),
      city: params.input.city.trim().slice(0, 100),
      approximateLocation: params.input.approximateLocation.trim().slice(0, 200),
      custodyStatus: (params.input.custodyStatus || '').trim().slice(0, 80),
      distinctiveFeatures: (params.input.distinctiveFeatures || '').trim().slice(0, 500),
      eventTimestamp: params.input.eventTimestamp.trim().slice(0, 40),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.input.privateDetails && params.input.privateDetails.trim().length > 0) {
      await setDoc(doc(db, 'report_secrets', reportId), {
        reportId,
        userId: params.uid,
        privateDetails: params.input.privateDetails.trim().slice(0, 1500),
        serialOrMarkings: (params.input.serialOrMarkings || '').trim().slice(0, 300),
        createdAt: serverTimestamp(),
      });
    }

    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, reportPath);
  }
}

export async function listPublicReports(reportType?: ReportType): Promise<ItemReport[]> {
  const path = 'reports';
  try {
    const q = reportType
      ? query(collection(db, 'reports'), where('reportType', '==', reportType), limit(100))
      : query(
          collection(db, 'reports'),
          where('reportType', 'in', ['lost', 'found']),
          limit(100)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ItemReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listUserReports(uid: string): Promise<ItemReport[]> {
  const path = 'reports';
  try {
    const q = query(
      collection(db, 'reports'),
      where('reportType', 'in', ['lost', 'found']),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ItemReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getReportById(reportId: string): Promise<ItemReport | null> {
  const path = `reports/${reportId}`;
  try {
    const snap = await getDoc(doc(db, 'reports', reportId));
    return snap.exists() ? (snap.data() as ItemReport) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getOwnReportSecret(reportId: string): Promise<ReportSecret | null> {
  const path = `report_secrets/${reportId}`;
  try {
    const snap = await getDoc(doc(db, 'report_secrets', reportId));
    return snap.exists() ? (snap.data() as ReportSecret) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateReportStatus(reportId: string, status: ReportStatus): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteReport(reportId: string): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createNotification(params: {
  recipientUserId: string;
  actorId: string;
  title: string;
  message: string;
  type: NotificationType;
  linkPath?: string;
}): Promise<string> {
  const notificationId = makeSafeId('notif');
  const path = `notifications/${notificationId}`;
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      userId: params.recipientUserId,
      actorId: params.actorId,
      title: params.title.slice(0, 140),
      message: params.message.slice(0, 500),
      type: params.type,
      linkPath: (params.linkPath || '').slice(0, 200),
      read: false,
      createdAt: serverTimestamp(),
    });
    return notificationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveDiscoveredMatch(params: {
  actorUid: string;
  candidate: EnrichedMatchCandidate;
}): Promise<string> {
  const { candidate, actorUid } = params;
  const deterministicMatchId = `match_${candidate.lostReportId}_${candidate.foundReportId}`.slice(
    0,
    120
  );
  const path = `matches/${deterministicMatchId}`;
  try {
    const ref = doc(db, 'matches', deterministicMatchId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return deterministicMatchId;
    }

    await setDoc(ref, {
      matchId: deterministicMatchId,
      lostReportId: candidate.lostReportId,
      foundReportId: candidate.foundReportId,
      lostUserId: candidate.lostUserId,
      foundUserId: candidate.foundUserId,
      lostItemName: candidate.lostItemName.slice(0, 140),
      foundItemName: candidate.foundItemName.slice(0, 140),
      lostImageURL: (candidate.lostImageURL || '').slice(0, 2000),
      foundImageURL: (candidate.foundImageURL || '').slice(0, 2000),
      score: Math.max(0, Math.min(100, Math.round(candidate.score))),
      confidenceLabel: candidate.confidenceLabel,
      explanation: candidate.explanation.slice(0, 1500),
      matchedAttributes: (candidate.matchedAttributes || []).slice(0, 12),
      locationCompatibility: candidate.locationCompatibility.slice(0, 200),
      timeCompatibility: candidate.timeCompatibility.slice(0, 200),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const recipientUserId =
      actorUid === candidate.lostUserId ? candidate.foundUserId : candidate.lostUserId;

    if (recipientUserId && recipientUserId !== actorUid) {
      await createNotification({
        recipientUserId,
        actorId: actorUid,
        title: `New ${candidate.confidenceLabel}: ${candidate.lostItemName}`,
        message: `TRACE Match Intelligence flagged a ${candidate.score}% compatibility candidate between "${candidate.lostItemName}" and "${candidate.foundItemName}".`,
        type: 'match',
        linkPath: `/matches/${deterministicMatchId}`,
      });
    }

    return deterministicMatchId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listUserMatches(uid: string): Promise<MatchRecord[]> {
  const path = 'matches';
  try {
    const [lostSnap, foundSnap] = await Promise.all([
      getDocs(query(collection(db, 'matches'), where('lostUserId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'matches'), where('foundUserId', '==', uid), limit(50))),
    ]);
    const map = new Map<string, MatchRecord>();
    for (const d of [...lostSnap.docs, ...foundSnap.docs]) {
      map.set(d.id, d.data() as MatchRecord);
    }
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getMatchById(matchId: string): Promise<MatchRecord | null> {
  const path = `matches/${matchId}`;
  try {
    const snap = await getDoc(doc(db, 'matches', matchId));
    return snap.exists() ? (snap.data() as MatchRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateMatchStatus(matchId: string, status: MatchStatus): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await updateDoc(doc(db, 'matches', matchId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getVerificationByMatchId(
  uid: string,
  matchId: string
): Promise<VerificationRecord | null> {
  const path = 'verifications';
  try {
    const [asClaimant, asFinder] = await Promise.all([
      getDocs(
        query(
          collection(db, 'verifications'),
          where('claimantId', '==', uid),
          where('matchId', '==', matchId),
          limit(1)
        )
      ),
      getDocs(
        query(
          collection(db, 'verifications'),
          where('finderId', '==', uid),
          where('matchId', '==', matchId),
          limit(1)
        )
      ),
    ]);
    const docSnap = asClaimant.docs[0] || asFinder.docs[0];
    return docSnap ? (docSnap.data() as VerificationRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createVerificationClaim(params: {
  match: MatchRecord;
  claimantId: string;
  input: VerificationFormInput;
  evaluation?: VerificationEvaluationResult;
}): Promise<string> {
  const verificationId = makeSafeId('ver');
  const path = `verifications/${verificationId}`;
  try {
    await setDoc(doc(db, 'verifications', verificationId), {
      verificationId,
      matchId: params.match.matchId,
      claimantId: params.claimantId,
      finderId: params.match.foundUserId,
      evidenceSummary: params.input.evidenceSummary.trim().slice(0, 2000),
      identifyingMarks: (params.input.identifyingMarks || '').trim().slice(0, 1000),
      purchaseOrContextProof: (params.input.purchaseOrContextProof || '').trim().slice(0, 1000),
      agentRecommendation: params.evaluation?.summary?.slice(0, 2000) || '',
      agentConfidenceNote: params.evaluation?.confidenceNote?.slice(0, 500) || '',
      missingInformation: (params.evaluation?.missingInformation || []).slice(0, 10),
      reviewStatus: 'under_review',
      reviewerNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateMatchStatus(params.match.matchId, 'verification_requested');

    await createNotification({
      recipientUserId: params.match.foundUserId,
      actorId: params.claimantId,
      title: `Ownership verification submitted`,
      message: `The claimant for "${params.match.lostItemName}" submitted ownership evidence for your review.`,
      type: 'verification',
      linkPath: `/matches/${params.match.matchId}`,
    });

    return verificationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function submitAdditionalEvidence(params: {
  verification: VerificationRecord;
  claimantId: string;
  input: VerificationFormInput;
  evaluation?: VerificationEvaluationResult;
}): Promise<void> {
  const path = `verifications/${params.verification.verificationId}`;
  try {
    await updateDoc(doc(db, 'verifications', params.verification.verificationId), {
      evidenceSummary: params.input.evidenceSummary.trim().slice(0, 2000),
      identifyingMarks: (params.input.identifyingMarks || '').trim().slice(0, 1000),
      purchaseOrContextProof: (params.input.purchaseOrContextProof || '').trim().slice(0, 1000),
      agentRecommendation: params.evaluation?.summary?.slice(0, 2000) || '',
      agentConfidenceNote: params.evaluation?.confidenceNote?.slice(0, 500) || '',
      missingInformation: (params.evaluation?.missingInformation || []).slice(0, 10),
      reviewStatus: 'under_review',
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      recipientUserId: params.verification.finderId,
      actorId: params.claimantId,
      title: `Updated ownership evidence received`,
      message: `New verification details are ready for your review.`,
      type: 'verification',
      linkPath: `/matches/${params.verification.matchId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function reviewVerificationDecision(params: {
  verification: VerificationRecord;
  match: MatchRecord;
  finderId: string;
  reviewStatus: VerificationStatus;
  reviewerNotes: string;
  evaluation?: VerificationEvaluationResult;
  recoveryPlan?: RecoveryPlanResult;
}): Promise<void> {
  const path = `verifications/${params.verification.verificationId}`;
  try {
    await updateDoc(doc(db, 'verifications', params.verification.verificationId), {
      reviewStatus: params.reviewStatus,
      reviewerNotes: params.reviewerNotes.trim().slice(0, 1000),
      ...(params.evaluation
        ? {
            agentRecommendation: params.evaluation.summary.slice(0, 2000),
            agentConfidenceNote: params.evaluation.confidenceNote.slice(0, 500),
            missingInformation: params.evaluation.missingInformation.slice(0, 10),
          }
        : {}),
      updatedAt: serverTimestamp(),
    });

    if (params.reviewStatus === 'verified') {
      await updateMatchStatus(params.match.matchId, 'confirmed');
      const recoveryId = makeSafeId('rec');
      await setDoc(doc(db, 'recoveries', recoveryId), {
        recoveryId,
        matchId: params.match.matchId,
        claimantId: params.verification.claimantId,
        finderId: params.finderId,
        itemName: params.match.lostItemName.slice(0, 140),
        status: 'verification_completed',
        suggestedMeetingSpot:
          params.recoveryPlan?.suggestedMeetingSpots?.[0]?.slice(0, 300) ||
          'Public transit station customer service desk or municipal Safe Exchange Zone',
        proposedTimeWindow:
          params.recoveryPlan?.recommendedTimeWindow?.slice(0, 120) ||
          'Daytime hours (10:00 AM - 4:00 PM)',
        safetyChecklist: (
          params.recoveryPlan?.safetyChecklist || [
            'Meet in a staffed, well-lit public venue.',
            'Keep personal phone numbers and home addresses private.',
            'Verify item condition together before confirming handoff.',
          ]
        ).slice(0, 10),
        lastActionNote: 'Ownership verified; recovery coordination initialized.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const eventId = makeSafeId('evt');
      await setDoc(doc(db, 'recoveries', recoveryId, 'events', eventId), {
        eventId,
        actorId: params.finderId,
        actorName: 'Verification Reviewer',
        actionType: 'status_change',
        message: 'Ownership verification approved. Safe recovery workflow initiated.',
        createdAt: serverTimestamp(),
      });
    }

    await createNotification({
      recipientUserId: params.verification.claimantId,
      actorId: params.finderId,
      title: `Verification ${params.reviewStatus.replace('_', ' ')}`,
      message:
        params.reviewStatus === 'verified'
          ? `Your ownership claim for "${params.match.lostItemName}" was verified. Open Recovery Coordination to arrange a safe handoff.`
          : `The finder updated your verification status to "${params.reviewStatus.replace('_', ' ')}".`,
      type: params.reviewStatus === 'verified' ? 'recovery' : 'verification',
      linkPath: `/matches/${params.match.matchId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listUserRecoveries(uid: string): Promise<RecoveryRecord[]> {
  const path = 'recoveries';
  try {
    const [asClaimant, asFinder] = await Promise.all([
      getDocs(query(collection(db, 'recoveries'), where('claimantId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'recoveries'), where('finderId', '==', uid), limit(50))),
    ]);
    const map = new Map<string, RecoveryRecord>();
    for (const d of [...asClaimant.docs, ...asFinder.docs]) {
      map.set(d.id, d.data() as RecoveryRecord);
    }
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getRecoveryByMatchId(
  uid: string,
  matchId: string
): Promise<RecoveryRecord | null> {
  const path = 'recoveries';
  try {
    const [asClaimant, asFinder] = await Promise.all([
      getDocs(
        query(
          collection(db, 'recoveries'),
          where('claimantId', '==', uid),
          where('matchId', '==', matchId),
          limit(1)
        )
      ),
      getDocs(
        query(
          collection(db, 'recoveries'),
          where('finderId', '==', uid),
          where('matchId', '==', matchId),
          limit(1)
        )
      ),
    ]);
    const snap = asClaimant.docs[0] || asFinder.docs[0];
    return snap ? (snap.data() as RecoveryRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listRecoveryEvents(recoveryId: string): Promise<RecoveryEvent[]> {
  const path = `recoveries/${recoveryId}/events`;
  try {
    const snap = await getDocs(
      query(collection(db, 'recoveries', recoveryId, 'events'), limit(50))
    );
    return snap.docs.map((d) => d.data() as RecoveryEvent);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateRecoveryAndLogEvent(params: {
  recovery: RecoveryRecord;
  actorId: string;
  actorName: string;
  status: RecoveryStatus;
  suggestedMeetingSpot?: string;
  proposedTimeWindow?: string;
  message: string;
}): Promise<void> {
  const path = `recoveries/${params.recovery.recoveryId}`;
  try {
    const updates: Record<string, unknown> = {
      status: params.status,
      lastActionNote: params.message.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    };
    if (params.suggestedMeetingSpot !== undefined) {
      updates.suggestedMeetingSpot = params.suggestedMeetingSpot.trim().slice(0, 300);
    }
    if (params.proposedTimeWindow !== undefined) {
      updates.proposedTimeWindow = params.proposedTimeWindow.trim().slice(0, 120);
    }
    if (params.status === 'successfully_recovered') {
      updates.completedAt = serverTimestamp();
    }

    await updateDoc(doc(db, 'recoveries', params.recovery.recoveryId), updates);

    const eventId = makeSafeId('evt');
    await setDoc(doc(db, 'recoveries', params.recovery.recoveryId, 'events', eventId), {
      eventId,
      actorId: params.actorId,
      actorName: params.actorName.slice(0, 100),
      actionType: params.suggestedMeetingSpot ? 'arrangement' : 'status_change',
      message: params.message.trim().slice(0, 800),
      createdAt: serverTimestamp(),
    });

    const recipientUserId =
      params.actorId === params.recovery.claimantId
        ? params.recovery.finderId
        : params.recovery.claimantId;

    await createNotification({
      recipientUserId,
      actorId: params.actorId,
      title: `Recovery update: ${params.recovery.itemName}`,
      message: params.message.trim().slice(0, 480),
      type: 'recovery',
      linkPath: `/matches/${params.recovery.matchId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeUserNotifications(
  uid: string,
  onData: (items: NotificationRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, 'notifications'), where('userId', '==', uid), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as NotificationRecord);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
