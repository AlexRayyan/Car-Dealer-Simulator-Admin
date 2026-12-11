import {remoteConfigApi} from './remote-config.mjs';
import {draftApi,unpack} from './drafts.mjs';
import {configurationBindings,sandboxAuditAccessToken,sandboxProject} from './remote-config-firebase.mjs';
import {workerFetch} from './players.mjs';
import {readPlayers,countPlayers,playerSnapshot,playerErrorCode} from './players.mjs';
import {createRemoteJWKSet,jwtVerify} from 'jose';
const project='car-dealer-simulator-3aa57';
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function authorize(request,verify=jwtVerify){
 const token=request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token)return {status:401};
 try{
 const {payload:p}=await verify(token,keys,{algorithms:['RS256'],issuer:'https://securetoken.google.com/'+project,audience:project,requiredClaims:['exp','iat','sub','auth_time']});
 const now=Math.floor(Date.now()/1000);
 if(typeof p.sub!=='string'||!p.sub||p.sub.length>128||typeof p.iat!=='number'||p.iat>now||typeof p.auth_time!=='number'||p.auth_time>now)return {status:401};
 if(p.email_verified!==true||p.email?.toLowerCase()!=='sayyedrayyan7@gmail.com'||p.firebase?.sign_in_provider!=='google.com')return {status:403};
 return {status:200,uid:p.sub};
 }catch{return {status:401};}
}
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/api/'))return env.ASSETS.fetch(request);
 const identity=await authorize(request);
 if(identity.status!==200)return json({error:identity.status===401?'Unauthorized':'Forbidden'},identity.status);
 if(path==='/api/session'&&request.method==='GET')return json({authorized:true,liveData:!!env.FIREBASE_SERVICE_ACCOUNT_JSON});
 if(path==='/api/settings/status'&&request.method==='GET')return json({project,readerConfigured:!!env.FIREBASE_SERVICE_ACCOUNT_JSON,draftWriterConfigured:!!env.FIREBASE_DRAFT_WRITER_JSON,draftsEnabled:env.ADMIN_DRAFTS_ENABLED==='true'&&!!env.FIREBASE_DRAFT_WRITER_JSON,gameDelivery:false});
 if(path==='/api/players'&&request.method==='GET'){if(!env.FIREBASE_SERVICE_ACCOUNT_JSON)return json({error:'Firestore credentials missing',code:'CONFIG_MISSING'},503);try{return json(await readPlayers(new URL(request.url),env));}catch(e){return json({error:'Player data unavailable',code:playerErrorCode(e)},503);}}
 if(path==='/api/players/snapshot'&&request.method==='GET'){try{return json(await playerSnapshot(env));}catch(e){return json({error:'Snapshot unavailable',code:playerErrorCode(e)},503);}}
 if(path==='/api/players/count'&&request.method==='GET'){try{return json(await countPlayers(env));}catch(e){return json({error:'Count unavailable',code:playerErrorCode(e)},503);}}
 if(path==='/api/sandbox/remote-config'||path.startsWith('/api/sandbox/remote-config/'))return remoteConfigApi(request,env,identity,json,{environment:'sandbox'});
 if(path==='/api/sandbox/audit'&&request.method==='GET')return sandboxAudit(request,env,identity,json);
 if(path.startsWith('/api/sandbox/'))return json({error:'This module is not available in Sandbox.'},404);
 if(path==='/api/remote-config'||path.startsWith('/api/remote-config/'))return remoteConfigApi(request,env,identity,json);
 if(path==='/api/drafts'||path==='/api/drafts/status')return draftApi(request,env,identity,json);
 return json({error:'Not found'},404);
}};

// Only the sandbox audit credential and endpoint may be used in this route.
export async function sandboxAudit(request,rawEnv,identity,respond,{fetcher=workerFetch,getToken=sandboxAuditAccessToken}={}){
 const env=configurationBindings(rawEnv,'sandbox');
 if(!env.FIREBASE_DRAFT_WRITER_JSON)return respond({error:'Sandbox audit storage is not configured.'},503);
 try{
  const rate=await env.REMOTE_CONFIG_RATE_LIMITER?.limit({key:identity.uid+':sandbox:audit'});
  if(!rate?.success)return respond({error:'Sandbox audit request limit reached or unavailable.'},429);
  const cursor=new URL(request.url).searchParams.get('cursor');
  if(cursor&&(cursor.length>1024||!/^[\x21-\x7e]+$/.test(cursor)))return respond({error:'Invalid cursor.'},400);
  const token=await getToken(env,fetcher);
  const target=new URL('https://firestore.googleapis.com/v1/projects/'+sandboxProject+'/databases/(default)/documents/cdsAdminDrafts');
  target.searchParams.set('pageSize','20');target.searchParams.set('orderBy','createdAt desc');if(cursor)target.searchParams.set('pageToken',cursor);
  const r=await fetcher(target.href.replace(/\+/g,'%20'),{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token}});
  if(!r.ok)throw Error();const data=await r.json();
  return respond({records:(data.documents||[]).map(unpack),nextCursor:data.nextPageToken||null});
 }catch{return respond({error:'Sandbox audit storage unavailable. Check sandbox Firestore and IAM.'},503);}
}
