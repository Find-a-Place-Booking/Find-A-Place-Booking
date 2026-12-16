import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { getAdminContext, hasAnyAdminRole } from "@/lib/admin/context";
import { OperationsManual } from "@/components/OperationsManual";
export const dynamic="force-dynamic";
export default async function Manual(){const context=await getAdminContext();return <AdminShell active="manual" eyebrow="Internal reference · v1" title="Operations manual" context={context}><p>Staff-only guidance for routine support. Current software checks and the reservation's accepted policies take priority. Do not publish internal legal drafts or promise unverified capabilities.</p>{hasAnyAdminRole(context,["SUPER_ADMIN","OPERATIONS_ADMIN"])?<p><Link href="/admin/technical-manual">Open platform technical manual →</Link></p>:null}<OperationsManual/><p><Link href="/admin/operations">Open listing attention queue →</Link></p></AdminShell>;}
