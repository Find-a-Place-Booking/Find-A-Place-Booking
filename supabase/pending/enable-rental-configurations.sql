-- Run only after staging integration/concurrency tests AND the new application is deployed.
BEGIN;
do $$ begin
  if to_regclass('public.rental_configuration_availability') is null or not exists(select 1 from pg_trigger where tgname='rental_configuration_guard_peer_block' and tgenabled in ('O','A')) or to_regprocedure('public.unlink_rental_configuration(uuid)') is null or to_regprocedure('public.service_rental_configuration_blocked_units(uuid[],date,date)') is null then raise exception 'Shared calendar safeguards not installed'; end if;
end $$;
grant execute on function public.link_rental_configurations(uuid,uuid) to authenticated;
grant execute on function public.unlink_rental_configuration(uuid) to authenticated;
notify pgrst,'reload schema';
COMMIT;
