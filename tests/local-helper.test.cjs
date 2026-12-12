const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const root=path.resolve(__dirname,'..');
const ts=(()=>{try{return require('typescript')}catch{return require(path.join(cp.execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'typescript'))}})();
const files=['lib/calendar/rental-configurations.ts','components/RentalConfigurationsPanel.tsx','app/host/properties/configuration-actions.ts'];
const compiled={};
for(const file of files){const result=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});assert.equal(result.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error).length,0,file);compiled[file]=result.outputText;}
console.log('PASS: 3 new TypeScript/TSX files transpile without syntax errors');
const exportsObject={};new Function('exports','require',compiled[files[0]])(exportsObject,require);
const {configurationMembers,missingConfigurationRelation,missingConfigurationFunction}=exportsObject;
function client({responses=[],probe={data:{ready:true},error:null}}={}){let n=0;let seen=[];let probes=0;return {seen,get probes(){return probes},from(table){assert.equal(table,'rental_configuration_members');return {select(){return this},in(_,ids){seen.push(ids);return this},limit(){return Promise.resolve(responses[n++]??{data:[],error:null})}}},rpc(name,args){probes++;assert.equal(name,'service_resnexus_unit_calendar_state');assert.ok(args.target_unit_id);return Promise.resolve(probe)}}}
test('identifies exact missing schema codes only',()=>{assert.ok(missingConfigurationRelation({code:'PGRST205'}));assert.ok(missingConfigurationRelation({code:'42P01'}));assert.ok(missingConfigurationFunction({code:'42883'}));assert.ok(missingConfigurationFunction({code:'PGRST202'}));assert.equal(missingConfigurationFunction({code:'42501'}),false);assert.equal(missingConfigurationRelation({code:'500'}),false)});
test('membership success, linked and unlinked',async()=>{let c=client({responses:[{data:[{unit_id:'b'}],error:null}]});let r=await configurationMembers(c,['a','b']);assert.equal(r.absent,false);assert.deepEqual([...r.linked],['b']);assert.equal(c.probes,0)});
test('legacy schema absent, existing RPC verifies old version',async()=>{let c=client({responses:[{error:{code:'PGRST205'}}]});let r=await configurationMembers(c,['a']);assert.equal(r.absent,true);assert.equal(c.probes,1)});
test('stale schema cache after migration cannot trigger unsafe fallback',async()=>{let c=client({responses:[{error:{code:'PGRST205'}}],probe:{data:{ready:true,configuration_schema:2},error:null}});await assert.rejects(configurationMembers(c,['a']),/legacy calendar mode/)});
test('unavailable legacy probe fails closed',async()=>{let c=client({responses:[{error:{code:'42P01'}}],probe:{error:{code:'500'}}});await assert.rejects(configurationMembers(c,['a']),/legacy calendar mode/)});
test('permission or network-shaped error does not imply unlinked',async()=>{let c=client({responses:[{error:{code:'42501'}}]});await assert.rejects(configurationMembers(c,['a']),/verify linked calendar/);assert.equal(c.probes,0)});
test('chunks input, deduplicates IDs, preserves memberships',async()=>{let ids=Array.from({length:205},(_,i)=>String(i));let c=client({responses:[{data:[{unit_id:'2'}],error:null},{data:[{unit_id:'123'}],error:null},{data:[{unit_id:'204'}],error:null}]});let r=await configurationMembers(c,[...ids,'2']);assert.deepEqual(c.seen.map(a=>a.length),[100,100,5]);assert.deepEqual([...r.linked],['2','123','204'])});
test('error after first successful chunk fails closed',async()=>{let ids=Array.from({length:101},(_,i)=>String(i));let c=client({responses:[{data:[],error:null},{error:{code:'PGRST205'}}]});await assert.rejects(configurationMembers(c,ids),/verify linked calendar/);assert.equal(c.probes,0)});
test('missing schema probe can use separate privileged server client',async()=>{let scoped=client({responses:[{error:{code:'PGRST205'}}]});let admin=client();let r=await configurationMembers(scoped,['a'],admin);assert.equal(r.absent,true);assert.equal(scoped.probes,0);assert.equal(admin.probes,1)});
