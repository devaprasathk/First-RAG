import { GoogleGenAI } from "@google/genai";
import { stripPersonalMetadata } from "./utils";

/**
 * Note on Gemini model selection:
 * Per current Gemini API guidelines, legacy `gemini-2.5-flash-lite` is replaced with `gemini-4-hydrogen`,
 * and `text-embedding-004` is replaced with `gemini-embedding-001` (outputDimensionality: 768).
 */
const VISION_TAG_MODEL = "gemini-4-hydrogen";
const EMBEDDING_MODEL = "gemini-embedding-001";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY environment variable.");
  }
  return new GoogleGenAI({ apiKey });
}

export interface DocumentTagResult {
  cleanTitle: string;
  subject: string;
  unit: string | null;
}

export interface HandwrittenOcrResult extends DocumentTagResult {
  ocrText: string;
  lowConfidence: boolean;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

/**
 * Vision OCR + auto-tagging for handwritten note photos using Gemini 4 Hydrogen.
 * Strips personal metadata from the extracted text before returning.
 */
export async function extractHandwrittenNoteAndTag(
  base64Data: string,
  mimeType: string,
  originalName: string
): Promise<HandwrittenOcrResult> {
  const ai = getGeminiClient();

  const prompt = [
    "You are an academic note transcription and classification assistant.",
    "1. Transcribe all handwritten or printed academic text, formulas, and diagram labels from this image accurately.",
    "2. Do NOT include any personal names, phone numbers, WhatsApp headers, or student IDs.",
    "3. Infer a clean academic title (e.g. 'Physics - Unit 3: Optics'), the subject (e.g. 'Physics'), and the unit/chapter if visible (e.g. 'Unit 3').",
    "4. Set lowConfidence to true if the handwriting is blurry, cut off, or hard to read.",
    `Original filename hint: ${originalName}`,
    'Return ONLY valid JSON with keys: {"ocrText": string, "cleanTitle": string, "subject": string, "unit": string | null, "lowConfidence": boolean}.',
  ].join("\n");

  const interaction = await ai.interactions.create({
    model: VISION_TAG_MODEL,
    input: [
      { type: "text", text: prompt },
      { type: "image", data: base64Data, mime_type: mimeType },
    ],
    store: false,
  });

  const text = interaction.output_text ?? "";
  const parsed = safeParseJson<HandwrittenOcrResult>(text, {
    ocrText: text,
    cleanTitle: originalName.replace(/\.[^.]+$/, ""),
    subject: "General",
    unit: null,
    lowConfidence: text.trim().length < 20,
  });

  return {
    ocrText: stripPersonalMetadata(parsed.ocrText || ""),
    cleanTitle: (parsed.cleanTitle || originalName).trim().slice(0, 140),
    subject: (parsed.subject || "General").trim().slice(0, 80),
    unit: parsed.unit ? parsed.unit.trim().slice(0, 80) : null,
    lowConfidence: Boolean(parsed.lowConfidence),
  };
}

/**
 * Auto-tag digital PDFs from a short sanitized text excerpt (zero full-file upload).
 */
export async function classifyDocumentMetadata(
  sampleText: string,
  originalName: string
): Promise<DocumentTagResult> {
  const ai = getGeminiClient();
  const sanitizedSample = stripPersonalMetadata(sampleText).slice(0, 2500);

  const prompt = [
    "Classify this college study document based on its filename and opening text excerpt.",
    `Original filename: ${originalName}`,
    `Excerpt:\n${sanitizedSample}`,
    'Return ONLY valid JSON with keys: {"cleanTitle": string, "subject": string, "unit": string | null}.',
    "Example cleanTitle: 'Data Structures - Unit 2: Trees and Graphs'.",
  ].join("\n\n");

  const interaction = await ai.interactions.create({
    model: VISION_TAG_MODEL,
    input: prompt,
    store: false,
  });

  const text = interaction.output_text ?? "";
  const parsed = safeParseJson<DocumentTagResult>(text, {
    cleanTitle: originalName.replace(/\.[^.]+$/, ""),
    subject: "General",
    unit: null,
  });

  return {
    cleanTitle: (parsed.cleanTitle || originalName).trim().slice(0, 140),
    subject: (parsed.subject || "General").trim().slice(0, 80),
    unit: parsed.unit ? parsed.unit.trim().slice(0, 80) : null,
  };
}

/**
 * Generate 768-dimensional embeddings using Gemini Embedding 001 (free tier).
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGeminiClient();

  const vectors: number[][] = [];
  // Process in small batches to stay well within free-tier rate/payload limits
  const batchSize = 20;
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: batch,
      config: {
        outputDimensionality: 768,
      },
    });

    const embeddings = response.embeddings ?? [];
    for (const item of embeddings) {
      if (!item.values) {
        throw new Error("Gemini embedContent returned empty embedding values.");
      }
      vectors.push(item.values);
    }
  }

  return vectors;
}
