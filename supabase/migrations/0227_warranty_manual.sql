-- Warranty Manual: how-to guides for the warranty operations (submit a claim, correct a warranty start date, the scrap
-- list of warranty parts ...), written by the warranty officers. Each guide has a subject, a category, what is needed
-- before starting, numbered steps (each with its own photos / videos) and photos, videos or files for the whole guide.
-- Read and written by the server only (service role); who sees it is set on the Page access page (hidden until opened).
-- The photos, videos and files are kept in Google Drive (Warranty Documents / Warranty Manual), not in this database.
create table if not exists public.self_audit_manuals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'General',
  summary text,
  -- What to have ready: ["The claim number", "Photos of the part", ...]
  requirements jsonb not null default '[]'::jsonb,
  -- [{ "id", "title", "body", "media": [{ "id": <Google Drive file id>, "kind": "image" | "video" | "file", "name", "mime" }] }]
  steps jsonb not null default '[]'::jsonb,
  -- Photos, videos and files for the whole guide (same shape as a step's media).
  media jsonb not null default '[]'::jsonb,
  published boolean not null default false,
  created_by_name text,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists self_audit_manuals_category_idx on public.self_audit_manuals (category, title);
alter table public.self_audit_manuals enable row level security;
