-- CiteMind Supabase PostgreSQL Schema & Hybrid Search RPC
-- Run this in your Supabase SQL Editor (Free Tier)

create extension if not exists vector;

create table if not exists workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null, -- e.g., "Sem 1 - CSE - Sec A"
  join_code text unique not null,
  created_at timestamptz default now()
);

create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete cascade,
  sha256_hash text not null, -- Deduplication per workspace
  original_name text not null,
  clean_title text not null, -- AI-renamed: "Physics - Unit 3: Optics"
  subject text not null,
  unit text,
  page_count int default 1,
  ocr_low_confidence boolean default false,
  is_archived boolean default false,
  created_at timestamptz default now(),
  unique(workspace_id, sha256_hash)
);

create table if not exists chunks (
  id uuid primary key default gen_random_uuid(),
  file_id uuid references files(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete cascade,
  page_number int not null,
  content text not null,
  embedding vector(768),
  fts tsvector generated always as (to_tsvector('english', content)) stored
);

create table if not exists cached_summaries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete cascade,
  subject text not null,
  unit text not null,
  summary_md text not null,
  quiz_json jsonb,
  created_at timestamptz default now(),
  unique(workspace_id, subject, unit)
);

-- Indexes for fast vector + full-text retrieval
create index if not exists idx_files_workspace on files(workspace_id);
create index if not exists idx_chunks_workspace on chunks(workspace_id);
create index if not exists idx_chunks_file on chunks(file_id);
create index if not exists idx_chunks_fts on chunks using gin(fts);
create index if not exists idx_chunks_embedding on chunks using hnsw (embedding vector_cosine_ops);

-- Hybrid Search RPC: Combines pgvector cosine similarity + Postgres FTS via Reciprocal Rank Fusion (RRF)
create or replace function match_chunks_hybrid(
  p_workspace_id uuid,
  p_query_text text,
  p_query_embedding vector(768),
  p_subject text default null,
  p_match_count int default 8,
  p_rrf_k int default 60
)
returns table (
  chunk_id uuid,
  file_id uuid,
  clean_title text,
  original_name text,
  subject text,
  unit text,
  page_number int,
  content text,
  similarity float,
  fts_rank float,
  rrf_score float
)
language sql
stable
as $$
  with vector_matches as (
    select
      c.id,
      c.file_id,
      c.page_number,
      c.content,
      1 - (c.embedding <=> p_query_embedding) as similarity,
      row_number() over (order by c.embedding <=> p_query_embedding) as rank_ix
    from chunks c
    join files f on f.id = c.file_id
    where c.workspace_id = p_workspace_id
      and f.is_archived = false
      and (p_subject is null or p_subject = '' or lower(f.subject) = lower(p_subject))
      and c.embedding is not null
    order by c.embedding <=> p_query_embedding
    limit p_match_count * 3
  ),
  fts_matches as (
    select
      c.id,
      c.file_id,
      c.page_number,
      c.content,
      ts_rank_cd(c.fts, websearch_to_tsquery('english', p_query_text)) as fts_rank,
      row_number() over (order by ts_rank_cd(c.fts, websearch_to_tsquery('english', p_query_text)) desc) as rank_ix
    from chunks c
    join files f on f.id = c.file_id
    where c.workspace_id = p_workspace_id
      and f.is_archived = false
      and (p_subject is null or p_subject = '' or lower(f.subject) = lower(p_subject))
      and p_query_text <> ''
      and c.fts @@ websearch_to_tsquery('english', p_query_text)
    order by fts_rank desc
    limit p_match_count * 3
  ),
  combined as (
    select
      coalesce(v.id, k.id) as id,
      coalesce(v.file_id, k.file_id) as file_id,
      coalesce(v.page_number, k.page_number) as page_number,
      coalesce(v.content, k.content) as content,
      coalesce(v.similarity, 0.0)::float as similarity,
      coalesce(k.fts_rank, 0.0)::float as fts_rank,
      (
        coalesce(1.0 / (p_rrf_k + v.rank_ix), 0.0) +
        coalesce(1.0 / (p_rrf_k + k.rank_ix), 0.0)
      )::float as rrf_score
    from vector_matches v
    full outer join fts_matches k on v.id = k.id
  )
  select
    cb.id as chunk_id,
    cb.file_id,
    f.clean_title,
    f.original_name,
    f.subject,
    f.unit,
    cb.page_number,
    cb.content,
    cb.similarity,
    cb.fts_rank,
    cb.rrf_score
  from combined cb
  join files f on f.id = cb.file_id
  order by cb.rrf_score desc
  limit p_match_count;
$$;

-- Ensure Data API roles (anon, authenticated, service_role) have access even if
-- "Grant API access to new tables automatically" was disabled during project creation
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to anon, authenticated, service_role;
grant all privileges on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
