#!/usr/bin/env python3
"""Apply the reviewed source edits to the exact FAP files, preserving other work."""
import argparse, hashlib, json, shutil, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def sha(blob): return hashlib.sha1(b'blob '+str(len(blob)).encode()+b'\0'+blob).hexdigest()

def one(src, old, new):
    if src.count(old)!=1: raise ValueError(f'Expected exactly one anchor: {old[:100]!r}; found {src.count(old)}')
    return src.replace(old,new,1)

def range_edit(src,start,end,new):
    if src.count(start)!=1: raise ValueError('Range start missing or ambiguous')
    pos=src.index(start); stop=src.index(end,pos)
    return src[:pos]+new+src[stop:]

PATCHES={
'app/host/properties/[slug]/page.tsx':('41da5325c71b45f6f40490ef0a6d99d5276d5c71',lambda s:one(one(one(s,'import { PropertyVideoManager }','import { RentalConfigurationsPanel } from "@/components/RentalConfigurationsPanel";\nimport { PropertyVideoManager }'),'checkout_tasks?: string;','checkout_tasks?: string;\n    configuration?: string;\n    configuration_error?: string;'),'      <PropertyVideoManager','      {editable ? <RentalConfigurationsPanel unitId={property.unitId} propertyId={property.propertyId} slug={property.form.slug} saved={query.configuration} error={query.configuration_error} /> : null}\n\n      <PropertyVideoManager')),
'app/host/properties/page.tsx':('3d9b6d2afd7ba59ea29ee1a297a8ffbb89fe7ac1',lambda s:one(s,'{isLive || isPaused ? "Edit property" : "Finish & publish"}\n                    </Link>','{isLive || isPaused ? "Edit property" : "Finish & publish"}\n                    </Link>\n                    <Link className={styles.edit} href={`/host/properties/${property.slug}#rental-configurations`}>Rental configurations</Link>')),
'app/api/booking/availability/route.ts':('d77bb7277912433f146e23afe0e9984e0ac3ac2a',lambda s:one(range_edit(s,'      admin\n        .from("availability_blocks")','      admin\n        .from("unit_stay_rules")','      admin.rpc("service_rental_configuration_ranges", {target_unit_id: unitId, date_from: from, date_to: to}),\n'),'const blockedRanges = (rows ?? [])','const blockedRanges = ((rows ?? []) as Array<{start_date: string; end_date: string; block_type: string; expires_at: string | null}>)')),
'lib/public/listings.ts':('a9b683e8987d0ef77c937feda9993de6cd833e95',lambda s:range_edit(s,'    const { data: blocks, error: blockError } = await admin','  if (options.featuredPriority) {','''    const { data: blocks, error: blockError } = await admin.rpc("service_rental_configuration_blocked_units", {
      target_unit_ids: allRows.map((row) => row.unit_id), date_from: options.checkIn!, date_to: options.checkOut!,
    });
    if (blockError || !Array.isArray(blocks)) {
      console.error("[getPublishedProperties] availability filter failed", blockError);
      allRows = []; // fail closed when shared availability cannot be checked
    } else {
      const blockedUnits = new Set<string>(blocks as string[]);
      allRows = allRows.filter((row) => !blockedUnits.has(row.unit_id));
    }
  }

''')),
'lib/host/calendar.ts':('0a850e7c8252c4709ca203fc6bac0d0a219187f1',lambda s:one(one(one(s,'export type AvailabilityBlockRecord = {\n  id: string;\n  unit_id: string;','export type AvailabilityBlockRecord = {\n  id: string;\n  unit_id: string;\n  source_unit_id?: string;'),'.from("availability_blocks")','.from("rental_configuration_availability")'),'id,unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at','id,unit_id,source_unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at')),
'components/HostCalendarBoard.tsx':('b20243e371f51599ffd78887fa2f6d07c0901851',lambda s:one(one(s,'function blockLabel(\n  block: AvailabilityBlockRecord,\n  connections: Map<string, CalendarConnectionRecord>,\n) {','function blockLabel(\n  block: AvailabilityBlockRecord,\n  connections: Map<string, CalendarConnectionRecord>,\n) {\n  if (block.source_unit_id && block.source_unit_id !== block.unit_id) return "Linked configuration · " + (block.block_type === "OWNER_BLOCK" ? "Manual block" : block.block_type === "INTERNAL_RESERVATION" ? "Reservation" : block.block_type === "INTERNAL_HOLD" ? "Checkout hold" : "External calendar");'),'<form action={cancelOwnerBlock}>\n                              <input\n                                type="hidden"\n                                name="unitId"\n                                value={unitId}','<form action={cancelOwnerBlock}>\n                              <input\n                                type="hidden"\n                                name="unitId"\n                                value={block.source_unit_id || unitId}')),
'app/host/calendar/page.tsx':('ea566a3f7e8aefed10badacac69ab0a235002614',lambda s:one(s,'''  const resNexusSafetyRanges = resNexusConnection
    ? await getResNexusSafetyRangesForHostCalendar({
        unitId: selected.unitId,
        startDate: workspace.gridStart,
        endDate: workspace.gridEndExclusive,
      })
    : [];''','''  const resNexusSafetyRanges = await getResNexusSafetyRangesForHostCalendar({
    unitId: selected.unitId,
    startDate: workspace.gridStart,
    endDate: workspace.gridEndExclusive,
  });''')),
'app/host/integrations/resnexus/page.tsx':('d6a406152b377bc357f3e7a045728ea998ba526c',lambda s:one(s,'''Each ResNexus room/cabin can map to one Find A Place
                        property. Leave a property as Not mapped if it is not
                        managed by this ResNexus account.''','''Map each configuration to its matching ResNexus resource.
                        For listings that share physical space, link them in the
                        property editor first. Leave unrelated listings as Not mapped.''')),
'components/webapp/HostWebApp.tsx':('4f8f0205ec1820b3f5a695fe538af2614bdadf54',lambda s:one(s,'Listings & photos\n              </Link>','Listings, photos & rental configurations\n              </Link>')),
}
def add_import(src, text):
    # Next server modules in the reviewed paths start with imports, not directives.
    return text+"\n"+src

def adjust_availability(src):
    src=add_import(src,'import { configurationMembers, missingConfigurationFunction } from "@/lib/calendar/rental-configurations";')
    return one(src,'      admin.rpc("service_rental_configuration_ranges", {target_unit_id: unitId, date_from: from, date_to: to}),','''      (async () => {
        const shared = await admin.rpc("service_rental_configuration_ranges", {target_unit_id: unitId, date_from: from, date_to: to});
        if (!shared.error) return shared;
        // Preserve the existing single-unit read only if membership is verified absent.
        try {
          const membership = await configurationMembers(admin, [unitId]);
          if (membership.linked.has(unitId) || (membership.absent && !missingConfigurationFunction(shared.error))) return shared;
        } catch { return shared; }
        return admin.from("availability_blocks").select("start_date,end_date,block_type,expires_at").eq("unit_id",unitId).eq("state","ACTIVE").lt("start_date",to).gt("end_date",from).order("start_date",{ascending:true}).limit(5000);
      })(),''')

def adjust_search(src):
    src=add_import(src,'import { configurationMembers, missingConfigurationFunction } from "@/lib/calendar/rental-configurations";')
    return one(src,'      allRows = []; // fail closed when shared availability cannot be checked','''      try {
        const membership = await configurationMembers(admin, allRows.map(row=>row.unit_id));
        if (membership.absent && !missingConfigurationFunction(blockError)) throw new Error("Shared calendar status unavailable");
        // Never display linked inventory with unverified dates. Keep legacy
        // filtering for the other listings, including pre-migration deployment.
        allRows=allRows.filter(row=>!membership.linked.has(row.unit_id));
        if(allRows.length) {
          const legacy=await admin.from("availability_blocks").select("unit_id,block_type,expires_at").in("unit_id",allRows.map(row=>row.unit_id)).eq("state","ACTIVE").lt("start_date",options.checkOut!).gt("end_date",options.checkIn!);
          if(legacy.error) throw new Error("Legacy availability unavailable");
          const now=Date.now();
          const blocked=new Set((legacy.data??[]).filter(b=>b.block_type!=="INTERNAL_HOLD"||!b.expires_at||new Date(b.expires_at).getTime()>now).map(b=>b.unit_id));
          allRows=allRows.filter(row=>!blocked.has(row.unit_id));
        }
      } catch (fallbackError) {
        console.error("[getPublishedProperties] safe availability fallback failed", fallbackError);
        allRows=[];
      }''')

def adjust_host_calendar(src):
    src=add_import(src,'import { configurationMembers, missingConfigurationRelation } from "@/lib/calendar/rental-configurations";\nimport { createAdminClient } from "@/lib/supabase/admin";')
    return one(src,'''    supabase
      .from("rental_configuration_availability")
      .select("id,unit_id,source_unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at")
      .eq("unit_id", selected.unitId)
      .eq("state", "ACTIVE")
      .lt("start_date", window.gridEndExclusive)
      .gt("end_date", window.gridStart)
      .order("start_date", { ascending: true }),''','''    (async () => {
      const shared=await supabase.from("rental_configuration_availability").select("id,unit_id,source_unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at").eq("unit_id",selected.unitId).eq("state","ACTIVE").lt("start_date",window.gridEndExclusive).gt("end_date",window.gridStart).order("start_date",{ascending:true});
      if(!shared.error) return shared;
      try {
        const membership=await configurationMembers(supabase,[selected.unitId],createAdminClient());
        if(membership.linked.has(selected.unitId)||(membership.absent&&!missingConfigurationRelation(shared.error))) return shared;
      } catch { return shared; }
      return supabase.from("availability_blocks").select("id,unit_id,connection_id,reservation_id,block_type,state,start_date,end_date,label,expires_at,updated_at").eq("unit_id",selected.unitId).eq("state","ACTIVE").lt("start_date",window.gridEndExclusive).gt("end_date",window.gridStart).order("start_date",{ascending:true});
    })(),''')

def adjust_payment_intent(src):
    src=add_import(src,'import { configurationMembers, missingConfigurationRelation } from "@/lib/calendar/rental-configurations";')
    return one(src,'''    const { data: liveBlocks, error: liveBlockError } = await admin
      .from("availability_blocks")
      .select("block_type,reservation_id,expires_at")
      .eq("unit_id", reservation.unit_id)
      .eq("state", "ACTIVE")
      .lt("start_date", reservation.check_out)
      .gt("end_date", reservation.check_in);''','''    // Check sibling blocks before making a payment intent, not only in the webhook.
    const { data: liveBlocks, error: liveBlockError } = await (async () => {
      const shared=await admin.from("rental_configuration_availability").select("block_type,reservation_id,expires_at").eq("unit_id",reservation.unit_id).eq("state","ACTIVE").lt("start_date",reservation.check_out).gt("end_date",reservation.check_in);
      if(!shared.error) return shared;
      try {
        const membership=await configurationMembers(admin,[reservation.unit_id]);
        if(membership.linked.has(reservation.unit_id)||(membership.absent&&!missingConfigurationRelation(shared.error))) return shared;
      } catch { return shared; }
      return admin.from("availability_blocks").select("block_type,reservation_id,expires_at").eq("unit_id",reservation.unit_id).eq("state","ACTIVE").lt("start_date",reservation.check_out).gt("end_date",reservation.check_in);
    })();''')

def adjust_worker(src):
    return one(src,'''    const { data, error } = await supabase.rpc(
      "service_apply_resnexus_browser_account_sync",
      {
        target_account_id: account.browser_account_id,
        source_blocks: snapshot.blocks,
        resource_catalog: snapshot.resources,
        sync_window_start: snapshot.windowStart,
        sync_window_end: snapshot.windowEnd,
        encrypted_session: sessionCiphertext,
        worker_id: workerId,
        run_diagnostic: snapshot.diagnostic,
      },
    );''','''    const syncArgs = {
      target_account_id: account.browser_account_id,
      source_blocks: snapshot.blocks,
      resource_catalog: snapshot.resources,
      sync_window_start: snapshot.windowStart,
      sync_window_end: snapshot.windowEnd,
      encrypted_session: sessionCiphertext,
      worker_id: workerId,
      run_diagnostic: snapshot.diagnostic,
    };
    let { data, error } = await supabase.rpc("service_apply_resnexus_browser_account_sync", syncArgs);
    // Retry only a known, rolled-back linked-inventory lock rejection. Never
    // retry an ambiguous network failure or a failed external login.
    for (const delay of [250, 500, 1000]) {
      if (error?.code !== "55P03" || !error.message.includes("A linked calendar is being updated")) break;
      await new Promise(resolve=>setTimeout(resolve,delay));
      ({ data, error } = await supabase.rpc("service_apply_resnexus_browser_account_sync", syncArgs));
    }''')

def adjust_webhook(src):
    return one(src,'''      const { error } = await admin.rpc("confirm_reservation_payment", {
        target_reservation_id: reservationId,
        target_payment_id: paymentId,
        target_provider_payment_id: intent.id,
        target_provider_charge_id: chargeId || null,
        target_processor_fee_actual_cents: processorFeeActualCents,
      });''','''      const confirmationArgs = {
        target_reservation_id: reservationId,
        target_payment_id: paymentId,
        target_provider_payment_id: intent.id,
        target_provider_charge_id: chargeId || null,
        target_processor_fee_actual_cents: processorFeeActualCents,
      };
      let { error } = await admin.rpc("confirm_reservation_payment", confirmationArgs);
      // No Stripe charge is created here. The SQL transaction was rolled
      // back on this exact lock rejection; retry the idempotent confirmation.
      for (const delay of [250, 500, 1000]) {
        if (error?.code !== "55P03" || !error.message.includes("A linked calendar is being updated")) break;
        await new Promise(resolve=>setTimeout(resolve,delay));
        ({ error } = await admin.rpc("confirm_reservation_payment", confirmationArgs));
      }''')

# Keep the existing Properties list and mobile navigation unchanged; the
# feature appears in the editor only when enabled. Add the missing pre-payment
# read and narrowly scoped contention retries for the two existing services.
PATCHES.pop("app/host/properties/page.tsx")
PATCHES.pop("components/webapp/HostWebApp.tsx")
PATCHES.update({
    "app/api/booking/payment-intent/route.ts":("f86ccbf079c66427847da832c49d55ee15c66330",adjust_payment_intent),
    "resnexus-worker/src/index.mjs":("d3a11a889db9bc2fb7f2b76b8a7c92e5d5d127dc",adjust_worker),
    "app/api/stripe/webhook/route.ts":("cc366c4313770c3085189c0703c4ae1661e90ed9",adjust_webhook),
})

POST_PATCH={"app/api/booking/availability/route.ts":adjust_availability,"lib/public/listings.ts":adjust_search,"lib/host/calendar.ts":adjust_host_calendar}

NEW=['app/host/properties/configuration-actions.ts','components/RentalConfigurationsPanel.tsx','supabase/pending/rental-configurations.sql','supabase/pending/enable-rental-configurations.sql','supabase/pending/disable-new-linking.sql','tests/rental-configurations-stage.sql','lib/calendar/rental-configurations.ts']

def apply(repo,check):
    if not (repo/'package.json').is_file(): raise ValueError('Select your Find A Place Booking repository root')
    planned={}
    for rel,(expected,patch) in PATCHES.items():
        f=repo/rel; raw=f.read_bytes(); src=raw.decode('utf-8'); normalized=src.replace('\r\n','\n')
        if sha(raw)!=expected and sha(normalized.encode())!=expected: raise ValueError(f'{rel}: source differs from reviewed base; no changes applied. Rebase first.')
        changed=patch(normalized)
        if rel in POST_PATCH: changed=POST_PATCH[rel](changed)
        if changed==normalized: raise ValueError(f'{rel}: empty change')
        planned[rel]=changed.encode()
    for rel in NEW:
        f=repo/rel; data=(ROOT/rel).read_bytes()
        if f.exists() and f.read_bytes()!=data: raise ValueError(f'{rel}: existing different file; no changes applied')
        planned[rel]=data
    print(f'Preflight passed: {len(planned)} files. '+('No files changed.' if check else 'Applying source overlay.'))
    if check: return
    originals={rel:((repo/rel).read_bytes() if (repo/rel).exists() else None) for rel in planned}
    touched=[]
    try:
        for rel,data in planned.items():
            f=repo/rel; f.parent.mkdir(parents=True,exist_ok=True); touched.append(rel); f.write_bytes(data)
    except Exception:
        for rel in reversed(touched):
            f=repo/rel
            if originals[rel] is None: f.unlink(missing_ok=True)
            else: f.write_bytes(originals[rel])
        raise
    print('Source changes applied. Database and feature activation are separate; see README.md.')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('repo',type=Path);p.add_argument('--check',action='store_true');a=p.parse_args()
    try: apply(a.repo.resolve(),a.check)
    except Exception as e: print(str(e),file=sys.stderr);sys.exit(1)
