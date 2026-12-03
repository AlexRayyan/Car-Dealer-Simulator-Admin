import {SignJWT,importPKCS8} from 'jose';
const project='car-dealer-simulator-3aa57';
let cached;
export async function accessToken(env){
 if(cached&&cached.expires>Date.now()+60000)return cached.token;
 const c=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
 if(c.project_id!==project||c.client_email!=='cds-admin-reader@'+project+'.iam.gserviceaccount.com')throw Error('Invalid configuration');
 const key=await importPKCS8(c.private_key,'RS256');
 const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/datastore'}).setProtectedHeader({alg:'RS256'}).setIssuer(c.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('5m').sign(key);
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
 if(!r.ok)throw Error('Token unavailable');
 const data=await r.json();cached={token:data.access_token,expires:Date.now()+Number(data.expires_in)*1000};return cached.token;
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
export async function readPlayers(url,env,deps={readToken:accessToken,fetcher:fetch}){
 const token=await deps.readToken(env);
 const base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/usersData';
 const email=(url.searchParams.get('id')||url.searchParams.get('email'))?.trim();
 const cursor=url.searchParams.get('cursor');
 if(email&&(!/^[^\s/]+$/.test(email)||email.length>254||email==='.'||email==='..'||/^__.*__$/.test(email)))return {players:[],nextCursor:null};
 const target=new URL(email?base+'/'+encodeURIComponent(email):base);
 if(!email){target.searchParams.set('pageSize','20');if(cursor)target.searchParams.set('pageToken',cursor);}
 const r=await deps.fetcher(target,{headers:{Authorization:'Bearer '+token}});
 if(email&&r.status===404)return {players:[],nextCursor:null};
 if(!r.ok)throw Error('Read failed');
 const data=await r.json();
 return {players:(email?[data]:data.documents||[]).map(summarize),nextCursor:email?null:data.nextPageToken||null};
}

export async function countPlayers(env,deps={readToken:accessToken,fetcher:fetch}){
 const token=await deps.readToken(env);
 const r=await deps.fetcher('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents:runAggregationQuery',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({structuredAggregationQuery:{structuredQuery:{from:[{collectionId:'usersData'}]},aggregations:[{alias:'total',count:{}}]}})});
 if(!r.ok)throw Error('Count unavailable');
 const data=await r.json();const value=data.find(x=>x.result?.aggregateFields?.total)?.result.aggregateFields.total.integerValue;const total=Number(value);if(!Number.isSafeInteger(total)||total<0)throw Error('Invalid count');return {total};
}

export function snapshotStats(players,complete,now=Math.floor(Date.now()/1000)){
 const sum=(field)=>players.reduce((a,p)=>a+(Number.isSafeInteger(p[field])&&p[field]>=0?p[field]:0),0);
 const known=field=>players.filter(p=>Number.isSafeInteger(p[field])&&p[field]>=0).length;
 return {records:players.length,complete,readable:players.filter(p=>p.saveReadable).length,cash:sum('money'),cashKnown:known('money'),energy:sum('currentEnergy'),energyKnown:known('currentEnergy'),recentLogin:players.filter(p=>Number.isSafeInteger(p.lastLoginUtc)&&p.lastLoginUtc>=now-604800&&p.lastLoginUtc<=now).length,loginKnown:players.filter(p=>Number.isSafeInteger(p.lastLoginUtc)).length};
}
export async function playerSnapshot(env,deps={readToken:accessToken,fetcher:fetch}){
 const all=[];let cursor=null;
 for(let i=0;i<5;i++){const url=new URL('https://internal.invalid/api/players');if(cursor)url.searchParams.set('cursor',cursor);const page=await readPlayers(url,env,deps);all.push(...page.players);cursor=page.nextCursor;if(!cursor)break;}
 return snapshotStats(all,!cursor);
}
