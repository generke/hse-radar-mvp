-- Preserve the original snapshot in a private tenant-scoped bucket, never in public URLs.
alter table public.vision_events
  add column if not exists evidence_path text,
  add column if not exists notify boolean not null default true;

alter table public.vision_events drop constraint if exists vision_events_evidence_path_matches;
alter table public.vision_events add constraint vision_events_evidence_path_matches
  check(evidence_path is null or evidence_path = organization_id::text || '/' || id::text || '.jpg');

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('vision-event-evidence','vision-event-evidence',false,1048576,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=1048576,allowed_mime_types=array['image/jpeg'];

drop policy if exists "vision photo read" on storage.objects;
create policy "vision photo read" on storage.objects for select to authenticated using (
  bucket_id = 'vision-event-evidence' and case
    when name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
      and split_part(name,'/',1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.has_section_access(split_part(name,'/',1)::uuid,'vision')
    else false end
);

drop policy if exists "vision photo insert" on storage.objects;
create policy "vision photo insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'vision-event-evidence' and case
    when name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
      and split_part(name,'/',1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.can_manage_section(split_part(name,'/',1)::uuid,'vision')
    else false end
);

drop policy if exists "vision photo delete" on storage.objects;
create policy "vision photo delete" on storage.objects for delete to authenticated using (
  bucket_id = 'vision-event-evidence' and case
    when name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
      and split_part(name,'/',1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.can_manage_section(split_part(name,'/',1)::uuid,'vision')
    else false end
);

drop trigger if exists vision_events_telegram on public.vision_events;
create trigger vision_events_telegram after insert on public.vision_events
for each row when (new.notify) execute function public.vision_notify_event();
