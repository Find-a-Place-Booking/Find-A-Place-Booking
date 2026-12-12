import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { linkRentalConfigurations, unlinkRentalConfiguration } from "@/app/host/properties/configuration-actions";
import { duplicatePropertySetup } from "@/app/host/properties/actions";

type Listing = { unitId: string; name: string; slug: string; status: string };
type ConfigurationData = { enabled: boolean; canUnlink?: boolean; members?: Listing[]; options?: Listing[] };

export async function RentalConfigurationsPanel({unitId, propertyId, slug, saved, error}: {unitId:string;propertyId:string;slug:string;saved?:string;error?:string}) {
  const supabase=await createClient();
  const result=await supabase.rpc("get_rental_configuration_options",{target_unit_id:unitId});
  if(result.error) return null;
  const data=result.data as ConfigurationData | null;
  const members=data?.members??[], options=data?.options??[];
  if(!data?.enabled && !members.length) return null;
  return <section className="panel" id="rental-configurations">
    <p className="eyebrow dark">Shared availability</p>
    <h2>Rental configurations</h2>
    <p>Rent the same space in different ways, such as a cabin with or without its bunkroom. Each listing has its own rates, photos and guest capacity. A reservation or calendar block on one configuration blocks the others.</p>
    {saved==="unlinked" && <div className="admin-message success">Listing unlinked. Existing bookings and calendars were preserved.</div>}
    {saved==="linked" && <div className="admin-message success">Rental configurations linked. Complete external calendar setup before publishing.</div>}
    {error && <div className="admin-message error" role="alert">{error}</div>}
    {members.length>0 && <><h3>Linked listings</h3><ul>{members.map(m=><li key={m.unitId}><Link href={"/host/properties/"+encodeURIComponent(m.slug)}>{m.name}</Link> · {m.status.toLowerCase()}</li>)}</ul></>}
    {data?.enabled && <details open={members.length===0 || !!error}>
      <summary>Link an existing listing</summary>
      {options.length ? <form action={linkRentalConfigurations} className="settings-form" style={{marginTop:12}}>
        <input type="hidden" name="unitId" value={unitId}/><input type="hidden" name="slug" value={slug}/>
        <label><span>Choose another configuration</span><select name="otherUnitId" defaultValue="" required><option value="" disabled>Select a listing</option>{options.map(m=><option value={m.unitId} key={m.unitId}>{m.name} ({m.status.toLowerCase()})</option>)}</select></label>
        <label style={{display:"flex",alignItems:"flex-start",gap:8}}><input type="checkbox" name="confirm" required/><span>These listings share the same physical space and cannot be rented at the same time.</span></label>
        <button className="button" type="submit">Link configurations</button>
      </form> : <p>No unlinked listings are available.</p>}
      <p className="muted">If both listings are live, pause the additional listing first. To merge existing groups, contact support so existing reservations remain protected.</p>
      <form action={duplicatePropertySetup}>
        <input type="hidden" name="sourcePropertyId" value={propertyId}/>
        <button type="submit" className="button button-quiet">Create another configuration as a draft</button>
      </form>
      <p className="muted">Create a draft from this listing’s reusable settings, finish its setup, then link the two listings here. Existing bookings are never copied.</p>
    </details>}
    {members.length>0 && data?.enabled && <details>
      <summary>Unlink this configuration</summary>
      {data.canUnlink ? <form action={unlinkRentalConfiguration} className="settings-form" style={{marginTop:12}}>
        <input type="hidden" name="unitId" value={unitId}/><input type="hidden" name="slug" value={slug}/>
        <label style={{display:"flex",alignItems:"flex-start",gap:8}}><input type="checkbox" name="confirm" required/><span>This listing is independently rentable and no longer shares physical space.</span></label>
        <button className="button button-quiet" type="submit">Unlink listing</button>
      </form> : <p>All configurations must be hidden from the marketplace and have no future active bookings or calendar blocks before unlinking. Contact support if you need help.</p>}
    </details>}
    <h3>Calendar setup</h3>
    <p>Linked configurations currently support manual calendars and ResNexus. Other external calendar connections are not yet supported for linked listings. Using ResNexus? Keep your current login and map each configuration to the matching external resource. Verify that all overlapping external room calendars are covered and synced before publishing.</p>
    <p><Link href="/host/integrations/resnexus">ResNexus mappings</Link> · <Link href="/host/calendar">Manage calendars</Link></p>
    <p className="muted">Linking does not change prices, tax settings, external room mappings or marketplace visibility.</p>
  </section>;
}
