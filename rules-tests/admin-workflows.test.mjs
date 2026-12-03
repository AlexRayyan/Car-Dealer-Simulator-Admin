import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {draftApi} from '../worker/drafts.mjs';
import {readPlayers,countPlayers,playerSnapshot} from '../worker/players.mjs';

const project='demo-cds-rules';
const origin='http://127.0.0.1:8080';
const root='projects/'+project+'/databases/(default)/documents';
const base=origin+'/v1/'+root;
const prod='car-dealer-simulator-3aa57';
const email='smoke-player@example.invalid';
const env={ADMIN_DRAFTS_ENABLED:'true',FIREBASE_DRAFT_WRITER_JSON:'emulator-only'};
const actor={uid:'synthetic-admin'};
const json=(v,s=200)=>Response.json(v,{status:s});
const owner={Authorization:'Bearer owner','Content-Type':'application/json'};
const saved={money:500,currentEnergy:25,playerLevel:3};
const saved2={money:700,currentEnergy:50,playerLevel:4};
const now=Math.floor(Date.now()/1000);
const readToken=async()=> 'owner';
// Only the loopback emulator is reachable from this test transport.
// Production URLs and document references are rewritten before sending.
async function emulatorFetch(input,init={}){
 const url=new URL(String(input));
 assert.equal(url.origin,'https://firestore.googleapis.com');
 assert.ok(url.pathname.startsWith('/v1/projects/'+prod+'/databases/(default)/documents'));
 url.hostname='127.0.0.1';url.port='8080';url.protocol='http:';
 url.pathname=url.pathname.replace('/projects/'+prod+'/','/projects/'+project+'/');
 assert.equal(url.origin,origin);
 let body=init.body;
 if(body){const obj=JSON.parse(body);for(const w of obj.writes||[]){assert.ok(w.update.name.startsWith('projects/'+prod+'/databases/(default)/documents/cdsAdminDrafts/'));assert.equal(w.currentDocument.exists,false);w.update.name=w.update.name.replace('projects/'+prod+'/','projects/'+project+'/');}body=JSON.stringify(obj);}
 const result=await fetch(url,{...init,body});
 if(!result.ok)console.error('Emulator response',url.pathname,url.search,result.status,await result.clone().text());
 return result;
}
const deps={readToken,writeToken:readToken,fetcher:emulatorFetch};
const records=[];
async function submit(payload,extra={},expected=201){const r=await draftApi(new Request('https://example.invalid/api/drafts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:randomUUID(),payload,...extra})}),env,actor,json,deps);const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));if(expected===201){assert.equal(d.delivery,false);records.push(d.id);}return d;}
async function history(){const r=await draftApi(new Request('https://example.invalid/api/drafts'),env,actor,json,deps);assert.equal(r.status,200);return (await r.json()).records;}
async function seed(id,save,login){const r=await fetch(base+'/usersData/'+encodeURIComponent(id),{method:'PATCH',headers:owner,body:JSON.stringify({fields:{userName:{stringValue:'Synthetic'},saveJson:{stringValue:JSON.stringify(save)},lastLoginUtc:{integerValue:String(login)}}})});assert.ok(r.ok,await r.text());}
async function clear(){const r=await fetch(origin+'/emulator/v1/projects/'+project+'/databases/(default)/documents',{method:'DELETE'});assert.ok(r.ok);}
before(async()=>{assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^(127\.0\.0\.1|localhost):8080$/);await clear();await seed(email,saved,now);await seed('synthetic-legacy',saved2,now-8*86400);});
after(async()=>{if(/^(127\.0\.0\.1|localhost):8080$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))await clear();});
const reward={type:'reward',title:'Synthetic global reward',target:'all',resource:'cash',amount:100,inform:true,message:'Emulator only'};
test('global cash reward persists without delivery',async()=>{await submit(reward);const row=(await history()).find(r=>r.payload.title===reward.title);assert.equal(row.payload.amount,100);assert.equal(row.payload.target,'all');assert.equal(row.status,'draft');});
test('individual energy reward persists for exact player',async()=>{const title='Synthetic individual reward';await submit({...reward,title,target:email,resource:'energy',amount:10});const row=(await history()).find(r=>r.payload.title===title);assert.equal(row.payload.target,email);assert.equal(row.payload.resource,'energy');assert.equal(row.payload.amount,10);});
test('announcement persists with no resource or balance change',async()=>{const title='Synthetic announcement';await submit({type:'announcement',title,target:'all',inform:true,message:'Emulator verification'});const row=(await history()).find(r=>r.payload.title===title);assert.equal(row.payload.amount,null);assert.equal(row.payload.resource,null);assert.equal(row.payload.message,'Emulator verification');});
const adj={type:'adjustment',title:'Synthetic cash adjustment',target:email,resource:'cash',amount:100,direction:'add',reason:'Emulator test',inform:false,message:''};
test('cash adjustment persists as a positive draft only',async()=>{await submit(adj);const row=(await history()).find(r=>r.payload.title===adj.title);assert.equal(row.payload.amount,100);assert.equal(row.payload.direction,'add');assert.equal(row.payload.reason,'Emulator test');});
test('energy adjustment persists as a positive draft only',async()=>{const title='Synthetic energy adjustment';await submit({...adj,title,resource:'energy',amount:10});const row=(await history()).find(r=>r.payload.title===title);assert.equal(row.payload.amount,10);assert.equal(row.payload.resource,'energy');});
test('audit includes every operation, timestamp, actor, revision and cancellation',async()=>{const initial=(await history());assert.equal(initial.length,5);for(const r of initial){assert.ok(records.includes(r.id));assert.equal(r.actor,actor.uid);assert.ok(Number.isFinite(Date.parse(r.createdAt)));assert.equal(r.action,'create');}
 const global=initial.find(r=>r.payload.title===reward.title);
 const edited=await submit({...global.payload,amount:200},{parentId:global.id,action:'edit'});
 const ready=await submit({...global.payload,amount:200},{parentId:edited.id,action:'ready'});
 const inactive=await submit({...global.payload,amount:200},{parentId:ready.id,action:'deactivate'});
 const cancelled=await submit({...global.payload,amount:200},{parentId:inactive.id,action:'cancel'});
 const rows=await history();assert.equal(rows.length,9);assert.equal(rows.find(r=>r.id===cancelled.id).status,'cancelled');assert.equal(rows.find(r=>r.id===global.id).payload.amount,100);
});
test('dashboard aggregation and snapshot match seeded records; no player saves modified',async()=>{const count=await countPlayers({},deps);assert.equal(count.total,2);const summary=await playerSnapshot({},deps);assert.deepEqual(summary,{records:2,complete:true,readable:2,cash:1200,cashKnown:2,energy:75,energyKnown:2,recentLogin:1,loginKnown:2});
 const r=await readPlayers(new URL('https://example.invalid/api/players?id='+encodeURIComponent(email)),{},deps);assert.equal(r.players[0].money,500);assert.equal(r.players[0].currentEnergy,25);for(const [id,data] of [[email,saved],['synthetic-legacy',saved2]]){const raw=await fetch(base+'/usersData/'+encodeURIComponent(id),{headers:owner});assert.equal(raw.status,200);assert.deepEqual(JSON.parse((await raw.json()).fields.saveJson.stringValue),data);}
});
test('invalid adjustment amounts or global adjustment targets cannot create records',async()=>{const n=(await history()).length;await submit({...adj,amount:-1},{},400);await submit({...adj,target:'all'},{},400);await submit({...adj,amount:1.5},{},400);assert.equal((await history()).length,n);});
