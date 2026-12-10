import { Type, ThinkingLevel } from '@google/genai';
import { getGeminiClient, GEMINI_MODEL } from '../gemini.ts';
import type { VerificationEvaluationResult } from '../../src/types/trace.ts';

export async function runVerificationAgent(params: {
  itemName: string;
  publicDescription: string;
  evidenceSummary: string;
  identifyingMarks?: string;
  purchaseOrContextProof?: string;
  reviewerPrivateClues?: string;
}): Promise<VerificationEvaluationResult> {
  const ai = getGeminiClient();

  const promptPayload = {
    itemName: params.itemName,
    publicDescription: params.publicDescription,
    claimantSubmission: {
      evidenceSummary: params.evidenceSummary,
      identifyingMarks: params.identifyingMarks || '',
      purchaseOrContextProof: params.purchaseOrContextProof || '',
    },
    reviewerPrivateReference: params.reviewerPrivateClues || 'Not provided by reviewer yet',
  };

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Evaluate the claimant's ownership verification evidence carefully.\n\nDATA:\n${JSON.stringify(promptPayload)}`,
    config: {
      systemInstruction:
        'You are the TRACE Ownership Verification Agent. Organize submitted evidence, identify missing details, and compare against any private reference clues provided by the finder without revealing private reference clues verbatim. NEVER declare legal ownership independently—always frame output as a recommendation for human review.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendation: {
            type: Type.STRING,
            enum: [
              'Recommend manual approval',
              'Request additional evidence',
              'Insufficient or conflicting evidence',
            ],
          },
          summary: {
            type: Type.STRING,
            description: 'Structured summary comparing submitted evidence with item context (do not reveal hidden reference details).',
          },
          missingInformation: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 5 specific questions or evidence items needed to increase certainty.',
          },
          confidenceNote: {
            type: Type.STRING,
            description: 'Brief advisory note reminding the human reviewer that final ownership confirmation is manual.',
          },
        },
        required: ['recommendation', 'summary', 'missingInformation', 'confidenceNote'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Verification Agent returned an empty response.');
  }

  return JSON.parse(rawText) as VerificationEvaluationResult;
}
