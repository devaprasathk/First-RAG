export interface Workspace {
  id: string;
  name: string;
  join_code: string;
  created_at: string;
}

export interface StudyFile {
  id: string;
  workspace_id: string;
  sha256_hash: string;
  original_name: string;
  clean_title: string;
  subject: string;
  unit: string | null;
  page_count: number;
  ocr_low_confidence: boolean;
  is_archived: boolean;
  created_at: string;
}

export interface ChunkMatch {
  chunk_id: string;
  file_id: string;
  clean_title: string;
  original_name: string;
  subject: string;
  unit: string | null;
  page_number: number;
  content: string;
  similarity: number;
  fts_rank: number;
  rrf_score: number;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  citation: string;
}

export interface CachedSummary {
  id?: string;
  workspace_id: string;
  subject: string;
  unit: string;
  summary_md: string;
  quiz_json: QuizQuestion[] | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Array<{
    cleanTitle: string;
    pageNumber: number;
  }>;
  createdAt: number;
}
