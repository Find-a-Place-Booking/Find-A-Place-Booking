"use client";
import { useState } from "react";
import { emailGiftCard } from "@/app/host/rates/[slug]/gift-card/actions";
import styles from "./GiftCardBuilder.module.css";

type Promo = {id:string;code:string;label:string;discount:string;terms:string[]};
const themes = { natural:{label:"Woodland",bg:"#eff0e5",ink:"#284238",accent:"#657d68"}, holiday:{label:"Holiday",bg:"#f5e8df",ink:"#773b34",accent:"#ae6b53"}, classic:{label:"Classic",bg:"#e9edf0",ink:"#304a59",accent:"#738a96"}} as const;
type Theme = keyof typeof themes;
const footer="Complimentary promotional certificate · Lodging only · Taxes and fees separate · No cash value. Subject to availability and checkout eligibility.";
// Wrap at word boundaries, with character wrapping for long URLs or codes.
const wrap = (ctx: CanvasRenderingContext2D, text: string, max: number) => {
  const lines: string[] = [];
  let current = "";
  for (const word of text.trim().split(/\s+/)) {
    if (!word) continue;
    const combined = current ? `${current} ${word}` : word;
    if (ctx.measureText(combined).width <= max) { current = combined; continue; }
    if (current) { lines.push(current); current = ""; }
    for (const character of word) {
      if (current && ctx.measureText(current + character).width > max) {
        lines.push(current); current = "";
      }
      current += character;
    }
  }
  if (current) lines.push(current);
  return lines;
};
export function GiftCardBuilder({slug,propertyName,url,promos,canEmail}:{slug:string;propertyName:string;url:string;promos:Promo[];canEmail:boolean}){
  const [id,setId]=useState(promos[0]?.id||""); const [recipient,setRecipient]=useState(""); const [message,setMessage]=useState("Enjoy a little time away!"); const [theme,setTheme]=useState<Theme>("natural"); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState("");
  const promo=promos.find(p=>p.id===id); const colors=themes[theme];
  if(!promo)return <p>No eligible promotional codes.</p>;
  const shareText=[`${promo.discount} at ${propertyName}`,recipient?`For ${recipient}`:"",message,`Use code ${promo.code} at checkout.`,url,...promo.terms,footer].filter(Boolean).join("\n");
  function createCanvas() {
    if (!promo) throw new Error("Choose a promotion first.");
    const canvas = document.createElement("canvas");
    canvas.width = 1500; canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image export unavailable");
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, 1500, 1080);
    ctx.strokeStyle = colors.accent; ctx.lineWidth = 4;
    ctx.strokeRect(35, 35, 1430, 1010); ctx.strokeRect(47, 47, 1406, 986);
    ctx.fillStyle = colors.ink; ctx.textAlign = "center"; ctx.textBaseline = "top";
    const blocks = [
      { text: "F I N D   A   P L A C E   B O O K I N G", size: 25, family: "Arial", weight: "bold", gap: 28 },
      { text: "Promotional gift certificate", size: 48, family: "Georgia", weight: "normal", gap: 20 },
      { text: propertyName, size: 37, family: "Georgia", weight: "bold", gap: 28 },
      { text: promo.discount.toUpperCase(), size: 90, family: "Georgia", weight: "bold", gap: 26 },
      { text: recipient.trim() ? `For ${recipient.trim()}` : "", size: 29, family: "Arial", weight: "normal", gap: 10 },
      { text: message.trim(), size: 28, family: "Arial", weight: "normal", gap: 22 },
      { text: `CODE: ${promo.code}`, size: 31, family: "Arial", weight: "bold", gap: 15 },
      { text: url, size: 24, family: "Arial", weight: "normal", gap: 15 },
      { text: promo.terms.join(" · "), size: 23, family: "Arial", weight: "normal", gap: 12 },
      { text: footer, size: 21, family: "Arial", weight: "normal", gap: 0 },
    ].filter(block => block.text);
    function measure(scale: number) {
      return blocks.map(block => {
        const size = Math.round(block.size * scale);
        const font = `${block.weight} ${size}px ${block.family}`;
        ctx!.font = font;
        const lines = wrap(ctx!, block.text, 1280);
        const lineHeight = Math.ceil(size * 1.28);
        return { font, lines, lineHeight, height: lineHeight * lines.length + block.gap * scale };
      });
    }
    let scale = 1, measured = measure(scale);
    let total = measured.reduce((sum, block) => sum + block.height, 0);
    while (total > 880 && scale > .8) {
      scale -= .04; measured = measure(scale);
      total = measured.reduce((sum, block) => sum + block.height, 0);
    }
    if (total > 880) throw new Error("Card text is too long. Shorten the personal message or recipient name.");
    let y = (1080 - total) / 2;
    for (const block of measured) {
      ctx.font = block.font;
      block.lines.forEach((line, index) => ctx.fillText(line, 750, y + index * block.lineHeight));
      y += block.height;
    }
    return canvas;
  }
  function download(){try{const canvas=createCanvas();canvas.toBlob(blob=>{if(!blob){setNotice("Image export failed.");return;}const objectUrl=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=objectUrl;anchor.download=`gift-card-${slug.replace(/[^a-z0-9-]/gi,"-")}.png`;document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);setNotice("Gift card image prepared.");},"image/png");}catch(e){setNotice(e instanceof Error?e.message:"Image export failed.");}}
  function print(){try{const canvas=createCanvas();const popup=window.open("","_blank");if(!popup){setNotice("Allow pop-ups to print or save a PDF.");return;}popup.opener=null;popup.document.title="Promotional gift certificate";const css=popup.document.createElement("style");css.textContent="@page{size:landscape;margin:12mm}body{margin:0;display:grid;place-items:center}img{display:block;max-width:100%;max-height:90vh;object-fit:contain}";popup.document.head.append(css);const img=popup.document.createElement("img");img.alt="Promotional gift certificate";img.onload=()=>{popup.focus();popup.print();};popup.document.body.append(img);img.src=canvas.toDataURL("image/png");}catch(e){setNotice(e instanceof Error?e.message:"Print unavailable.");}}
  async function copy(){try{await navigator.clipboard.writeText(shareText);setNotice("Offer details and booking link copied.");}catch{setNotice("Could not copy automatically. Select the booking link and code in the preview.");}}
  async function email(){setBusy(true);setNotice("");try{const result=await emailGiftCard({slug,promoId:id,recipient,message,theme});setNotice(result.message);}catch{setNotice("Email unavailable. You can still download the card.");}finally{setBusy(false);}}
  return <div className={styles.layout}>
    <section className={`panel ${styles.controls}`}><h2>Design your gift card</h2><p>Choose an existing promotion. For a giveaway, set its maximum uses to one in Rates &amp; fees first. A fixed-dollar offer must have a minimum lodging subtotal greater than the discount.</p><label>Promotion<select value={id} onChange={e=>{setId(e.target.value);setNotice("");}}>{promos.map(p=><option key={p.id} value={p.id}>{p.label} — {p.discount}</option>)}</select></label><label>Recipient (optional)<input value={recipient} onChange={e=>setRecipient(e.target.value)} maxLength={60} placeholder="For a special guest"/></label><label>Personal message<textarea rows={3} value={message} onChange={e=>setMessage(e.target.value)} maxLength={140}/></label><fieldset><legend>Card style</legend><div className={styles.themes}>{(Object.keys(themes) as Theme[]).map(t=><label key={t}><input type="radio" name="giftTheme" checked={theme===t} onChange={()=>setTheme(t)}/>{themes[t].label}</label>)}</div></fieldset><p className={styles.small}>The saved promotion controls the real discount. Changing this design cannot change prices, dates, or redemption limits. Create a new code for an independent giveaway.</p></section>
    <section className={`panel ${styles.preview}`}><h2>Preview</h2><article className={styles.card} style={{background:colors.bg,color:colors.ink,borderColor:colors.accent}}><span className={styles.brand}>Find A Place Booking</span><div className={styles.rule} style={{background:colors.accent}}/><p className={styles.certificate}>Promotional gift certificate</p><h3>{propertyName}</h3><strong className={styles.discount}>{promo.discount}</strong>{recipient.trim()?<p>For {recipient}</p>:null}{message.trim()?<p className={styles.message}>{message}</p>:null}<p className={styles.code}>Code: <b>{promo.code}</b></p><a className={styles.url} href={url} target="_blank" rel="noreferrer">{url}</a><p className={styles.small}>{promo.terms.join(" · ")}</p><p className={styles.small}>{footer}</p></article><div className={styles.actions}><button type="button" className="button button-small" onClick={download}>Download image</button><button type="button" className="button button-small button-quiet" onClick={print}>Print / save PDF</button><button type="button" className="button button-small button-quiet" onClick={copy}>Copy offer &amp; link</button><button type="button" className="button button-small button-quiet" disabled={busy||!canEmail} onClick={email}>{busy?"Sending…":"Email me & Find A Place"}</button></div><p role="status" aria-live="polite" className={styles.notice}>{notice}</p><p className={styles.small}>Guests enter the code during checkout. Download or email the card, then share it with your intended guests. The link does not reserve dates or guarantee an unused redemption.</p></section>
  </div>;
}
