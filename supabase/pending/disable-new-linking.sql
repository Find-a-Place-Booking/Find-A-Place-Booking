-- Emergency switch: do not delete existing memberships or revert booking safeguards.
revoke execute on function public.link_rental_configurations(uuid,uuid) from authenticated;
revoke execute on function public.unlink_rental_configuration(uuid) from authenticated;
notify pgrst,'reload schema';
