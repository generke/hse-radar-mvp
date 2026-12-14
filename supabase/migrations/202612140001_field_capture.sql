-- New category keeps existing incident identifiers, status and closure rules.
alter table public.safety_incidents add column contractor text,
  drop constraint safety_incidents_category_check,
  add constraint safety_incidents_category_check check
    (category in ('incident','near_miss','injury','fire','hazard','violation'));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('task-evidence','task-evidence',false,10485760,array['image/jpeg','image/png','application/pdf']);

-- Keys: organization / task / uploader / generated filename.
create policy "upload task proof" on storage.objects for insert to authenticated
with check (
  bucket_id='task-evidence' and (storage.foldername(name))[3]=(select auth.uid())::text
  and exists (
    select 1 from public.tasks t
    where t.id::text=(storage.foldername(storage.objects.name))[2]
      and t.organization_id::text=(storage.foldername(storage.objects.name))[1]
      and t.archived_at is null and t.status <> 'verified'
      and (public.can_manage_section(t.organization_id,'tasks') or t.assignee_id=(select auth.uid()) or t.created_by=(select auth.uid()))
  )
);
create policy "read task proof" on storage.objects for select to authenticated
using (
  bucket_id='task-evidence' and exists (
    select 1 from public.tasks t
    where t.id::text=(storage.foldername(storage.objects.name))[2]
      and t.organization_id::text=(storage.foldername(storage.objects.name))[1]
      and (storage.objects.owner_id=(select auth.uid())::text or exists(
        select 1 from public.evidence e where e.task_id=t.id and e.organization_id=t.organization_id
          and e.storage_path=storage.objects.name
      ))
  )
);
create policy "remove unattached task proof" on storage.objects for delete to authenticated
using (
  bucket_id='task-evidence' and owner_id=(select auth.uid())::text
  and exists(select 1 from public.tasks t where t.id::text=(storage.foldername(storage.objects.name))[2]
    and t.organization_id::text=(storage.foldername(storage.objects.name))[1] and public.is_org_member(t.organization_id))
  and not exists(select 1 from public.evidence e where e.storage_path=storage.objects.name)
);