import crypto from 'node:crypto';
import { Type, ThinkingLevel } from '@google/genai';
import { getGeminiClient, GEMINI_MODEL } from '../gemini.ts';
import { resolveLocalImageForAgent } from '../utils/uploads.ts';
import { ITEM_CATEGORIES, type VisionAnalysisResult } from '../../src/types/trace.ts';

const visionCache = new Map<string, VisionAnalysisResult>();

export async function runVisionDetectiveAgent(params: {
  imageBase64?: string;
  mimeType?: string;
  imageURL?: string;
  userHint?: string;
}): Promise<VisionAnalysisResult> {
  let mimeType = params.mimeType || 'image/jpeg';
  let base64Data = params.imageBase64?.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

  if (!base64Data && params.imageURL) {
    const local = resolveLocalImageForAgent(params.imageURL);
    if (local) {
      mimeType = local.mimeType;
      base64Data = local.dataBase64;
    }
  }

  if (!base64Data) {
    throw new Error('A valid uploaded image is required for Vision Detective analysis.');
  }

  const cacheKey = crypto
    .createHash('sha256')
    .update(`${mimeType}:${base64Data.slice(0, 4096)}:${base64Data.length}:${params.userHint || ''}`)
    .digest('hex');

  const cached = visionCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const ai = getGeminiClient();

  const promptText = [
    'Analyze this lost-or-found item photograph objectively.',
    'Extract structured visual attributes to assist semantic lost-and-found matching.',
    'Do not invent serial numbers or text that is not clearly visible.',
    params.userHint ? `User context hint: ${params.userHint}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        { text: promptText },
      ],
    },
    config: {
      systemInstruction:
        'You are the TRACE Vision Detective Agent. Inspect item photos precisely and output structured JSON attributes.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          itemType: {
            type: Type.STRING,
            description: 'Specific object type (e.g., Wireless over-ear headphones, Leather bifold wallet).',
          },
          category: {
            type: Type.STRING,
            enum: [...ITEM_CATEGORIES],
            description: 'Closest matching TRACE item category.',
          },
          dominantColors: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 3 visible dominant colors.',
          },
          brandDetected: {
            type: Type.STRING,
            description: 'Visible brand name if legible, otherwise "Unbranded / Not visible".',
          },
          visibleFeatures: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 6 concrete visual details (materials, straps, wear marks, ports, logos).',
          },
          suggestedItemName: {
            type: Type.STRING,
            description: 'Concise 2-6 word item title.',
          },
          suggestedDescription: {
            type: Type.STRING,
            description: 'Clear 2-3 sentence objective visual description suitable for a public listing.',
          },
        },
        required: [
          'itemType',
          'category',
          'dominantColors',
          'brandDetected',
          'visibleFeatures',
          'suggestedItemName',
          'suggestedDescription',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Vision Detective returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as VisionAnalysisResult;
  if (visionCache.size > 200) {
    const firstKey = visionCache.keys().next().value;
    if (firstKey) visionCache.delete(firstKey);
  }
  visionCache.set(cacheKey, parsed);
  return parsed;
}
