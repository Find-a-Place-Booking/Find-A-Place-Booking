import { Suspense } from "react";
import Link from "next/link";
import { signOutAdmin } from "@/app/auth/actions";
import type { AdminContext } from "@/lib/admin/context";
import { AdminMobileNav } from "./AdminMobileNav";
import { AdminSidebar } from "./AdminSidebar";
import { PortalInteractionEnhancer } from "./PortalInteractionEnhancer";
import portalStyles from "./PortalUiPolish.module.css";
export function AdminShell({active,eyebrow,title,context,children}:{active:string;eyebrow:string;title:string;context:AdminContext;children:React.ReactNode}) {
  return <div className={`admin-layout ${portalStyles.portalShell}`} data-portal-shell="admin">
    <Suspense fallback={null}><PortalInteractionEnhancer scope="admin" /></Suspense>
    <AdminSidebar active={active} roles={context.roles} />
    <main className="admin-main"><AdminMobileNav active={active} roles={context.roles} />
      <header><div><small>{eyebrow}</small><h1>{title}</h1></div><div className="admin-head-actions"><Link className="button button-small button-quiet admin-marketplace-link" href="/">Marketplace</Link><span className="avatar" title={context.email} aria-label={`Signed in as ${context.email}`}>{context.initials}</span><form action={signOutAdmin}><button className="portal-signout" type="submit">Sign out</button></form></div></header>
      {active==="dashboard"||active==="overview"||active==="properties"||active==="home"||active==="operations"||active==="manual"?<nav aria-label="Operations shortcuts" style={{display:"flex",gap:12,flexWrap:"wrap",margin:"0 0 16px",fontSize:14}}>{context.roles.some(role=>role==="SUPER_ADMIN"||role==="OPERATIONS_ADMIN")?<Link href="/admin/operations" aria-current={active==="operations"?"page":undefined}>Needs attention</Link>:null}<Link href="/admin/manual" aria-current={active==="manual"?"page":undefined}>Operations manual</Link></nav>:null}
      {children}</main></div>;
}
