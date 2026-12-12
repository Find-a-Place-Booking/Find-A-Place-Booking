import type { SupabaseClient } from "@supabase/supabase-js";

export function missingConfigurationRelation(error: {code?: string} | null | undefined) {
  return error?.code === "42P01" || error?.code === "PGRST205";
}
export function missingConfigurationFunction(error: {code?: string} | null | undefined) {
  return error?.code === "42883" || error?.code === "PGRST202";
}

// Feature detection is for read fallback only. Database booking guards remain
// authoritative. Activation must follow migration and schema-cache verification.
export async function configurationMembers(client: SupabaseClient, unitIds: string[], probeClient: SupabaseClient = client): Promise<{linked: Set<string>; absent: boolean}> {
  const linked = new Set<string>();
  const distinct = [...new Set(unitIds)];
  for (let offset=0; offset<distinct.length; offset+=100) {
    const ids=distinct.slice(offset,offset+100);
    const {data,error}=await client.from("rental_configuration_members").select("unit_id").in("unit_id",ids).limit(101);
    if(error) {
      if(offset===0 && missingConfigurationRelation(error)) {
        // A stale PostgREST schema cache must never make installed groups
        // look like legacy inventory. Probe an existing, pre-feature RPC.
        const from=new Date().toISOString().slice(0,10);
        const to=new Date(Date.now()+86400000).toISOString().slice(0,10);
        const probe=await probeClient.rpc("service_resnexus_unit_calendar_state",{target_unit_id:ids[0],target_check_in:from,target_check_out:to});
        if(probe.error||!probe.data||typeof probe.data!=="object"||Array.isArray(probe.data)||typeof probe.data.ready!=="boolean"||"configuration_schema" in probe.data) throw new Error("Could not establish legacy calendar mode.");
        return {linked,absent:true};
      }
      throw new Error("Could not verify linked calendar membership.");
    }
    if(!Array.isArray(data)) throw new Error("Could not verify linked calendar membership.");
    for(const row of data) linked.add(row.unit_id);
  }
  return {linked,absent:false};
}
