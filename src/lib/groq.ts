import Groq from "groq-sdk";
import type { ChunkMatch, QuizQuestion } from "./types";

const GROQ_MODEL = "llama-3.3-70b-versatile";

function getGroqClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GROQ_API_KEY environment variable.");
  }
  return new Groq({ apiKey });
}

function formatContextForPrompt(chunks: ChunkMatch[]): string {
  return chunks
    .map(
      (c, idx) =>
        `--- SOURCE ${idx + 1}: [${c.clean_title}, Page ${c.page_number}] (Subject: ${c.subject}${c.unit ? `, Unit: ${c.unit}` : ""}) ---\n${c.content}`
    )
    .join("\n\n");
}

/**
 * Fast streaming RAG Q&A via Groq Free Tier.
 * Strictly grounded: every answer must cite `[Filename, Page X]` or say "Not found in your class notes."
 */
export async function streamGroundedRagAnswer(params: {
  question: string;
  chunks: ChunkMatch[];
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}) {
  const groq = getGroqClient();
  const contextBlock = formatContextForPrompt(params.chunks);

  const systemPrompt = [
    "You are CiteMind, a strict syllabus-grounded college study assistant.",
    "RULES (NON-NEGOTIABLE):",
    "1. Answer ONLY using the retrieved class note excerpts provided below.",
    "2. Every factual statement or formula MUST include an inline citation in the exact format [Filename, Page X] matching the source header (for example: [Physics - Unit 3: Optics, Page 4]).",
    "3. If the answer is NOT present in the provided excerpts, respond with EXACTLY: Not found in your class notes.",
    "4. Keep responses concise, text-first, and easy to read on a mobile screen (bullet points, key formulas, under 400 words).",
    "",
    "RETRIEVED CLASS NOTES:",
    contextBlock || "(No matching notes retrieved.)",
  ].join("\n");

  const recentHistory = (params.history ?? []).slice(-4).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  return groq.chat.completions.create({
    model: GROQ_MODEL,
    stream: true,
    temperature: 0.1,
    max_tokens: 900,
    messages: [
      { role: "system", content: systemPrompt },
      ...recentHistory,
      { role: "user", content: params.question },
    ],
  });
}

/**
 * Generate a lightweight Markdown unit summary + 5-question exam quiz JSON
 * strictly grounded in the unit's retrieved chunks.
 */
export async function generateUnitSummaryAndQuiz(params: {
  subject: string;
  unit: string;
  chunks: ChunkMatch[];
}): Promise<{ summaryMd: string; quiz: QuizQuestion[] }> {
  const groq = getGroqClient();
  const contextBlock = formatContextForPrompt(params.chunks);

  const prompt = [
    `Create an exam-focused revision summary and a 5-question multiple-choice quiz for Subject: "${params.subject}", Unit: "${params.unit}".`,
    "RULES:",
    "1. Use ONLY facts from the provided class notes.",
    "2. Cite [Filename, Page X] in the summary bullet points and in every quiz explanation.",
    "3. Keep the summary concise (< 20 KB) with clear headings, key definitions, and formulas.",
    '4. Return ONLY valid JSON with keys: {"summaryMd": string, "quiz": [{"question": string, "options": [string, string, string, string], "correctIndex": number, "explanation": string, "citation": string}]}.',
    "",
    "CLASS NOTES:",
    contextBlock,
  ].join("\n\n");

  const completion = await groq.chat.completions.create({
    model: GROQ_MODEL,
    temperature: 0.2,
    max_tokens: 1800,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "You are an academic study guide generator. Output strictly valid JSON grounded in the provided notes.",
      },
      { role: "user", content: prompt },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(raw) as {
    summaryMd?: string;
    quiz?: QuizQuestion[];
  };

  return {
    summaryMd: parsed.summaryMd || "Not found in your class notes.",
    quiz: Array.isArray(parsed.quiz) ? parsed.quiz : [],
  };
}
