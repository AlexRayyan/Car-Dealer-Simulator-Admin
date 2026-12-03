import {SignJWT,importPKCS8} from 'jose';
const project='car-dealer-simulator-3aa57';
let cached;
async function accessToken(env){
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
 const email=decodeURIComponent(doc.name.split('/').pop());
 let s;try{s=JSON.parse(doc.fields?.saveJson?.stringValue||'null');}catch{s=null;}
 const number=k=>typeof s?.[k]==='number'&&Number.isFinite(s[k])?s[k]:null;
 return {email,userName:typeof s?.userName==='string'?s.userName:null,money:number('money'),currentEnergy:number('currentEnergy'),playerLevel:number('playerLevel'),currentXP:number('currentXP'),currentDay:number('currentDay'),saveReadable:!!s&&typeof s==='object'};
}
export async function readPlayers(url,env){
 const token=await accessToken(env);
 const base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/usersData';
 const email=url.searchParams.get('email')?.trim();
 const cursor=url.searchParams.get('cursor');
 if(email&&(!/^[^\s/@]+@[^\s/@]+$/.test(email)||email.length>254))return {players:[],nextCursor:null};
 const target=new URL(email?base+'/'+encodeURIComponent(email):base);
 if(!email){target.searchParams.set('pageSize','20');if(cursor)target.searchParams.set('pageToken',cursor);}
 const r=await fetch(target,{headers:{Authorization:'Bearer '+token}});
 if(email&&r.status===404)return {players:[],nextCursor:null};
 if(!r.ok)throw Error('Read failed');
 const data=await r.json();
 return {players:(email?[data]:data.documents||[]).map(summarize),nextCursor:email?null:data.nextPageToken||null};
}
