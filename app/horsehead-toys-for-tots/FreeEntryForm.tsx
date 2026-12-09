'use client';
import Script from 'next/script';
import { useEffect,useRef,useState } from 'react';
import { requestFreeCode,enterFree } from './actions';
import s from './campaign.module.css';
type Captcha={render:(node:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void};
function turnstile(){return (window as unknown as {turnstile?:Captcha}).turnstile;}
export function FreeEntryForm({siteKey,version}:{siteKey:string;version:number}){
 const box=useRef<HTMLDivElement>(null);const [ready,setReady]=useState(false);const [passed,setPassed]=useState(false);const [email,setEmail]=useState('');
 useEffect(()=>{if(turnstile())setReady(true);},[]);
 useEffect(()=>{if(!ready||!box.current)return;const api=turnstile();if(!api)return;const id=api.render(box.current,{sitekey:siteKey,size:'flexible',action:'horsehead_free_entry',callback:()=>setPassed(true),'expired-callback':()=>setPassed(false),'error-callback':()=>setPassed(false)});return()=>api.remove(id);},[ready,siteKey]);
 return <div className={s.entryForms}><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={()=>setReady(true)}/><form action={requestFreeCode}><h3>1. Request a free verification code</h3><input type="hidden" name="rules_version" value={version}/><label>Email address<input name="email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className={s.check}><input type="checkbox" required name="accept" value="yes"/> I meet the eligibility requirements and accept the official rules.</label><div ref={box}/><button type="submit" className={s.primary} disabled={!passed}>Email my code</button></form><form action={enterFree}><h3>2. Verify and submit your entry</h3><input type="hidden" name="rules_version" value={version}/><label>Email address<input name="email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>8-digit verification code<input name="code" required inputMode="numeric" pattern="[0-9]{8}" maxLength={8} autoComplete="one-time-code"/></label><label className={s.check}><input type="checkbox" required name="accept" value="yes"/> I meet the eligibility requirements and accept the official rules.</label><button type="submit" className={s.primary}>Submit free entry</button></form></div>
}
