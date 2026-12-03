import {SignJWT,importPKCS8} from 'jose';
const project='car-dealer-simulator-3aa57';
let cached;
// Cloudflare's native fetch must not be invoked as a method of a dependency object.
export const workerFetch=(input,init)=>globalThis.fetch(input,init);
export class PlayerReadError extends Error {constructor(code){super(code);this.code=code;}}
export function playerErrorCode(error){return error instanceof PlayerReadError?error.code:'READ_FAILED';}
function upstreamError(status){return new PlayerReadError(status===401?'READER_TOKEN_REJECTED':status===403?'READER_PERMISSION_DENIED':status===429?'FIRESTORE_RATE_LIMITED':status>=500?'FIRESTORE_UNAVAILABLE':'FIRESTORE_REQUEST_REJECTED');}
export function clearReaderToken(){cached=undefined;}
export async function accessToken(env){
 if(cached&&cached.expires>Date.now()+60000)return cached.token;
 let c,key;try{c=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);if(c.project_id!==project||c.client_email!=='cds-admin-reader@'+project+'.iam.gserviceaccount.com')throw Error();key=await importPKCS8(c.private_key,'RS256');}catch{throw new PlayerReadError('READER_CONFIG_INVALID');}
 const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/datastore'}).setProtectedHeader({alg:'RS256'}).setIssuer(c.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('5m').sign(key);
 let r;try{r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});}catch{throw new PlayerReadError('READER_AUTH_UNAVAILABLE');}
 if(!r.ok){const data=await r.json().catch(()=>null);throw new PlayerReadError(data?.error==='invalid_grant'||data?.error==='invalid_client'||data?.error==='unauthorized_client'?'READER_KEY_REJECTED':r.status===429||r.status>=500?'READER_AUTH_UNAVAILABLE':'READER_AUTH_FAILED');}
 const data=await r.json();if(typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(Number(data.expires_in)))throw new PlayerReadError('READER_AUTH_FAILED');
 cached={token:data.access_token,expires:Date.now()+Number(data.expires_in)*1000};return cached.token;
}
export function summarize(doc){
 const id=doc.name.split('/').pop();
 const email=id.includes('@')?id:null;
 const fields=doc.fields||{};
 const str=k=>typeof fields[k]?.stringValue==='string'&&fields[k].stringValue.trim()?fields[k].stringValue.trim():null;
 const timestamp=k=>{const n=Number(fields[k]?.integerValue??fields[k]?.doubleValue);return Number.isSafeInteger(n)&&n>0&&n<253402300800?n:null;};
 let s;try{s=JSON.parse(doc.fields?.saveJson?.stringValue||'null');}catch{s=null;}
 const number=k=>typeof s?.[k]==='number'&&Number.isFinite(s[k])?s[k]:null;
 return {id,email,userName:str('userName')||(typeof s?.userName==='string'&&s.userName.trim()?s.userName.trim():null),lastCloudSaveUtc:timestamp('lastCloudSaveUtc'),lastLoginUtc:timestamp('lastLoginUtc'),appVersion:str('appVersion'),inventoryCount:Array.isArray(s?.parkingSlots)?s.parkingSlots.filter(x=>x?.hasCar&&x.carData).length:null,deliveryCount:Array.isArray(s?.activeDeliveries)?s.activeDeliveries.length:null,money:number('money'),currentEnergy:number('currentEnergy'),playerLevel:number('playerLevel'),currentXP:number('currentXP'),currentDay:number('currentDay'),saveReadable:!!s&&typeof s==='object'&&!Array.isArray(s)};
}
async function readerFetch(target,env,deps,options={}){
 const {fetcher}=deps;
 const send=async()=>{const token=await deps.readToken(env);try{return await fetcher(target instanceof URL?target.href:target,{...options,headers:{...options.headers,Authorization:'Bearer '+token}});}catch(e){throw new PlayerReadError(e instanceof TypeError&&/illegal invocation|incorrect this reference/i.test(e.message)?'READER_RUNTIME_ERROR':'FIRESTORE_NETWORK_ERROR');}};
 const response=await send();
 // Retry only an explicitly rejected access token; never repeat quota or permission failures.
 if(response.status===401){const invalidate=deps.invalidateToken||(deps.readToken===accessToken?clearReaderToken:null);if(invalidate){invalidate();return send();}}
 return response;
}
export async function readPlayers(url,env,deps={readToken:accessToken,fetcher:workerFetch}){
 const base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/usersData';
 const email=(url.searchParams.get('id')||url.searchParams.get('email'))?.trim();
 const cursor=url.searchParams.get('cursor');
 if(email&&(!/^[^\s/]+$/.test(email)||email.length>254||email==='.'||email==='..'||/^__.*__$/.test(email)))return {players:[],nextCursor:null};
 const target=new URL(email?base+'/'+encodeURIComponent(email):base);
 if(!email){target.searchParams.set('pageSize','20');if(cursor)target.searchParams.set('pageToken',cursor);}
 const r=await readerFetch(target,env,deps);
 if(email&&r.status===404)return {players:[],nextCursor:null};
 if(!r.ok)throw upstreamError(r.status);
 const data=await r.json();
 return {players:(email?[data]:data.documents||[]).map(summarize),nextCursor:email?null:data.nextPageToken||null};
}

export async function countPlayers(env,deps={readToken:accessToken,fetcher:workerFetch}){
 const r=await readerFetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents:runAggregationQuery',env,deps,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({structuredAggregationQuery:{structuredQuery:{from:[{collectionId:'usersData'}]},aggregations:[{alias:'total',count:{}}]}})});
 if(!r.ok)throw upstreamError(r.status);
 const data=await r.json();const value=data.find(x=>x.result?.aggregateFields?.total)?.result.aggregateFields.total.integerValue;const total=Number(value);if(!Number.isSafeInteger(total)||total<0)throw Error('Invalid count');return {total};
}

export function snapshotStats(players,complete,now=Math.floor(Date.now()/1000)){
 const sum=(field)=>players.reduce((a,p)=>a+(Number.isSafeInteger(p[field])&&p[field]>=0?p[field]:0),0);
 const known=field=>players.filter(p=>Number.isSafeInteger(p[field])&&p[field]>=0).length;
 return {records:players.length,complete,readable:players.filter(p=>p.saveReadable).length,cash:sum('money'),cashKnown:known('money'),energy:sum('currentEnergy'),energyKnown:known('currentEnergy'),recentLogin:players.filter(p=>Number.isSafeInteger(p.lastLoginUtc)&&p.lastLoginUtc>=now-604800&&p.lastLoginUtc<=now).length,loginKnown:players.filter(p=>Number.isSafeInteger(p.lastLoginUtc)).length};
}
export async function playerSnapshot(env,deps={readToken:accessToken,fetcher:workerFetch}){
 const all=[];let cursor=null;
 for(let i=0;i<5;i++){const url=new URL('https://internal.invalid/api/players');if(cursor)url.searchParams.set('cursor',cursor);const page=await readPlayers(url,env,deps);all.push(...page.players);cursor=page.nextCursor;if(!cursor)break;}
 return snapshotStats(all,!cursor);
}
