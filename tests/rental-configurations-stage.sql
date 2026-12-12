-- STAGING ONLY. Run with psql on a disposable staging clone as postgres.
-- psql -X -v ON_ERROR_STOP=1 -v staging=YES -v unit_a=... -v unit_b=... -v owner_id=... -f tests/rental-configurations-stage.sql
-- Two unlinked active primary DRAFT units from the same test host, with no future blocks.
-- The test creates memberships/blocks transactionally and rolls back.
\if :{?staging}
\else
  \echo 'Missing explicit staging confirmation; aborting.'
  \quit 1
\endif
select :'staging'='YES' as is_staging \gset
\if :is_staging
\else
  \echo 'Staging confirmation required.'
  \quit 1
\endif
BEGIN;
select set_config('fap_test.unit_a',:'unit_a',true),set_config('fap_test.unit_b',:'unit_b',true),set_config('request.jwt.claim.sub',:'owner_id',true),set_config('request.jwt.claims',jsonb_build_object('sub',:'owner_id','role','authenticated')::text,true);
do $$
declare a uuid:=current_setting('fap_test.unit_a')::uuid; b uuid:=current_setting('fap_test.unit_b')::uuid; d date:=current_date+200; g uuid; block_id uuid; s jsonb;
begin
  if a=b or (select count(*) from public.property_units u join public.properties p on p.id=u.property_id where u.id in(a,b) and u.is_primary and u.is_active and p.status='DRAFT')<>2 then raise exception 'Use two active primary DRAFT fixtures'; end if;
  if exists(select 1 from public.rental_configuration_members where unit_id in(a,b)) then raise exception 'Use unlinked fixtures'; end if;
  if exists(select 1 from public.availability_blocks where unit_id in(a,b) and state='ACTIVE' and end_date>current_date) then raise exception 'Fixtures must have no future active blocks'; end if;
  if auth.uid() is null then raise exception 'Fixture owner auth not set'; end if;
  g:=public.link_rental_configurations(a,b);
  if cardinality(fap_inventory_private.unit_ids(a))<>2 or not (b=any(fap_inventory_private.unit_ids(a))) then raise exception 'Membership check failed'; end if;
  if public.link_rental_configurations(b,a)<>g then raise exception 'Repeated link not idempotent'; end if;
  insert into public.availability_blocks(unit_id,block_type,state,start_date,end_date,label) values(a,'OWNER_BLOCK','ACTIVE',d,d+3,'Staging linked block') returning id into block_id;
  s:=public.check_unit_availability(b,d,d+1);
  if (s->>'available')::boolean is distinct from false then raise exception 'Peer availability did not block'; end if;
  if not ((public.check_unit_availability(b,d+3,d+4)->>'available')::boolean) then raise exception 'Checkout boundary not respected'; end if;
  if not exists(select 1 from public.rental_configuration_availability where id=block_id and unit_id=b and source_unit_id=a) then raise exception 'Host calendar projection missing'; end if;
  if not (public.service_rental_configuration_blocked_units(array[a,b],d,d+1) @> jsonb_build_array(a,b)) then raise exception 'Search blocked units missing'; end if;
  if jsonb_array_length(public.service_rental_configuration_ranges(b,d,d+3))<>1 then raise exception 'Guest calendar projection missing'; end if;
  begin
    insert into public.availability_blocks(unit_id,block_type,state,start_date,end_date,label) values(b,'OWNER_BLOCK','ACTIVE',d+1,d+2,'Must fail');
    raise exception 'OVERLAP WAS ACCEPTED';
  exception when others then
    if sqlerrm not like '%linked rental configuration%' then raise; end if;
  end;
  begin
    perform public.unlink_rental_configuration(b);
    raise exception 'UNLINK WITH FUTURE BLOCK WAS ACCEPTED';
  exception when others then
    if sqlerrm not like '%Pause all configurations%' then raise; end if;
  end;
  update public.availability_blocks set state='CANCELLED' where id=block_id;
  if not ((public.check_unit_availability(b,d,d+1)->>'available')::boolean) then raise exception 'Cancellation did not release dates'; end if;
  perform public.unlink_rental_configuration(b);
  if cardinality(fap_inventory_private.unit_ids(a))<>1 or cardinality(fap_inventory_private.unit_ids(b))<>1 then raise exception 'Safe unlink did not restore independent inventory'; end if;
  raise notice 'PASS: linking, repeated linking, availability, boundary, host view, guest view, search, overlap rejection, cancellation, guarded unlink';
end $$;
ROLLBACK;
