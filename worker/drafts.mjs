import {SignJWT,importPKCS8} from 'jose';
import {accessToken} from './players.mjs';
const project='car-dealer-simulator-3aa57', root='projects/'+project+'/databases/(default)',base='https://firestore.googleapis.com/v1/'+root+'/documents',collection='cdsAdminDrafts';
const enabled=env=>env.ADMIN_DRAFTS_ENABLED==='true'&&!!env.FIREBASE_DRAFT_WRITER_JSON;
const validId=id=>typeof id==='string'&&(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)||/^(rev|voucher)_[a-f0-9]{64}$/.test(id));
const email=v=>typeof v==='string'&&v.length<=254&&/^[^\s/@]+@[^\s/@]+$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
export function validateDraft(x,allowExpired=false){
 if(!x||!['adjustment','voucher','reward','announcement'].includes(x.type)||!str(x.title,100)||!(x.target==='all'||email(x.target))||typeof x.inform!=='boolean')throw Error('Invalid draft');
 if(x.type==='adjustment'&&(!email(x.target)||!['add','deduct'].includes(x.direction)||!str(x.reason,250)))throw Error('Invalid adjustment');
 if(x.type!=='announcement'&&(!['cash','energy'].includes(x.resource)||!Number.isSafeInteger(x.amount)||x.amount<1||x.amount>2147483647))throw Error('Invalid amount');
 if((x.inform||x.type==='announcement')&&!str(x.message,500))throw Error('Message required');
 if(x.type==='voucher'&&(!/^[A-Z0-9_-]{3,40}$/.test(x.title)||!Number.isSafeInteger(x.limit)||!Number.isSafeInteger(x.perPlayer)||x.perPlayer<1||x.limit<x.perPlayer||x.limit>2147483647))throw Error('Invalid voucher limits or code');
 if(x.expiry&&(!/^\d{4}-\d{2}-\d{2}$/.test(x.expiry)||!Number.isFinite(Date.parse(x.expiry+'T23:59:59Z'))||(!allowExpired&&Date.parse(x.expiry+'T23:59:59Z')<=Date.now())))throw Error('Invalid expiry');
 return {type:x.type,title:x.title.trim(),target:x.target,resource:x.type==='announcement'?null:x.resource,amount:x.type==='announcement'?null:x.amount,direction:x.type==='adjustment'?x.direction:'add',reason:x.type==='adjustment'?x.reason.trim():'',inform:x.type==='announcement'||x.inform,message:x.inform||x.type==='announcement'?x.message.trim():'',expiry:x.expiry||null,limit:x.type==='voucher'?x.limit:null,perPlayer:x.type==='voucher'?x.perPlayer:null};
}
let cached;
export async function draftWriterToken(env){
 if(cached&&cached.expires>Date.now()+60000)return cached.token;
 const c=JSON.parse(env.FIREBASE_DRAFT_WRITER_JSON);
 if(c.project_id!==project||c.client_email!=='cds-admin-draft-writer@'+project+'.iam.gserviceaccount.com')throw Error('Writer mismatch');
 const key=await importPKCS8(c.private_key,'RS256');
 const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/datastore'}).setProtectedHeader({alg:'RS256'}).setIssuer(c.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('5m').sign(key);
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});if(!r.ok)throw Error('Writer token failed');const d=await r.json();cached={token:d.access_token,expires:Date.now()+Number(d.expires_in)*1000};return cached.token;
}
export function draftWrite(id,actor,payload,projectId=project){return {writes:[{update:{name:'projects/'+projectId+'/databases/(default)/documents/'+collection+'/'+id,fields:{actor:{stringValue:actor},payload:{stringValue:JSON.stringify(payload)},status:{stringValue:'draft'}}},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]}]};}
export function allowedTransition(status,action){
 return (status==='draft'&&['edit','ready','cancel'].includes(action))||(status==='ready'&&['edit','deactivate','cancel'].includes(action));
}
async function hashId(prefix,value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return prefix+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
export const revisionId=parentId=>hashId('rev_',parentId);
export const voucherId=code=>hashId('voucher_',code.trim().toUpperCase());
export function revisionWrite(id,actor,payload,parent,action,requestId){
 const status=action==='ready'?'ready':action==='cancel'?'cancelled':'draft';
 const doc=draftWrite(id,actor,payload);
 Object.assign(doc.writes[0].update.fields,{status:{stringValue:status},action:{stringValue:action},parentId:{stringValue:parent.id},rootId:{stringValue:parent.rootId||parent.id},requestId:{stringValue:requestId}});
 return doc;
}
export function unpack(x){const f=x.fields;return {id:x.name.split('/').pop(),actor:f.actor.stringValue,payload:JSON.parse(f.payload.stringValue),createdAt:f.createdAt?.timestampValue,status:f.status?.stringValue||'draft',action:f.action?.stringValue||'create',parentId:f.parentId?.stringValue||null,rootId:f.rootId?.stringValue||x.name.split('/').pop()};}
export async function draftApi(request,env,identity,json,deps={readToken:accessToken,writeToken:draftWriterToken,fetcher:fetch}){
 const {readToken,writeToken,fetcher}=deps;
 const url=new URL(request.url);
 if(url.pathname.endsWith('/status')&&request.method==='GET')return json({enabled:enabled(env),delivery:false});
 try{
 if(url.pathname==='/api/drafts'&&request.method==='GET'){
 const token=await readToken(env);const target=new URL(base+'/'+collection);target.searchParams.set('pageSize','20');target.searchParams.set('orderBy','createdAt desc');const cursor=url.searchParams.get('cursor');if(cursor)target.searchParams.set('pageToken',cursor);
 const r=await fetcher(target.href.replace(/\+/g,'%20'),{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('List failed');const d=await r.json();
 return json({records:(d.documents||[]).map(unpack),nextCursor:d.nextPageToken||null});
 }
 if(url.pathname==='/api/drafts'&&request.method==='POST'){
 if(!enabled(env))return json({error:'Draft storage is disabled'},503);
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'JSON required'},415);
 const raw=await request.text();if(raw.length>8000)return json({error:'Request too large'},413);
 let x,payload;try{x=JSON.parse(raw);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x.id))throw Error();payload=validateDraft(x.payload,!!x.parentId&&['cancel','deactivate'].includes(x.action));}catch{return json({error:'Invalid draft fields'},400);}
 if(x.parentId!==undefined){
 if(!validId(x.parentId)||!['edit','ready','deactivate','cancel'].includes(x.action))return json({error:'Invalid revision'},400);
 const reader=await readToken(env);
 const get=async id=>fetcher(base+'/'+collection+'/'+id,{headers:{Authorization:'Bearer '+reader}});
 const prior=await get(x.parentId);if(prior.status===404)return json({error:'Record not found'},404);if(!prior.ok)throw Error('Read failed');
 const parent=unpack(await prior.json());
 if(parent.payload.type==='voucher'&&parent.payload.title!==payload.title)return json({error:'Voucher codes cannot be changed. Create a new code instead.'},409);
 if(!allowedTransition(parent.status,x.action)||parent.payload.type!==payload.type)return json({error:'Invalid transition'},409);
 if(x.action!=='edit'&&JSON.stringify(parent.payload)!==JSON.stringify(payload))return json({error:'Only editing can change fields'},400);
 const id=await revisionId(parent.id),write=revisionWrite(id,identity.uid,payload,parent,x.action,x.id);
 const existing=await get(id);if(existing.ok){const d=await existing.json();if(d.fields.actor.stringValue===identity.uid&&d.fields.requestId?.stringValue===x.id&&d.fields.payload.stringValue===JSON.stringify(payload)&&d.fields.action.stringValue===x.action)return json({id,status:d.fields.status.stringValue,delivery:false});return json({error:'Record has a newer revision. Refresh history.'},409);}if(existing.status!==404)throw Error('Read failed');
 const token=await writeToken(env);const r=await fetcher(base+':commit',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(write)});
 if(!r.ok){const check=await get(id);if(check.ok){const d=await check.json();if(d.fields.actor.stringValue===identity.uid&&d.fields.requestId?.stringValue===x.id&&d.fields.payload.stringValue===JSON.stringify(payload)&&d.fields.action.stringValue===x.action)return json({id,status:d.fields.status.stringValue,delivery:false});return json({error:'Record has a newer revision. Refresh history.'},409);}throw Error('Revision failed');}
 return json({id,status:write.writes[0].update.fields.status.stringValue,delivery:false},201);
 }
 const id=payload.type==='voucher'?await voucherId(payload.title):x.id;
 const write=draftWrite(id,identity.uid,payload);write.writes[0].update.fields.requestId={stringValue:x.id};
 const token=await writeToken(env);const r=await fetcher(base+':commit',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(write)});
 if(!r.ok){
 const reader=await readToken(env);const old=await fetcher(base+'/'+collection+'/'+id,{headers:{Authorization:'Bearer '+reader}});if(old.ok){const d=await old.json();if(d.fields.actor.stringValue===identity.uid&&d.fields.payload.stringValue===JSON.stringify(payload)&&d.fields.requestId?.stringValue===x.id)return json({id,status:'draft',delivery:false});return json({error:payload.type==='voucher'?'Voucher code already reserved. Choose a different code.':'Draft ID conflict'},409);}throw Error('Create failed');
 }
 return json({id,status:'draft',delivery:false},201);
 }
 return json({error:'Method not allowed'},405);
 }catch{return json({error:'Draft storage unavailable'},503);}
}
