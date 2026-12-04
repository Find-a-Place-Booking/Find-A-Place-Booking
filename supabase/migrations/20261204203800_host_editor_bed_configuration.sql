-- Extend the existing authorized, revision-guarded listing save in place.
-- No row data is migrated. Old clients still use their existing save path.
-- Guard the exact baseline so a newer unrelated function is never overwritten.
DO $fap_beds$
DECLARE
  original_sql text;
  patched_sql text;
  old_assignment constant text := 'beds = public.safe_integer(listing_data ->> ''beds''),';
  update_anchor constant text := 'update public.property_units units' || chr(10) || '  set' || chr(10) || '    name = left(property_name, 180),';
BEGIN
  SELECT pg_get_functiondef('public.save_property_listing(uuid,jsonb,text[],text[])'::regprocedure)
    INTO original_sql;
  IF strpos(original_sql, '-- fap host editor bed configuration v1') > 0 THEN
    RETURN;
  END IF;
  IF strpos(original_sql, '__editorRevision') = 0
     OR regexp_count(original_sql, 'beds = public.safe_integer\(listing_data ->> ''beds''\),') <> 1
     OR strpos(original_sql, update_anchor) = 0
     OR (length(original_sql) - length(replace(original_sql, update_anchor, ''))) <> length(update_anchor) THEN
    RAISE EXCEPTION 'Unexpected save_property_listing baseline; review before applying bed configuration change';
  END IF;
  patched_sql := replace(original_sql, update_anchor, $guard$
  -- fap host editor bed configuration v1
  IF listing_data ? '__bedUnitId' AND listing_data ? 'bedConfiguration' THEN
    IF listing_data ->> '__bedUnitId' IS DISTINCT FROM unit_row.id::text THEN
      RAISE EXCEPTION 'The rentable unit changed. Refresh before saving sleeping arrangements';
    END IF;
    IF jsonb_typeof(listing_data -> 'bedConfiguration') IS DISTINCT FROM 'string'
       OR jsonb_typeof((listing_data ->> 'bedConfiguration')::jsonb) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Bed configuration must be a list';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements((listing_data ->> 'bedConfiguration')::jsonb) AS raw(entry)
      WHERE jsonb_typeof(entry) IS DISTINCT FROM 'object'
         OR jsonb_typeof(entry -> 'count') IS DISTINCT FROM 'number'
         OR (entry ->> 'count') !~ '^[0-9]+$'
    ) THEN
      RAISE EXCEPTION 'Bed counts must be whole numbers';
    END IF;
    PERFORM public.normalize_bed_configuration((listing_data ->> 'bedConfiguration')::jsonb);
  END IF;

  update public.property_units units
  set
    name = left(property_name, 180),$guard$);
  patched_sql := replace(patched_sql, old_assignment, $assignment$
    beds = CASE
      WHEN listing_data ? '__bedUnitId' AND listing_data ? 'bedConfiguration' THEN
        CASE WHEN jsonb_array_length((listing_data ->> 'bedConfiguration')::jsonb) > 0 THEN
          (SELECT sum((entry ->> 'count')::integer)::integer
           FROM jsonb_array_elements(public.normalize_bed_configuration((listing_data ->> 'bedConfiguration')::jsonb)) AS normalized(entry))
        ELSE public.safe_integer(listing_data ->> 'beds') END
      ELSE public.safe_integer(listing_data ->> 'beds')
    END,
    bed_configuration = CASE
      WHEN listing_data ? '__bedUnitId' AND listing_data ? 'bedConfiguration' THEN public.normalize_bed_configuration((listing_data ->> 'bedConfiguration')::jsonb)
      ELSE units.bed_configuration
    END,$assignment$);
  IF patched_sql = original_sql OR strpos(patched_sql, 'fap host editor bed configuration v1') = 0 THEN
    RAISE EXCEPTION 'Bed configuration patch did not apply';
  END IF;
  EXECUTE patched_sql;
END $fap_beds$;
