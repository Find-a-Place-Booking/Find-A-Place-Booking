import Link from "next/link";
import { DashboardShell } from "@/components/DashboardShell";
import { HostHelpCenter } from "@/components/HostHelpCenter";
import { InsuranceResourceNote } from "@/components/InsuranceResourceNote";
import { createClient } from "@/lib/supabase/server";
import { getHostProperties, getHostPropertyBySlug } from "@/lib/host/properties";
export default async function HostHelpPage({searchParams}:{searchParams:Promise<{topic?:string;property?:string}>}){
  const params=await searchParams;
  const properties=await getHostProperties();
  const selection=properties.find(p=>p.slug===params.property);
  const property=selection?await getHostPropertyBySlug(selection.slug):null;
  const check=property&&property.status!=="PUBLISHED"?await (await createClient()).rpc("property_submission_issues",{target_property_id:property.propertyId}):null;
  const issues=check&&!check.error&&Array.isArray(check.data)?check.data.map(String):null;
  return <DashboardShell active="Help & FAQ" title="Host help & FAQ" eyebrow="Host support">
    <section className="panel"><h2>Check your listing</h2><p>Find out what is holding up a listing using its saved account and property information. This check does not change rates, calendars or reservations.</p>{properties.length?<form method="get" action="/host/help" style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"end"}}><label style={{display:"grid",gap:6}}>Property<select name="property" defaultValue={selection?.slug||""} required><option value="">Choose a property</option>{properties.map(p=><option key={p.id} value={p.slug}>{p.name}</option>)}</select></label><button className="button button-small" type="submit">Check listing</button></form>:<Link href="/host/properties/new">Add a property →</Link>}
    {selection&&property?<div style={{marginTop:16}}><h3>{selection.name}</h3><p>Status: {property.status.replaceAll("_"," ")}</p>{property.status==="PUBLISHED"?<p>Your listing is published. For live booking or payment questions, check Payments &amp; taxes and Calendar.</p>:issues===null?<p role="alert">The listing check is temporarily unavailable. Try again or contact support.</p>:issues.length?<><p>Listing submission checks:</p><ul>{issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul></>:<p>No property submission issues were returned. Payment, tax, agreement and admin publication checks may still apply; contact support if the listing remains unpublished.</p>}<div style={{display:"flex",gap:12,flexWrap:"wrap"}}><Link href="/host/properties">Manage properties</Link><Link href="/host/calendar">Calendar</Link><Link href="/host/payments">Payments &amp; taxes</Link></div></div>:null}</section>
    <HostHelpCenter initialTopic={params.topic||null}/><InsuranceResourceNote provider="proper" placement="host_help"/>
  </DashboardShell>;
}
