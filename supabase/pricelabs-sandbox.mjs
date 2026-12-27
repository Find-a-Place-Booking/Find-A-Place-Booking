// Supabase Edge entry point for fap-pricelabs-test. No FAP property lookups.
import {createHmac,timingSafeEqual,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
export const listing_id='FAPTESTCABIN01';
const base='https://api.pricelabs.co/v2/integration/api/';
const equal=(a,b)=>!!a && !!b && Buffer.byteLength(a)===Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a),Buffer.from(b));
const hash=x=>createHash('sha256').update(x).digest('hex');
function verified(headers,raw,key){
  const get=k=>headers.get('x-pl-'+k);
  const id=get('requestid'), ts=get('timestamp');
  if(!key || headers.get('x-source')!=='PriceLabs' || !ts || !id || id.length>200) return false;
  const mac=x=>createHmac('sha256',key).update(x);
  const signed='v1.'+mac('v1:PriceLabs:'+ts+':'+id).digest('hex');
  return equal(signed,get('signed-headers')) && equal(mac(signed).update(raw).digest('hex'),get('signed-body'));
}
const day=(start,i)=>new Date(Date.parse(start)+86400000*i).toISOString().slice(0,10);
export function fixture(start) {
  const dates={};
  for(let i=0;i<400;i++){
    const date=day(start,i);
    dates[date]={date,price:150,min_stay:1,available_units:i>=14&&i<17?0:1};
  }
  return {start,dates,seen:{},alerts:0};
}
export function reservations(start){
  return [-14,14].map(i=>({
    reservation_id:i<0?'FAPTESTPAST01':'FAPTESTFUTURE01',
    start_date:day(start,i),end_date:day(start,i+3),
    booked_time:day(start,i-20)+' 14:00:00',total_days:3,total_cost:450,
    currency:'USD',status:'booked',rental_revenue:450,total_fees:0,total_taxes:0
  }));
}
export function handler({token,operator,email,origin,read,save,send=fetch}){
  async function post(path,body,ids){
    const res=await send(base+path,{method:'POST',redirect:'error',
      headers:{'X-INTEGRATION-NAME':'find_a_place','X-INTEGRATION-TOKEN':token,'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    if(res.status!==200) throw Error(path+' HTTP '+res.status);
    const result=await res.json();
    const failures=result.errors??result.failure;
    if(!Array.isArray(failures)||failures.length) throw Error(path+' rejected');
    if(path==='integration'){
      if(!['sync_url','calendar_trigger_url','hook_url'].every(k=>result.successes?.[k])) throw Error('registration incomplete');
    } else {
      const ok=result.successes??result.success;
      if(!Array.isArray(ok)||!ids.every(id=>ok.includes(id))) throw Error(path+' incomplete');
    }
  }
  const echo=data=>post('calendar',{calendars:[{listing_id,currency:'USD',data}]},[listing_id]);
  const reply=(status,message)=>Response.json({message},{status});
  return async req=>{
    if(req.method!=='POST') return reply(405,'POST only');
    const action=new URL(req.url).pathname.split('/').pop();
    const admin=['register','seed','report'].includes(action);
    if(!admin&&!['sync','calendar-trigger','hook'].includes(action)) return reply(404,'unknown');
    if(admin&&!equal(req.headers.get('authorization'),'Bearer '+(operator||''))) return reply(401,'unauthorized');
    if(admin&&(!operator||operator.length<32)) return reply(503,'disabled');
    if(Number(req.headers.get('content-length'))>1048576) return reply(413,'too large');
    let raw,p;
    try{
      const chunks=[];let size=0;
      if(req.body) for await(const part of req.body){
        if((size+=part.length)>1048576) return reply(413,'too large');
        chunks.push(part);
      }
      raw=Buffer.concat(chunks);
      p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
      if(!p||typeof p!=='object'||Array.isArray(p)) throw Error();
    }catch{return reply(400,'invalid body')}
    if(!admin&&p.verify===true&&Object.keys(p).length===1) return reply(200,'verified');
    if(!token) return reply(503,'disabled');
    if(!admin&&!verified(req.headers,raw,token)) return reply(401,'unauthorized');
    let stage='storage';
    try{
      const {revision,state:s}=await read();
      if(action==='report') return Response.json({revision,days:Object.keys(s.dates||{}).length,
        registered:!!s.registered,seeded:!!s.seeded,alerts:s.alerts,lastEcho:s.lastEcho,pending:!!s.pending});
      if(action==='register'){
        if(s.registered||p.confirm!==listing_id) return reply(409,'registration guard');
        stage='integration';
        await post('integration',{integration:{sync_url:origin+'/sync',calendar_trigger_url:origin+'/calendar-trigger',
          hook_url:origin+'/hook',features:{min_stay:true,delta_only:false},regenerate_token:false}});
        s.registered=true;
      }else if(action==='seed'){
        if(!s.registered||s.seeded||p.confirm!==listing_id||!email||email!==p.email) return reply(409,'seed guard');
        if(!s.start){
          Object.assign(s,fixture(new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date())));
          if(!await save(revision,s)) return reply(409,'retry');
          return reply(202,'fixture saved, repeat seed to import');
        }
        stage='listings';
        await post(stage,{listings:[{listing_id,user_token:email,name:'FAP Synthetic Test Cabin - Do Not Book',
          status:'available',location:{latitude:34.5,longitude:-93.05,city:'Hot Springs',country:'USA'},number_of_bedrooms:2}]},[listing_id]);
        stage='calendar';
        await echo(Object.values(s.dates));
        const data=reservations(s.start);
        stage='reservations';
        await post(stage,{reservations:[{listing_id,data}]},data.map(r=>r.reservation_id));
        s.seeded=true;
      }else{
        if(!s.seeded) return reply(409,'unseeded');
        const id=hash(req.headers.get('x-pl-requestid')), digest=hash(action+':'+hash(raw));
        if(s.seen[id]) return s.seen[id]===digest?reply(200,'duplicate'):reply(409,'conflict');
        if(action==='hook'){
          const groups=Object.values(p);
          if(!groups.length||!groups.every(g=>Array.isArray(g)&&g.length&&g.every(v=>v===listing_id))) return reply(422,'unknown listing');
          s.alerts++;s.lastAlert=Object.keys(p);
        }else{
          if(p.listing_id!==listing_id) return reply(404,'unknown listing');
          if(s.pending && s.pending!==digest) return reply(503,'previous echo pending');
          let data;
          if(action==='sync'){
            if(!Array.isArray(p.data)||!p.data.length||p.data.length>400||p.currency&&p.currency!=='USD') return reply(422,'invalid batch');
            const used=new Set();
            for(const d of p.data){
              if(typeof d?.date!=='string'||!Object.hasOwn(s.dates,d.date)||used.has(d.date)||
                !Number.isFinite(d.price)||d.price<=0||d.price>100000||Math.abs(d.price*100-Math.round(d.price*100))>1e-6||
                !Number.isInteger(d.min_stay)||d.min_stay<1||d.min_stay>365) return reply(422,'invalid day');
              used.add(d.date);
              Object.assign(s.dates[d.date],{price:d.price,min_stay:d.min_stay});
            }
            data=[...used].sort().map(date=>s.dates[date]);
          }else{
            const {start_date:a,end_date:b}=p;
            if(!Object.hasOwn(s.dates,a)||!Object.hasOwn(s.dates,b)||a>b) return reply(422,'invalid range');
            data=Object.values(s.dates).filter(d=>d.date>=a&&d.date<=b);
          }
          s.pending=digest;
          if(!await save(revision,s)) return reply(503,'retry');
          stage='calendar echo';
          await echo(data);
          s.pending=null;s.lastEcho=new Date().toISOString();
          s.seen[id]=digest;
          return await save(revision+1,s)?reply(200,'echoed'):reply(503,'retry');
        }
        s.seen[id]=digest;
      }
      return await save(revision,s)?reply(200,'saved'):reply(503,'retry');
    }catch{return reply(503,stage+' failed')}
  };
}
if(typeof Deno!=='undefined'&&import.meta.main){
  const env=k=>Deno.env.get(k);
  const url=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY');
  const headers={apikey:key,authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'};
  async function db(query,method,body){
    const r=await fetch(url+'/rest/v1/pricelabs_sandbox?id=eq.1'+query,{headers,method,body:JSON.stringify(body)});
    if(!r.ok) throw Error('storage');
    return (await r.json())[0];
  }
  Deno.serve(handler({token:env('PRICELABS_INTEGRATION_TOKEN'),operator:env('PRICELABS_TEST_OPERATOR')||key,
    email:env('PRICELABS_DEV_EMAIL'),origin:url+'/functions/v1/fap-pricelabs-test',
    read:()=>db('','GET'),save:async(rev,state)=>!!await db('&revision=eq.'+rev,'PATCH',{revision:rev+1,state})}));
}
