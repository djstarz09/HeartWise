-- Run this entire script in Supabase Dashboard > SQL Editor.
create table if not exists public.uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  size bigint not null default 0,
  mime_type text,
  storage_path text not null unique,
  created_at timestamptz not null default now()
);
alter table public.uploads enable row level security;
create policy "Users can read own upload rows" on public.uploads for select using (auth.uid() = user_id);
create policy "Users can insert own upload rows" on public.uploads for insert with check (auth.uid() = user_id);
create policy "Users can delete own upload rows" on public.uploads for delete using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit)
values ('heartwise-uploads','heartwise-uploads',false,26214400)
on conflict (id) do nothing;

create policy "Users can read own files" on storage.objects for select
using (bucket_id = 'heartwise-uploads' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users can upload own files" on storage.objects for insert
with check (bucket_id = 'heartwise-uploads' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users can delete own files" on storage.objects for delete
using (bucket_id = 'heartwise-uploads' and (storage.foldername(name))[1] = auth.uid()::text);
