import { Type, ThinkingLevel } from '@google/genai';
import { getGeminiClient, GEMINI_MODEL } from '../gemini.ts';
import type { RecoveryPlanResult } from '../../src/types/trace.ts';

export async function runRecoveryCoordinatorAgent(params: {
  itemName: string;
  category: string;
  city: string;
  approximateLocation: string;
  custodyStatus?: string;
}): Promise<RecoveryPlanResult> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Create a safe public handoff and recovery plan for this verified item recovery.\n\nITEM DETAILS:\n${JSON.stringify(params)}`,
    config: {
      systemInstruction:
        'You are the TRACE Recovery Coordinator Agent. Recommend safe, staffed, well-lit public handoff venues (such as transit information desks, police station Safe Exchange Zones, or public library lobbies), daytime meeting windows, and privacy-protecting safety steps. Never ask users to share home addresses or personal phone numbers.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedMeetingSpots: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 safe, public, well-lit venue recommendations appropriate for the city/area.',
          },
          recommendedTimeWindow: {
            type: Type.STRING,
            description: 'Safe daytime handoff window recommendation.',
          },
          safetyChecklist: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4 to 5 concise handoff safety steps.',
          },
          coordinatorGuidance: {
            type: Type.STRING,
            description: 'Concise 2-sentence guidance summary for both parties.',
          },
        },
        required: [
          'suggestedMeetingSpots',
          'recommendedTimeWindow',
          'safetyChecklist',
          'coordinatorGuidance',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Recovery Coordinator Agent returned an empty response.');
  }

  return JSON.parse(rawText) as RecoveryPlanResult;
}
