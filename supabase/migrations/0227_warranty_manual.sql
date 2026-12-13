-- Warranty Manual: how-to guides for the warranty operations (submit a claim, correct a warranty start date, the scrap
-- list of warranty parts ...), written by the warranty officers. Each guide has a subject, a category, what is needed
-- before starting, numbered steps (each with its own photos / videos) and photos, videos or files for the whole guide.
-- Read and written by the server only (service role); who sees it is set on the Page access page (hidden until opened).
create table if not exists public.self_audit_manuals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'General',
  summary text,
  -- What to have ready: ["The claim number", "Photos of the part", ...]
  requirements jsonb not null default '[]'::jsonb,
  -- [{ "id", "title", "body", "media": [{ "path", "kind": "image" | "video" | "file", "name" }] }]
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

-- The photos, videos and files (private; shown through short-lived signed links). 50 MB a file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('warranty-manuals', 'warranty-manuals', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime', 'application/pdf',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.ms-excel', 'application/msword'])
on conflict (id) do nothing;
