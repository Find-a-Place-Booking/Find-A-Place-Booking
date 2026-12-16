-- Additive migration. No existing booking, notification or property rows are modified.
begin;
create table public.host_onboarding_reminder_pauses (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 paused_at timestamptz not null default now(), paused_by uuid not null references public.profiles(id)
);
create table public.host_onboarding_reminder_deliveries (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 property_id uuid references public.properties(id), draft_id uuid references public.host_onboarding_drafts(id) on delete set null,
 recipient text not null, stage smallint not null check(stage between 1 and 4),
 status text not null default 'CLAIMED' check(status in ('CLAIMED','SENT','FAILED','UNKNOWN','SKIPPED')),
 created_at timestamptz not null default now(), sent_at timestamptz, provider_message_id text, last_error text,
 unique(organization_id,stage), unique(recipient,stage)
);
alter table public.host_onboarding_reminder_pauses enable row level security;
alter table public.host_onboarding_reminder_deliveries enable row level security;
revoke all on public.host_onboarding_reminder_pauses,public.host_onboarding_reminder_deliveries from public,anon,authenticated;
grant select,insert,delete on public.host_onboarding_reminder_pauses to service_role;
grant select,insert,update on public.host_onboarding_reminder_deliveries to service_role;
-- One candidate per organization. Real incomplete listings take precedence over old onboarding drafts.
create view public.host_onboarding_reminder_sources with (security_invoker=true) as
with candidates as (
 select p.organization_id,p.id property_id,null::uuid draft_id,p.name label,p.updated_at activity_at,
 array_remove(array[
 case when nullif(trim(p.description),'') is null then 'Property description' end,
 case when nullif(trim(p.street_address),'') is null or nullif(trim(p.city),'') is null or nullif(trim(p.postal_code),'') is null then 'Property address' end,
 case when u.id is null or not u.is_active then 'Rentable unit setup' end,
 case when coalesce(u.max_guests,0)<1 then 'Guest capacity' end,
 case when u.id is not null and not exists(select 1 from public.property_images i where i.unit_id=u.id) then 'Property photos' end,
 case when u.id is not null and not exists(select 1 from public.unit_rate_settings r where r.unit_id=u.id and r.weeknight_cents>0) then 'Nightly rates' end,
 case when p.calendar_preference::text='UNSET' then 'Calendar selection' end,
 case when p.calendar_preference::text in ('ICAL','PMS') and u.id is not null and not exists(select 1 from public.calendar_connections c where c.unit_id=u.id and c.is_active and c.sync_status='HEALTHY' and c.last_success_at is not null and ((p.calendar_preference::text='ICAL' and c.connection_kind='ICAL') or (p.calendar_preference::text='PMS' and c.connection_kind in ('PMS_API','BROWSER_WORKER')))) then 'Calendar connection / successful sync' end,
 case when not exists(select 1 from public.property_tax_profiles t where t.property_id=p.id and t.host_certified_at is not null and t.host_responsibility_ack is true) then 'Tax settings certification' end,
 case when not public.property_live_payment_route_ready(p.id) then 'Live Stripe payment setup' end
 ]::text[],null) blockers
 from public.properties p left join lateral(select x.* from public.property_units x where x.property_id=p.id and x.is_primary order by x.created_at limit 1) u on true
 where p.status in ('DRAFT','CHANGES_REQUESTED')
 union all
 select d.organization_id,null::uuid,d.id,'Your first listing',d.updated_at,array['Resume listing setup']::text[]
 from public.host_onboarding_drafts d where d.status in ('IN_PROGRESS','READY_FOR_PROPERTY') and d.created_property_id is null
 and not exists(select 1 from public.properties p where p.organization_id=d.organization_id or p.source_onboarding_draft_id=d.id)
), ranked as (
 select c.*,row_number() over(partition by c.organization_id order by c.activity_at desc,c.property_id nulls last,c.draft_id nulls last) rn from candidates c
)
select c.organization_id,c.property_id,c.draft_id,c.label,c.activity_at,c.blockers,o.name organization_name,
 owner.profile_id,lower(trim(owner.email)) recipient
from ranked c join public.organizations o on o.id=c.organization_id
join lateral(select m.profile_id,p.email from public.organization_members m join public.profiles p on p.id=m.profile_id
 where m.organization_id=o.id and m.role='OWNER' and m.status='ACTIVE' and p.email is not null and trim(p.email)<>''
 order by m.created_at,m.profile_id limit 1) owner on true
where c.rn=1 and o.status in ('ACTIVE','ONBOARDING');
revoke all on public.host_onboarding_reminder_sources from public,anon,authenticated;
grant select on public.host_onboarding_reminder_sources to service_role;
create view public.host_onboarding_reminder_queue with (security_invoker=true) as
select s.*,p.organization_id is not null as paused,
 coalesce(h.stage,0)+1 as next_stage,h.status as last_status,h.created_at as last_attempt_at,h.sent_at as last_sent_at,
 case when h.stage is null then s.activity_at+interval '1 day'
 when h.status='SENT' and h.stage<4 then greatest(s.activity_at+interval '1 day',h.sent_at+case h.stage when 1 then interval '2 days' when 2 then interval '4 days' else interval '7 days' end)
 else null end as next_due_at
from public.host_onboarding_reminder_sources s
left join public.host_onboarding_reminder_pauses p on p.organization_id=s.organization_id
left join lateral(select d.stage,d.status,d.created_at,d.sent_at from public.host_onboarding_reminder_deliveries d where d.organization_id=s.organization_id or d.recipient=s.recipient order by d.stage desc,d.created_at desc limit 1) h on true;
revoke all on public.host_onboarding_reminder_queue from public,anon,authenticated;
grant select on public.host_onboarding_reminder_queue to service_role;
-- Atomic reservation of a send slot; concurrent cron/manual calls cannot claim the same stage.
create function public.claim_host_onboarding_reminder(target_organization uuid,manual_send boolean default false)
returns setof public.host_onboarding_reminder_deliveries language sql security invoker set search_path='' as $$
 insert into public.host_onboarding_reminder_deliveries(organization_id,property_id,draft_id,recipient,stage)
 select q.organization_id,q.property_id,q.draft_id,q.recipient,q.next_stage::smallint from public.host_onboarding_reminder_queue q
 where q.organization_id=target_organization and not q.paused and q.next_stage between 1 and 4 and q.next_due_at is not null
 and (q.next_due_at<=now() or (manual_send and q.next_stage=1))
 on conflict do nothing returning *;
$$;
revoke all on function public.claim_host_onboarding_reminder(uuid,boolean) from public,anon,authenticated;
grant execute on function public.claim_host_onboarding_reminder(uuid,boolean) to service_role;
notify pgrst,'reload schema';
commit;
