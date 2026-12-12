-- Shared rental configurations v2: staging candidate. No production activation without QA.
-- Verified against production function hashes recorded 2026-12-11.
-- Linking remains disabled until the separate activation script runs.
BEGIN;
set local lock_timeout = '5s';
set local statement_timeout = '120s';
create schema if not exists fap_inventory_private;
revoke all on schema fap_inventory_private from public, anon, authenticated;
create table public.rental_configuration_members (
  unit_id uuid primary key references public.property_units(id) on delete restrict,
  inventory_id uuid not null,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index rental_configuration_members_inventory_idx on public.rental_configuration_members(organization_id,inventory_id);
alter table public.rental_configuration_members enable row level security;
revoke all on public.rental_configuration_members from public,anon,authenticated;
grant select on public.rental_configuration_members to authenticated,service_role;
create policy rental_configuration_member_read on public.rental_configuration_members for select to authenticated using (public.can_access_unit(unit_id));

create function fap_inventory_private.unit_ids(target uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce((select array_agg(peer.unit_id order by peer.unit_id)
     from public.rental_configuration_members m
     join public.rental_configuration_members peer on peer.inventory_id=m.inventory_id and peer.organization_id=m.organization_id
     join public.property_units u on u.id=peer.unit_id
     join public.properties p on p.id=u.property_id and p.organization_id=peer.organization_id
     where m.unit_id=target),array[target]::uuid[]);
$$;
-- Keep the original per-unit transaction lock for every unit. A linked group
-- additionally uses a non-waiting transaction lock. This avoids creating a new
-- blocking cycle between sibling unit locks, reservation rows and sync jobs.
create function fap_inventory_private.lock_unit(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare group_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text,0));
  select m.inventory_id into group_id from public.rental_configuration_members m where m.unit_id=target;
  if group_id is null then return; end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Linked inventory requires a read committed transaction' using errcode='40001';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('fap-inventory-group:'||group_id::text,0)) then
    raise exception 'A linked calendar is being updated. Please try again.' using errcode='55P03';
  end if;
end;
$$;

-- Membership changes take every existing unit lock without waiting. Never
-- wait for a unit while holding a sibling group lock. Stable membership is
-- protected from concurrent checkout, sync and transfer operations.
create function fap_inventory_private.try_lock_members(ids uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare member_id uuid;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Linked inventory requires a read committed transaction' using errcode='40001';
  end if;
  for member_id in select distinct x from unnest(ids) as t(x) order by x loop
    if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(member_id::text,0)) then
      raise exception 'A listing calendar is being updated. Please try again.' using errcode='55P03';
    end if;
  end loop;
  for member_id in select distinct x from unnest(ids) as t(x) order by x loop
    perform fap_inventory_private.lock_unit(member_id);
  end loop;
end;
$$;
revoke all on all functions in schema fap_inventory_private from public,anon,authenticated;

create view public.rental_configuration_availability with (security_invoker=true) as
select b.id,coalesce(peer.unit_id,b.unit_id) as unit_id,b.unit_id as source_unit_id,
       b.connection_id,b.block_type,b.state,b.start_date,b.end_date,b.label,
       b.expires_at,b.created_at,b.updated_at,b.reservation_id
from public.availability_blocks b
left join public.rental_configuration_members m on m.unit_id=b.unit_id
left join public.rental_configuration_members peer on peer.inventory_id=m.inventory_id and peer.organization_id=m.organization_id;
revoke all on public.rental_configuration_availability from public,anon,authenticated;
grant select on public.rental_configuration_availability to authenticated,service_role;

-- A conservative unlink: all configurations must be hidden, with no future
-- active blocks or active reservations. No booking, mapping or block is deleted.
create function fap_inventory_private.can_unlink(target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select cardinality(fap_inventory_private.unit_ids(target))>1
    and not exists(select 1 from public.property_units u join public.properties p on p.id=u.property_id
      where u.id=any(fap_inventory_private.unit_ids(target)) and p.status='PUBLISHED')
    and not exists(select 1 from public.availability_blocks b where b.unit_id=any(fap_inventory_private.unit_ids(target))
      and b.state='ACTIVE' and b.end_date>current_date
      and (b.expires_at is null or b.expires_at>now()-interval '5 minutes'))
    and not exists(select 1 from public.reservations r where r.unit_id=any(fap_inventory_private.unit_ids(target))
      and r.check_out>current_date and r.status::text in ('HOLD','PAYMENT_PENDING','CONFIRMED'));
$$;
revoke all on function fap_inventory_private.can_unlink(uuid) from public,anon,authenticated;

create function public.get_rental_configuration_options(target_unit_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare org uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select p.organization_id into org from public.property_units u join public.properties p on p.id=u.property_id where u.id=target_unit_id and public.can_manage_property(p.id);
  if org is null then raise exception 'Property manager access required'; end if;
  return jsonb_build_object('enabled',has_function_privilege('authenticated','public.link_rental_configurations(uuid,uuid)','EXECUTE'),'canUnlink',fap_inventory_private.can_unlink(target_unit_id),'members',coalesce((
    select jsonb_agg(jsonb_build_object('unitId',u.id,'name',p.name,'slug',u.slug,'status',p.status) order by p.name)
    from public.property_units u join public.properties p on p.id=u.property_id
    where u.id<>target_unit_id and p.organization_id=org and u.id=any(fap_inventory_private.unit_ids(target_unit_id))
  ),'[]'::jsonb),'options',coalesce((
    select jsonb_agg(jsonb_build_object('unitId',u.id,'name',p.name,'slug',u.slug,'status',p.status) order by p.name)
    from public.property_units u join public.properties p on p.id=u.property_id
    where p.organization_id=org and public.can_manage_property(p.id) and u.id<>target_unit_id and u.is_primary and u.is_active
      and p.status in ('DRAFT','PAUSED','APPROVED','CHANGES_REQUESTED','PUBLISHED')
      and not exists(select 1 from public.rental_configuration_members m where m.unit_id=u.id)
  ),'[]'::jsonb));
end; $$;
revoke all on function public.get_rental_configuration_options(uuid) from public,anon;
grant execute on function public.get_rental_configuration_options(uuid) to authenticated;

-- Initial release is limited to manual inventory and the existing ResNexus
-- browser worker. Other PMS and iCal import flows require sibling live-refresh
-- integration before linked inventory can be supported safely.
create function fap_inventory_private.supported_group(ids uuid[])
returns boolean language sql stable security definer set search_path='' as $$
  select not exists(select 1 from public.property_units u join public.properties p on p.id=u.property_id
      where u.id=any(ids) and p.calendar_preference::text='ICAL')
    and not exists(select 1 from public.calendar_connections c where c.unit_id=any(ids) and c.is_active
      and (c.provider::text<>'RESNEXUS' or c.connection_kind<>'BROWSER_WORKER'));
$$;
revoke all on function fap_inventory_private.supported_group(uuid[]) from public,anon,authenticated;

create function public.link_rental_configurations(target_unit_id uuid, other_unit_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a record; b record; ga uuid; gb uuid; chosen uuid; ids uuid[]; locked_ids uuid[];
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if target_unit_id is null or other_unit_id is null or target_unit_id=other_unit_id then raise exception 'Choose a different listing'; end if;
  select u.id,u.is_primary,u.is_active,p.id as property_id,p.organization_id,p.status into a from public.property_units u join public.properties p on p.id=u.property_id where u.id=target_unit_id;
  select u.id,u.is_primary,u.is_active,p.id as property_id,p.organization_id,p.status into b from public.property_units u join public.properties p on p.id=u.property_id where u.id=other_unit_id;
  if a.id is null or b.id is null or a.organization_id<>b.organization_id or not coalesce(public.can_manage_property(a.property_id),false) or not coalesce(public.can_manage_property(b.property_id),false) then raise exception 'Both listings must belong to your managed host account'; end if;
  if not a.is_primary or not b.is_primary or not a.is_active or not b.is_active or a.status not in ('DRAFT','PAUSED','APPROVED','CHANGES_REQUESTED','PUBLISHED') or b.status not in ('DRAFT','PAUSED','APPROVED','CHANGES_REQUESTED','PUBLISHED') or a.property_id=b.property_id then raise exception 'Choose two active primary listings'; end if;
  select array_agg(distinct x order by x) into locked_ids from unnest(fap_inventory_private.unit_ids(target_unit_id)||fap_inventory_private.unit_ids(other_unit_id)) as t(x);
  perform fap_inventory_private.try_lock_members(locked_ids);
  -- NOWAIT avoids a property row / calendar lock cycle with a simultaneous edit.
  perform p.id from public.properties p join public.property_units u on u.property_id=p.id
    where u.id=any(locked_ids) order by p.id for update of p nowait;
  perform u.id from public.property_units u where u.id=any(locked_ids) order by u.id for update of u nowait;
  if not (locked_ids @> (fap_inventory_private.unit_ids(target_unit_id)||fap_inventory_private.unit_ids(other_unit_id))) then
    raise exception 'Rental configuration changed; refresh and retry' using errcode='40001';
  end if;
  -- Re-read after locking so simultaneous link/publish cannot use stale status.
  select u.id,u.is_primary,u.is_active,p.id as property_id,p.organization_id,p.status into a from public.property_units u join public.properties p on p.id=u.property_id where u.id=target_unit_id;
  select u.id,u.is_primary,u.is_active,p.id as property_id,p.organization_id,p.status into b from public.property_units u join public.properties p on p.id=u.property_id where u.id=other_unit_id;
  if a.id is null or b.id is null or a.property_id=b.property_id or a.organization_id<>b.organization_id or not coalesce(public.can_manage_property(a.property_id),false) or not coalesce(public.can_manage_property(b.property_id),false) or not a.is_active or not b.is_active or not a.is_primary or not b.is_primary or a.status not in ('DRAFT','PAUSED','APPROVED','CHANGES_REQUESTED','PUBLISHED') or b.status not in ('DRAFT','PAUSED','APPROVED','CHANGES_REQUESTED','PUBLISHED') then raise exception 'Listing setup changed; refresh and try again'; end if;
  select inventory_id into ga from public.rental_configuration_members where unit_id=target_unit_id;
  select inventory_id into gb from public.rental_configuration_members where unit_id=other_unit_id;
  if ga is not null and ga=gb then return ga; end if;
  if ga is not null and gb is not null then raise exception 'Contact support to merge two existing configuration groups'; end if;
  if exists(select 1 from public.property_units u join public.properties p on p.id=u.property_id where u.id=any(fap_inventory_private.unit_ids(target_unit_id)) and p.status='PUBLISHED') and exists(select 1 from public.property_units u join public.properties p on p.id=u.property_id where u.id=any(fap_inventory_private.unit_ids(other_unit_id)) and p.status='PUBLISHED') then raise exception 'Pause the additional listing before linking. Existing bookings are preserved.'; end if;
  ids:=fap_inventory_private.unit_ids(target_unit_id)||fap_inventory_private.unit_ids(other_unit_id);
  if not fap_inventory_private.supported_group(ids) then raise exception 'Linked configurations currently support manual calendars and ResNexus only. Other calendar integrations are unchanged.'; end if;
  if cardinality(ids)>8 then raise exception 'A configuration group supports up to eight listings'; end if;
  if exists (select 1 from public.availability_blocks x join public.availability_blocks y
      on x.unit_id=any(fap_inventory_private.unit_ids(target_unit_id)) and y.unit_id=any(fap_inventory_private.unit_ids(other_unit_id))
      and x.start_date<y.end_date and y.start_date<x.end_date
    where x.state='ACTIVE' and y.state='ACTIVE' and x.end_date>current_date and y.end_date>current_date
      and (x.expires_at is null or x.expires_at>now()-interval '5 minutes') and (y.expires_at is null or y.expires_at>now()-interval '5 minutes')
      and (x.block_type in ('INTERNAL_HOLD','INTERNAL_RESERVATION','OWNER_BLOCK') or y.block_type in ('INTERNAL_HOLD','INTERNAL_RESERVATION','OWNER_BLOCK')))
  then raise exception 'Existing calendar blocks overlap. Contact support to reconcile them before linking.'; end if;
  chosen:=coalesce(ga,gb,gen_random_uuid());
  insert into public.rental_configuration_members(unit_id,inventory_id,organization_id) select x,chosen,a.organization_id from unnest(ids) as members(x) on conflict(unit_id) do nothing;
  insert into public.audit_logs(actor_profile_id,action,entity_type,entity_id,reason,metadata) values(auth.uid(),'property.rental_configurations.linked','property',a.property_id,'Host confirmed mutually exclusive rental configurations.',jsonb_build_object('inventory_id',chosen,'unit_ids',ids));
  return chosen;
end; $$;
revoke all on function public.link_rental_configurations(uuid,uuid) from public,anon;
revoke all on function public.link_rental_configurations(uuid,uuid) from authenticated,service_role;


create function public.unlink_rental_configuration(target_unit_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare ids uuid[]; group_id uuid; property_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select u.property_id into property_id from public.property_units u where u.id=target_unit_id;
  if property_id is null or not coalesce(public.can_manage_property(property_id),false) then raise exception 'Property manager access required'; end if;
  ids:=fap_inventory_private.unit_ids(target_unit_id);
  if cardinality(ids)<2 then return; end if;
  perform fap_inventory_private.try_lock_members(ids);
  perform p.id from public.properties p join public.property_units u on u.property_id=p.id where u.id=any(ids) order by p.id for update of p nowait;
  perform u.id from public.property_units u where u.id=any(ids) order by u.id for update of u nowait;
  if ids is distinct from fap_inventory_private.unit_ids(target_unit_id) then raise exception 'Configuration changed; refresh and retry' using errcode='40001'; end if;
  if exists(select 1 from public.property_units u where u.id=any(ids) and not coalesce(public.can_manage_property(u.property_id),false)) then raise exception 'Property manager access required for all configurations'; end if;
  if not fap_inventory_private.can_unlink(target_unit_id) then raise exception 'Pause all configurations and resolve every future reservation or calendar block before unlinking. Contact support if needed.'; end if;
  select m.inventory_id into group_id from public.rental_configuration_members m where m.unit_id=target_unit_id;
  delete from public.rental_configuration_members where unit_id=target_unit_id;
  if cardinality(ids)=2 then delete from public.rental_configuration_members m where m.inventory_id=group_id and m.unit_id=any(ids); end if;
  insert into public.audit_logs(actor_profile_id,action,entity_type,entity_id,reason,metadata)
    values(auth.uid(),'property.rental_configurations.unlinked','property',property_id,'Host separated paused rental inventory with no future active bookings or blocks.',jsonb_build_object('inventory_id',group_id,'unit_id',target_unit_id));
end;
$$;
revoke all on function public.unlink_rental_configuration(uuid) from public,anon,authenticated,service_role;

-- Only previously/live published members must have an independently healthy
-- external source. A new unmapped draft cannot take an existing live cabin down.
-- Mixed external/manual-only published groups are not supported in v2.
create function fap_inventory_private.group_calendar_ready(target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  with peers as (
    select u.id,p.calendar_preference::text as choice
    from public.property_units u join public.properties p on p.id=u.property_id
    where u.id=any(fap_inventory_private.unit_ids(target))
      and (p.status='PUBLISHED' or p.published_at is not null)
  )
  select case when cardinality(fap_inventory_private.unit_ids(target))<=1 then true
    else fap_inventory_private.supported_group(fap_inventory_private.unit_ids(target)) and not exists (
      select 1 from peers p where p.choice='UNSET'
        or (p.choice='NONE' and exists(select 1 from peers q where q.choice in ('PMS','ICAL')))
        or (p.choice in ('PMS','ICAL') and not exists (
          select 1 from public.calendar_connections c where c.unit_id=p.id and c.is_active
            and c.last_success_at is not null and c.sync_status='HEALTHY'
            and ((p.choice='PMS' and c.connection_kind='BROWSER_WORKER' and c.provider::text='RESNEXUS')
              or (p.choice='ICAL' and c.connection_kind='ICAL'))
        ))
    ) end;
$$;
revoke all on function fap_inventory_private.group_calendar_ready(uuid) from public,anon,authenticated;

-- Hash-pinned function updates. Every original definition must match before
-- any replacement. This avoids overwriting newer booking or payment fixes.
create temporary table fap_inventory_expected (name text, hash text primary key, lock_count integer) on commit drop;
insert into pg_temp.fap_inventory_expected values
('apply_host_reservation_change','cd5928010d95f8b9434de4910a1c172b',1),
('calendar_export_payload','8702089151bade8090c020a68c18fa72',0),
('check_unit_availability','6194556beaa1d344d020e0ab42c153a0',0),
('confirm_reservation_payment','0896b76482e5c68b37eb3049ab00db28',1),
('create_guest_reservation_hold','3d562bf7be9c4835c9ae7e10aca61377',1),
('create_guest_reservation_hold','b30c25d3de0d7ad2561ab2459a21f9a2',1),
('create_guest_reservation_hold','844b2cfe3f358c0ef03b70b47f3daa95',1),
('create_owner_availability_block','ff90b83af3a018491741cd81ed7d82d8',1),
('create_test_reservation_hold_unchecked','0608c36567e39d0b9a4ba5de2464006f',1),
('disable_resnexus_browser_connection','6e8238ab6d5047ecab57b23154b0d6dd',1),
('disconnect_resnexus_browser_account','a561efc8e3df5fc47684a432a7d6bf2e',1),
('lock_availability_unit_mutation','f23dce797e780aa214827707ee585d19',2),
('replace_resnexus_resource_mappings','0b54e5c361b9735197e70349464ae6f7',2),
('resnexus_unit_calendar_state','3cf9c19a27d828f22cec8a8a99749ff9',0),
('save_resnexus_browser_connection','371ae560ae0b4c9c52e0d614a38b791a',1),
('service_apply_ical_sync','fbbd577ddc193c5262277e3288467c76',1),
('service_apply_pms_sync','a374114cd24661a15c42b6672eafb581',1),
('service_apply_resnexus_browser_account_sync','09ebb7d102d93893025f219066c0b261',1),
('service_apply_resnexus_browser_sync','9666284c91348a35df84def209adbb37',1),
('service_restore_guest_reservation_hold','e958604253179b1751cd13f5d9393fae',1);

do $migration$
declare r record; definition text; changed text; matched int; pattern text := $regex$perform\s+pg_advisory_xact_lock\(\s*hashtextextended\(([\w.]+)::text,\s*0\)\s*\);$regex$;
begin
  if current_user <> 'postgres' then raise exception 'Apply as database owner postgres'; end if;
  select count(*) into matched from pg_temp.fap_inventory_expected e join pg_proc p on p.proname=e.name and (case when p.prokind='f' then md5(pg_get_functiondef(p.oid)) end)=e.hash join pg_namespace n on n.oid=p.pronamespace and n.nspname='public';
  if matched<>(select count(*) from pg_temp.fap_inventory_expected) then raise exception 'Shared inventory migration stopped: production function versions changed. Rebase migration before applying.'; end if;
  for r in select e.*,p.oid from pg_temp.fap_inventory_expected e join pg_proc p on p.proname=e.name and (case when p.prokind='f' then md5(pg_get_functiondef(p.oid)) end)=e.hash join pg_namespace n on n.oid=p.pronamespace and n.nspname='public' order by e.name,e.hash loop
    definition:=pg_get_functiondef(r.oid);
    if regexp_count(definition,pattern,1,'i')<>r.lock_count then raise exception 'Lock pattern changed: %',r.name; end if;
    changed:=regexp_replace(definition,pattern,$replacement$perform fap_inventory_private.lock_unit(\1);$replacement$,'gi');
    if r.name in ('check_unit_availability','create_owner_availability_block') then
      if regexp_count(changed,'blocks\.unit_id\s*=\s*target_unit_id',1,'i')<>1 then raise exception 'Unit predicate changed: %',r.name; end if;
      changed:=regexp_replace(changed,'blocks\.unit_id\s*=\s*target_unit_id','blocks.unit_id = any(fap_inventory_private.unit_ids(target_unit_id))','gi');
    elsif r.name='apply_host_reservation_change' then
      if regexp_count(changed,'blocks\.unit_id\s*=\s*reservation_row\.unit_id',1,'i')<>1 then raise exception 'Change conflict predicate changed'; end if;
      changed:=regexp_replace(changed,'blocks\.unit_id\s*=\s*reservation_row\.unit_id','blocks.unit_id = any(fap_inventory_private.unit_ids(reservation_row.unit_id))','gi');
    elsif r.name='confirm_reservation_payment' then
      -- Do NOT broaden the own-hold validation. Only the conflict scan changes.
      if regexp_count(changed,'where blocks\.unit_id = reservation_row\.unit_id',1,'i')<>1 then raise exception 'Payment conflict predicate changed'; end if;
      changed:=replace(changed,'where blocks.unit_id = reservation_row.unit_id','where blocks.unit_id = any(fap_inventory_private.unit_ids(reservation_row.unit_id))');
    elsif r.name='calendar_export_payload' then
      changed:=replace(changed,'blocks.unit_id = token_row.unit_id','blocks.unit_id = any(fap_inventory_private.unit_ids(token_row.unit_id))');
      -- In provider-specific feeds, omit sibling external imports (source identity
      -- across aliases is not proven). Keep all sibling FAP and owner blocks.
      changed:=replace(changed,'or blocks.connection_id is distinct from token_row.exclude_connection_id',
        $export$or (blocks.connection_id is distinct from token_row.exclude_connection_id and not (blocks.unit_id<>token_row.unit_id and blocks.block_type='EXTERNAL_BLOCK'))$export$);
    elsif r.name='resnexus_unit_calendar_state' then
      changed:=regexp_replace(changed,'(connections|mappings)\.unit_id\s*=\s*target_unit_id',$replacement$\1.unit_id = any(fap_inventory_private.unit_ids(target_unit_id))$replacement$,'gi');
      changed:=regexp_replace(changed,'has_resnexus := true;\s+select exists \(','has_resnexus := true; select (cardinality(fap_inventory_private.unit_ids(target_unit_id))>1 and stale_found) or exists (','i');
      changed:=replace(changed, $old$'has_resnexus', has_resnexus,$old$, $new$'configuration_schema', 2, 'has_resnexus', has_resnexus or not fap_inventory_private.group_calendar_ready(target_unit_id),$new$);
      changed:=replace(changed, $old$'ready', not stale_found,$old$, $new$'ready', not stale_found and fap_inventory_private.group_calendar_ready(target_unit_id),$new$);
      changed:=replace(changed, $old$when stale_found then$old$, $new$when not fap_inventory_private.group_calendar_ready(target_unit_id) then 'A linked listing needs its external calendar reconnected or synced.' when stale_found then$new$);
    end if;
    if r.name='lock_availability_unit_mutation' then
      -- Releasing an occupied range cannot create a conflicting booking. Keep
      -- the original lock for DELETE and cancellation, particularly the global
      -- expired-hold cleanup job. Only active writes need the additional group lock.
      changed:=regexp_replace(definition,$regex$perform\s+pg_advisory_xact_lock\(\s*hashtextextended\(new\.unit_id::text,\s*0\)\s*\);$regex$,$replacement$
      if new.state <> 'ACTIVE' then
        perform pg_advisory_xact_lock(hashtextextended(new.unit_id::text, 0));
      else
        perform fap_inventory_private.lock_unit(new.unit_id);
      end if;$replacement$,'i');
      changed:=replace(changed,'LANGUAGE plpgsql','LANGUAGE plpgsql SECURITY DEFINER');
    end if;
    if changed=definition then raise exception 'No rewrite applied: %',r.name; end if;
    execute changed;
  end loop;
  -- Trigger functions are not RPCs. Preserve service/admin trigger execution,
  -- but do not expose a newly SECURITY DEFINER trigger through the Data API.
  revoke execute on function public.lock_availability_unit_mutation() from public,anon,authenticated;
end; $migration$;

-- Defense in depth: even a future direct block insertion must not allow an
-- overlapping internal booking across linked units. External blocks are
-- imported even when they reveal a conflict; never discard actual PMS data.
create function fap_inventory_private.guard_peer_block() returns trigger
language plpgsql security definer set search_path='' as $$
declare peers uuid[];
begin
  if tg_op='UPDATE' and new.unit_id is distinct from old.unit_id and (cardinality(fap_inventory_private.unit_ids(old.unit_id))>1 or cardinality(fap_inventory_private.unit_ids(new.unit_id))>1) then raise exception 'A shared inventory block cannot be moved to another unit'; end if;
  if new.state<>'ACTIVE' or new.block_type not in ('INTERNAL_HOLD','INTERNAL_RESERVATION','OWNER_BLOCK') then return new; end if;
  peers:=fap_inventory_private.unit_ids(new.unit_id);
  if cardinality(peers)<=1 then return new; end if;
  if tg_op='UPDATE' and new.unit_id=old.unit_id and new.start_date=old.start_date and new.end_date=old.end_date and new.block_type=old.block_type and new.state=old.state and new.expires_at is not distinct from old.expires_at then return new; end if;
  if exists(select 1 from public.availability_blocks b where b.unit_id=any(peers) and b.unit_id<>new.unit_id
       and b.state='ACTIVE' and b.start_date<new.end_date and b.end_date>new.start_date
       and (b.block_type<>'INTERNAL_HOLD' or b.expires_at is null or b.expires_at>now()
          or (b.expires_at>now()-interval '5 minutes' and exists(select 1 from public.reservations r where r.id=b.reservation_id and r.status='PAYMENT_PENDING' and r.payment_status::text='REQUIRES_ACTION')))) then
    raise exception 'These dates are unavailable on a linked rental configuration';
  end if;
  return new;
end; $$;
revoke all on function fap_inventory_private.guard_peer_block() from public,anon,authenticated;
create trigger rental_configuration_guard_peer_block before insert or update on public.availability_blocks for each row execute function fap_inventory_private.guard_peer_block();

-- Property edits and publication of unlinked listings keep the original mechanics.
-- Membership edits lock property/unit rows NOWAIT. Transfers and primary unit
-- changes must not invalidate a linked group.
create function fap_inventory_private.guard_property_group() returns trigger
language plpgsql security definer set search_path='' as $$
declare target uuid; peers uuid[]; choice text;
begin
  select m.unit_id into target from public.rental_configuration_members m join public.property_units u on u.id=m.unit_id where u.property_id=old.id limit 1;
  if target is null then return new; end if;
  if new.organization_id is distinct from old.organization_id then raise exception 'Unlink rental configurations before transferring the property'; end if;
  if new.status='PUBLISHED' and old.status is distinct from new.status then
    perform fap_inventory_private.try_lock_members(array[target]);
    peers:=fap_inventory_private.unit_ids(target);
    choice:=new.calendar_preference::text;
    if choice in ('UNSET','ICAL') or not fap_inventory_private.supported_group(peers) or (choice='NONE' and exists(select 1 from public.property_units u join public.properties p on p.id=u.property_id where u.id=any(peers) and u.id<>target and p.calendar_preference::text in ('PMS','ICAL') and (p.status='PUBLISHED' or p.published_at is not null)))
      or (choice in ('PMS','ICAL') and not exists(select 1 from public.calendar_connections c where c.unit_id=target and c.is_active and c.last_success_at is not null and c.sync_status='HEALTHY' and ((choice='PMS' and c.connection_kind='BROWSER_WORKER' and c.provider::text='RESNEXUS') or (choice='ICAL' and c.connection_kind='ICAL'))))
      or not fap_inventory_private.group_calendar_ready(target)
    then raise exception 'Finish and verify all linked external calendars before publishing'; end if;
    if choice in ('PMS','ICAL') and exists(select 1 from public.property_units u join public.properties p on p.id=u.property_id where u.id=any(peers) and u.id<>target and p.calendar_preference::text='NONE' and (p.status='PUBLISHED' or p.published_at is not null)) then raise exception 'A linked published configuration is missing its external calendar'; end if;
  end if;
  return new;
end; $$;
revoke all on function fap_inventory_private.guard_property_group() from public,anon,authenticated;
create trigger rental_configuration_guard_property before update of status,organization_id on public.properties for each row execute function fap_inventory_private.guard_property_group();
create function fap_inventory_private.guard_unit_group() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if (new.property_id is distinct from old.property_id or new.is_primary is distinct from old.is_primary) and exists(select 1 from public.rental_configuration_members m where m.unit_id=old.id) then
    raise exception 'Unlink rental configurations before moving the rentable unit';
  end if;
  return new;
end; $$;
revoke all on function fap_inventory_private.guard_unit_group() from public,anon,authenticated;
create trigger rental_configuration_guard_unit before update of property_id,is_primary on public.property_units for each row execute function fap_inventory_private.guard_unit_group();

-- Unpaginated, bounded-input read paths for the guest calendar/search. These
-- return only dates and IDs, never guest/contact details or provider secrets.
create function public.service_rental_configuration_ranges(target_unit_id uuid, date_from date, date_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if date_from is null or date_to is null or date_to<=date_from or date_to>date_from+731 then raise exception 'Invalid availability range'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('start_date',b.start_date,'end_date',b.end_date,'block_type',b.block_type,'expires_at',case when b.block_type='INTERNAL_HOLD' and b.expires_at<=now() then null else b.expires_at end) order by b.start_date)
    from public.availability_blocks b where b.unit_id=any(fap_inventory_private.unit_ids(target_unit_id))
      and b.state='ACTIVE' and b.start_date<date_to and b.end_date>date_from
      and (b.block_type<>'INTERNAL_HOLD' or b.expires_at is null or b.expires_at>now()
        or (b.expires_at>now()-interval '5 minutes' and exists(select 1 from public.reservations r where r.id=b.reservation_id and r.status='PAYMENT_PENDING' and r.payment_status::text='REQUIRES_ACTION')))), '[]'::jsonb);
end; $$;
revoke all on function public.service_rental_configuration_ranges(uuid,date,date) from public,anon,authenticated;
grant execute on function public.service_rental_configuration_ranges(uuid,date,date) to service_role;

create function public.service_rental_configuration_blocked_units(target_unit_ids uuid[],date_from date,date_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if date_from is null or date_to is null or date_to<=date_from or cardinality(target_unit_ids)>10000 then raise exception 'Invalid availability search'; end if;
  return coalesce((select jsonb_agg(u.id) from (select distinct id from unnest(target_unit_ids) as ids(id)) u
    where exists(select 1 from public.availability_blocks b where b.unit_id=any(fap_inventory_private.unit_ids(u.id))
      and b.state='ACTIVE' and b.start_date<date_to and b.end_date>date_from
      and (b.block_type<>'INTERNAL_HOLD' or b.expires_at is null or b.expires_at>now()
        or (b.expires_at>now()-interval '5 minutes' and exists(select 1 from public.reservations r where r.id=b.reservation_id and r.status='PAYMENT_PENDING' and r.payment_status::text='REQUIRES_ACTION'))))
    or (cardinality(fap_inventory_private.unit_ids(u.id))>1 and exists(select 1 from (select public.resnexus_unit_calendar_state(u.id,date_from,date_to) as state) q where not coalesce((q.state->>'ready')::boolean,false) or jsonb_array_length(coalesce(q.state->'unresolved_ranges','[]'::jsonb))>0))), '[]'::jsonb);
end; $$;
revoke all on function public.service_rental_configuration_blocked_units(uuid[],date,date) from public,anon,authenticated;
grant execute on function public.service_rental_configuration_blocked_units(uuid[],date,date) to service_role;

-- Existing host calendar RLS protects both source and target rows. No raw
-- provider credentials, booking payment data or guest contact data in the view.
notify pgrst, 'reload schema';
commit;
