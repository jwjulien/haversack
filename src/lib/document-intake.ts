import {
  isPdfDocumentFile,
  parseExtractedDocument,
  type ExtractedDocumentPayload,
  type IntakeDocumentTypeHint,
} from '@/engine';
import { callGeminiProxy } from './pb-ai';
import { preparePhotoForUpload } from './pb-journal';

export const MAX_INTAKE_PDF_BYTES = 10 * 1024 * 1024; // 10 MB raw PDF limit for inline Gemini calls

/**
 * Computes a lowercase hex SHA-256 digest of a File using Web Crypto.
 */
export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(''));
}

export interface PreparedIntakeMedia {
  mimeType: string;
  base64: string;
  preparedFile: File;
  fileHash: string;
}

/**
 * Validates size, resizes large images, computes SHA-256 file_hash, and encodes
 * the file as base64 for Gemini `inlineData`.
 */
export async function prepareFileForIntake(file: File): Promise<PreparedIntakeMedia> {
  const isPdf = file.type === 'application/pdf' || isPdfDocumentFile(file.name);
  if (isPdf && file.size > MAX_INTAKE_PDF_BYTES) {
    throw new Error(
      `PDF is ${(file.size / (1024 * 1024)).toFixed(1)} MB; maximum size for AI intake is 10 MB.`,
    );
  }

  const fileHash = await computeFileSha256(file);
  const preparedFile = isPdf ? file : await preparePhotoForUpload(file, 2048);
  const mimeType = isPdf ? 'application/pdf' : preparedFile.type || 'image/jpeg';
  const base64 = arrayBufferToBase64(await preparedFile.arrayBuffer());

  return {
    mimeType,
    base64,
    preparedFile,
    fileHash,
  };
}

/**
 * OpenAPI 3.0 responseSchema for Gemini structured JSON output.
 */
const GEMINI_INTAKE_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['detected_type', 'confidence', 'document', 'lodgings', 'transits'],
  properties: {
    detected_type: {
      type: 'string',
      enum: ['lodging', 'flight', 'rental_car', 'transit', 'ticket', 'other'],
    },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
    },
    document: {
      type: 'object',
      required: ['title', 'category'],
      properties: {
        title: { type: 'string' },
        category: {
          type: 'string',
          enum: ['boarding_pass', 'lodging', 'transport', 'ticket', 'insurance', 'map', 'other'],
        },
        confirmation_code: { type: 'string', nullable: true },
        notes: { type: 'string', nullable: true },
      },
    },
    lodgings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'kind', 'check_in', 'check_out'],
        properties: {
          name: { type: 'string' },
          kind: {
            type: 'string',
            enum: ['hotel', 'campground', 'rental', 'resort', 'hostel', 'friends_family', 'other'],
          },
          check_in: { type: 'string' },
          check_out: { type: 'string' },
          check_in_time: { type: 'string', nullable: true },
          check_out_time: { type: 'string', nullable: true },
          address: { type: 'string', nullable: true },
          url: { type: 'string', nullable: true },
          confirmation_number: { type: 'string', nullable: true },
          estimated_cost: { type: 'number', nullable: true },
          currency: { type: 'string', nullable: true },
          notes: { type: 'string', nullable: true },
          location_hint: { type: 'string', nullable: true },
        },
      },
    },
    transits: {
      type: 'array',
      items: {
        type: 'object',
        required: ['mode', 'title'],
        properties: {
          mode: {
            type: 'string',
            enum: ['drive', 'flight', 'ferry', 'train', 'bus', 'rental_car', 'shuttle', 'parking', 'other'],
          },
          title: { type: 'string' },
          departure_date: { type: 'string', nullable: true },
          departure_time: { type: 'string', nullable: true },
          arrival_date: { type: 'string', nullable: true },
          arrival_time: { type: 'string', nullable: true },
          sort_order: { type: 'integer', nullable: true },
          origin_name: { type: 'string', nullable: true },
          destination_name: { type: 'string', nullable: true },
          carrier: { type: 'string', nullable: true },
          reference_number: { type: 'string', nullable: true },
          url: { type: 'string', nullable: true },
          estimated_cost: { type: 'number', nullable: true },
          currency: { type: 'string', nullable: true },
          notes: { type: 'string', nullable: true },
        },
      },
    },
  },
};

function buildIntakeSystemPrompt(hint: IntakeDocumentTypeHint): string {
  const hintLine =
    hint === 'auto'
      ? 'Automatically detect whether this document is a lodging confirmation, flight itinerary/boarding pass, rental car reservation, other transit, event ticket, or other document.'
      : `The user indicated this document is of type "${hint}". Prioritize extracting structured data matching that type.`;

  return [
    'You are a structured travel confirmation parser for the Haversack trip-planning app.',
    hintLine,
    'Extract ALL concrete lodging stays and transit legs present in the document into the JSON schema.',
    'STRICT RULES:',
    '1. Dates MUST be ISO YYYY-MM-DD. Times MUST be 24-hour local HH:MM (e.g. "15:00", "23:30"). Never invent times if the document does not state them (return null).',
    '2. MULTI-LEG FLIGHTS: Create one `transits` entry per flight segment in chronological order (`sort_order`: 0, 1, 2, ...). Format titles clearly like "Delta DL 5053 (MBS → DTW)". Use 3-letter IATA airport codes in `origin_name` and `destination_name` when present. Share the airline confirmation/PNR in `reference_number`. If the receipt shows one total price for the whole itinerary, put `estimated_cost` ONLY on the first leg (`sort_order: 0`) and set `estimated_cost: null` on all other legs (noting "Included in round-trip fare" in their notes).',
    '3. RENTAL CARS: Use `mode: "rental_car"`, `departure_date`/`departure_time` for pickup, `arrival_date`/`arrival_time` for drop-off, pickup/drop-off location in `origin_name`/`destination_name`, rental agency in `carrier`, and the rental agency confirmation number in `reference_number`. If booked via a third-party agency (e.g. Costco Travel, Expedia) with a second confirmation number, include that agency confirmation # in `notes`.',
    '4. LODGING: `estimated_cost` MUST be the TOTAL stay cost (not nightly rate). Include room/site type, check-in/office hours, after-hours lockbox/phone instructions, deposit paid vs. balance due, and cancellation deadline in `notes`. Ignore broken template placeholders (like `${{...}}`) and generic legal terms & conditions.',
    '5. PRIVACY / PII STRIPPING: NEVER copy personal home street addresses, credit/debit card digits, frequent-flyer/loyalty numbers, membership IDs, or personal email addresses into any output field or notes.',
    '6. Keep `notes` concise, bulleted Markdown with only practical trip-day details. Ignore multi-page legal Terms & Conditions boilerplate.',
  ].join('\n');
}

interface GeminiProxyResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: { message?: string };
}

export async function extractTravelDocumentWithAi(options: {
  media?: PreparedIntakeMedia | null;
  text?: string | null;
  documentTypeHint?: IntakeDocumentTypeHint;
  fallbackTitle?: string;
  model?: string;
}): Promise<ExtractedDocumentPayload> {
  const parts: Array<Record<string, unknown>> = [];
  if (options.media) {
    parts.push({
      inlineData: {
        mimeType: options.media.mimeType,
        data: options.media.base64,
      },
    });
  }
  const trimmedText = options.text?.trim() ?? '';
  if (trimmedText) {
    parts.push({ text: trimmedText });
  }
  if (parts.length === 0) {
    throw new Error('Provide a PDF, image, or pasted confirmation text to parse.');
  }
  parts.push({
    text: 'Extract all lodging stays, transit legs, and document metadata according to the JSON schema.',
  });

  const resp = (await callGeminiProxy({
    model: options.model,
    systemInstruction: {
      parts: [{ text: buildIntakeSystemPrompt(options.documentTypeHint ?? 'auto') }],
    },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: GEMINI_INTAKE_RESPONSE_SCHEMA,
    },
  })) as GeminiProxyResponse;

  if (resp.error) {
    throw new Error(resp.error.message || 'Gemini API returned an error while parsing document.');
  }

  const rawText = resp.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!rawText) {
    throw new Error('Gemini returned an empty response while parsing the document.');
  }

  let parsedJson: unknown;
  try {
    // Strip optional markdown code fences if a model ever wraps JSON
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    parsedJson = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse structured JSON from Gemini response.');
  }

  return parseExtractedDocument(parsedJson, options.fallbackTitle ?? 'Travel Confirmation');
}
