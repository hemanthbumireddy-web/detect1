import { z } from 'zod';
import { ITEM_CATEGORIES } from '../types/trace.ts';

export const safeIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;

export const reportFormSchema = z.object({
  reportType: z.enum(['lost', 'found']),
  itemName: z
    .string()
    .trim()
    .min(2, 'Item name must be at least 2 characters.')
    .max(140, 'Item name must be 140 characters or fewer.'),
  category: z.enum(ITEM_CATEGORIES),
  description: z
    .string()
    .trim()
    .min(10, 'Please provide at least 10 characters describing the item.')
    .max(2000, 'Description must be 2000 characters or fewer.'),
  color: z
    .string()
    .trim()
    .min(1, 'Primary color is required.')
    .max(60, 'Color must be 60 characters or fewer.'),
  brand: z.string().trim().max(80, 'Brand must be 80 characters or fewer.').optional().default(''),
  city: z
    .string()
    .trim()
    .min(1, 'City is required.')
    .max(100, 'City must be 100 characters or fewer.'),
  approximateLocation: z
    .string()
    .trim()
    .min(2, 'Approximate location is required.')
    .max(200, 'Location must be 200 characters or fewer.'),
  eventTimestamp: z
    .string()
    .trim()
    .min(4, 'Date and approximate time are required.')
    .max(40, 'Timestamp must be 40 characters or fewer.'),
  distinctiveFeatures: z
    .string()
    .trim()
    .max(500, 'Distinctive features must be 500 characters or fewer.')
    .optional()
    .default(''),
  custodyStatus: z
    .string()
    .trim()
    .max(80, 'Custody status must be 80 characters or fewer.')
    .optional()
    .default(''),
  privateDetails: z
    .string()
    .trim()
    .max(1500, 'Private clues must be 1500 characters or fewer.')
    .optional()
    .default(''),
  serialOrMarkings: z
    .string()
    .trim()
    .max(300, 'Serial/markings must be 300 characters or fewer.')
    .optional()
    .default(''),
});

export type ReportFormInput = z.infer<typeof reportFormSchema>;

export const verificationFormSchema = z.object({
  evidenceSummary: z
    .string()
    .trim()
    .min(10, 'Provide at least 10 characters of ownership evidence.')
    .max(2000, 'Evidence summary must be 2000 characters or fewer.'),
  identifyingMarks: z
    .string()
    .trim()
    .max(1000, 'Identifying marks must be 1000 characters or fewer.')
    .optional()
    .default(''),
  purchaseOrContextProof: z
    .string()
    .trim()
    .max(1000, 'Context proof must be 1000 characters or fewer.')
    .optional()
    .default(''),
});

export type VerificationFormInput = z.infer<typeof verificationFormSchema>;

export const recoveryArrangementSchema = z.object({
  suggestedMeetingSpot: z
    .string()
    .trim()
    .min(3, 'Enter a public meeting location.')
    .max(300, 'Meeting spot must be 300 characters or fewer.'),
  proposedTimeWindow: z
    .string()
    .trim()
    .min(3, 'Enter a proposed daytime time window.')
    .max(120, 'Time window must be 120 characters or fewer.'),
});

export type RecoveryArrangementInput = z.infer<typeof recoveryArrangementSchema>;

export const uploadPayloadSchema = z.object({
  filename: z.string().min(1).max(160),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(16).max(6_000_000),
});
