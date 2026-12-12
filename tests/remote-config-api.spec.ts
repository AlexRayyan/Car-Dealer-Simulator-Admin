import {expect, test} from '@playwright/test';
import {exportPKCS8, generateKeyPair, jwtVerify, SignJWT} from 'jose';
import worker, {authorize} from '../worker/index.mjs';
import {bundledDefaults} from '../shared/game-config.mjs';
import {remoteConfigApi} from '../worker/remote-config.mjs';
import {remoteConfigAccessToken,configurationBindings} from '../worker/remote-config-firebase.mjs';

const base = 'https://admin.test/api/remote-config';
const etag = '"etag-20"';
const owner = {uid:'test-admin', status:200};
const changes = {player_config:{...bundledDefaults.player_config, startingMoney:42500}};
const publicValue = (value:unknown) => ({value:JSON.stringify(value)});
const env = {
  FIREBASE_REMOTE_CONFIG_JSON:'test-config', FIREBASE_DRAFT_WRITER_JSON:'test-audit',
  REMOTE_CONFIG_PUBLISH_ENABLED:'true', REMOTE_CONFIG_CONFIRMATION_SECRET:'test-only-signing-material-32-bytes',
  REMOTE_CONFIG_RATE_LIMITER:{limit:async (_entry:{key:string})=>({success:true})},
};

function createTemplate() {
  const parameters:any = Object.fromEntries(Object.entries(bundledDefaults)
    .filter(([key]) => key !== 'vehicle_catalog')
    .map(([key, value]) => [key, {valueType:'JSON', defaultValue:publicValue(value)}]));
  parameters.starting_money = {defaultValue:{value:'20000'}};
  parameters.xp_to_next_level = {defaultValue:{value:'200'}};
  parameters.non_game_data = {defaultValue:{value:'untouched'}, description:'Keep this'};
  const group = parameters.player_config;
  group.conditionalValues = {android:publicValue({...bundledDefaults.player_config, startingMoney:35000})};
  delete parameters.player_config;
  return {
    parameters, parameterGroups:{Gameplay:{description:'Existing group', parameters:{player_config:group}}},
    conditions:[{name:'android', expression:"device.os == 'android'", tagColor:'BLUE'}],
    version:{versionNumber:'20', description:'previous', updateTime:'2026-12-01T10:00:00Z'},
  };
}

type FakeOptions = {initialFacilityJson?:string; validationStatus?:number; auditStartStatus?:number; auditResultStatus?:number; lostPublishResponse?:boolean; neverVerify?:boolean; conflictAtPublish?:boolean; conflictAtValidation?:boolean};
function fake(options:FakeOptions = {}) {
  const initial = createTemplate();
  if (options.initialFacilityJson) initial.parameters.facility_unlock_config.defaultValue.value = options.initialFacilityJson;
  const old = structuredClone(initial);
  old.version.versionNumber = '18';
  old.parameterGroups.Gameplay.parameters.player_config.defaultValue = publicValue({...bundledDefaults.player_config, startingMoney:32000});
  old.parameters.non_game_data.defaultValue.value = 'historical';
  let current = structuredClone(initial), currentTag = etag;
  const audited:any[] = [], calls:any[] = [];
  const committed = new Set<string>();
  async function fetcher(input:string, init:RequestInit = {}) {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    const method = init.method ?? 'GET';
    if (url.host === 'firestore.googleapis.com') {
      expect(headers.get('Authorization')).toBe('Bearer test-only-audit-token');
      const {writes:[write]} = JSON.parse(String(init.body));
      const fields = write.update.fields;
      expect(write.currentDocument).toEqual({exists:false});
      expect(write.updateTransforms).toEqual([{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]);
      const event = JSON.parse(fields.payload.stringValue);
      audited.push({name:write.update.name, actor:fields.actor.stringValue, ...event});
      if (committed.has(write.update.name)) return Response.json({}, {status:409});
      const status = event.result === 'attempted' ? options.auditStartStatus ?? 200 : options.auditResultStatus ?? 200;
      if (status === 200) committed.add(write.update.name);
      return Response.json({}, {status});
    }
    expect(url.host).toBe('firebaseremoteconfig.googleapis.com');
    expect(headers.get('Authorization')).toBe('Bearer test-only-remote-config-token');
    expect(headers.get('Accept-Encoding')).toBe('gzip');
    calls.push({url,method,headers});
    if (url.pathname.endsWith(':listVersions')) {
      return Response.json({versions:[current.version,old.version],nextPageToken:'page2'});
    }
    if (method === 'GET') {
      const version = url.searchParams.get('versionNumber');
      if (options.neverVerify && calls.some(call => call.method === 'PUT' && !call.url.searchParams.has('validateOnly'))) {
        return Response.json({}, {status:500});
      }
      return Response.json(version === '18' ? old : current, {headers:{ETag:currentTag}});
    }
    expect(method).toBe('PUT');
    expect(headers.get('If-Match')).toBe(currentTag);
    const template = JSON.parse(String(init.body));
    if (url.searchParams.get('validateOnly') === 'true') {
      if (options.conflictAtValidation) return Response.json({error:{message:'ETag mismatch'}},{status:400});
      return options.validationStatus ? Response.json({error:{message:'Invalid Firebase condition expression'}},{status:options.validationStatus}) : Response.json({});
    }
    if (options.conflictAtPublish) return Response.json({}, {status:409});
    current = {...template, version:{...template.version, versionNumber:'21'}};
    currentTag = '"etag-21"';
    if (options.lostPublishResponse) throw Error('Simulated lost response');
    return Response.json(current, {headers:{ETag:currentTag}});
  }
  const request = (route = '', body?:unknown, actor = owner, overrides:Partial<typeof env> = {}) => remoteConfigApi(
    new Request(base + route, {method:body ? 'POST' : 'GET', headers:body ? {'Content-Type':'application/json'} : {}, body:body ? JSON.stringify(body) : undefined}),
    {...env,...overrides}, actor, (body:unknown,status = 200)=>Response.json(body,{status}), {
      fetcher, getToken:async ()=>'test-only-remote-config-token', getAuditToken:async ()=>'test-only-audit-token',
    },
  );
  const realPuts = () => calls.filter(call => call.method === 'PUT' && !call.url.searchParams.has('validateOnly'));
  const validationPuts = () => calls.filter(call => call.method === 'PUT' && call.url.searchParams.has('validateOnly'));
  return {request, initial, old, audited, calls, realPuts, validationPuts};
}

test('Remote Config routes require the existing verified Google admin identity', async () => {
  for (const route of ['', '/status', '/history', '/version?version=18', '/preview', '/publish']) {
    const response = await worker.fetch(new Request(base + route), {});
    expect(response.status).toBe(401);
  }
  const response = await authorize(new Request(base, {headers:{Authorization:'Bearer mock-user'}}), async () => ({payload:{
    sub:'player', iat:1, auth_time:1, email:'another@example.test', email_verified:true, firebase:{sign_in_provider:'google.com'},
  }}));
  expect(response.status).toBe(403);
});

test('Worker exchanges a pinned service identity for a Remote Config scoped token', async () => {
  const {privateKey,publicKey} = await generateKeyPair('RS256',{extractable:true});
  const project = 'car-dealer-simulator-3aa57';
  const issuer = `cds-admin-remote-config@${project}.iam.gserviceaccount.com`;
  const credentials = {project_id:project, client_email:issuer, private_key:await exportPKCS8(privateKey)};
  const token = await remoteConfigAccessToken({FIREBASE_REMOTE_CONFIG_JSON:JSON.stringify(credentials)}, async (url:string,init:RequestInit) => {
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(init.redirect).toBe('error');
    const payload = init.body as URLSearchParams;
    const verified = await jwtVerify(payload.get('assertion')!,publicKey,{issuer,audience:url,algorithms:['RS256']});
    expect(verified.payload.scope).toBe('https://www.googleapis.com/auth/firebase.remoteconfig');
    return Response.json({access_token:'test-service-token',expires_in:3600});
  });
  expect(token).toBe('test-service-token');
  const misconfigured = {FIREBASE_REMOTE_CONFIG_JSON:JSON.stringify({...credentials, client_email:'unapproved@example.test'})};
  await expect(remoteConfigAccessToken(misconfigured,async () => {throw Error('Token exchange must not run');}))
    .rejects.toMatchObject({code:'REMOTE_CONFIG_CREDENTIAL_INVALID'});
});

test('preview validates only and confirmed publish preserves grouped parameters, unknowns and conditions', async () => {
  const firebase = fake();
  const latest = await firebase.request();
  const snapshot = await latest.json();
  expect(snapshot.etag).toBe(etag);
  expect(Object.keys(snapshot.template.parameters)).toHaveLength(16);
  expect(JSON.parse(snapshot.template.parameters.facility_unlock_config.defaultValue.value)).toHaveLength(43);
  expect(JSON.stringify(snapshot)).not.toContain('test-only');

  const draft = {etag,changes};
  const review = await firebase.request('/preview', draft);
  expect(review.status).toBe(200);
  const prepared = await review.json();
  expect(prepared.diff).toContainEqual(expect.objectContaining({path:'parameterGroups.Gameplay.parameters.player_config.defaultValue.value.startingMoney',after:42500}));
  expect(firebase.validationPuts()).toHaveLength(1);
  expect(firebase.realPuts()).toHaveLength(0);

  const confirmation = {confirmationToken:prepared.confirmationToken, confirmed:true};
  expect((await firebase.request('/publish',{...draft,...confirmation,confirmed:false})).status).toBe(400);
  expect((await firebase.request('/publish',{...draft,...confirmation}, {uid:'someone-else',status:200})).status).toBe(400);
  const changed = await firebase.request('/publish',{...draft,...confirmation,changes:{player_config:{startingMoney:40000}}});
  expect(await changed.json()).toMatchObject({code:'CONFIRMATION_CHANGED'});
  expect(firebase.realPuts()).toHaveLength(0);

  const published = await firebase.request('/publish',{...draft,...confirmation});
  expect(published.status).toBe(200);
  const {template, revision} = await published.json();
  expect(template.parameters.non_game_data).toEqual(firebase.initial.parameters.non_game_data);
  expect(template.parameters.vehicle_catalog).toBeUndefined();
  expect(template.conditions).toEqual(firebase.initial.conditions);
  expect(template.parameterGroups.Gameplay.parameters.player_config).toMatchObject({
    valueType:'JSON', conditionalValues:firebase.initial.parameterGroups.Gameplay.parameters.player_config.conditionalValues,
  });
  expect(JSON.parse(template.parameters.config_metadata.defaultValue.value)).toEqual({...bundledDefaults.config_metadata,revision});
  expect(firebase.audited).toMatchObject([{actor:owner.uid, result:'attempted'}, {actor:owner.uid, result:'verified',newRevision:revision}]);
  expect(firebase.realPuts()).toHaveLength(1);
  expect((await firebase.request('/publish',{...draft,...confirmation})).status).toBe(409);
  expect(firebase.realPuts()).toHaveLength(1);
});

test('malformed data, destructive changes, Cloudflare throttling and Firebase validation errors stop before publication', async () => {
  const firebase = fake({validationStatus:400});
  for (const [changes, expected] of [
    [{facility_unlock_config:bundledDefaults.facility_unlock_config.slice(1)},'GAME_CONFIG_INVALID'],
    [{rental_config:{minimumRentalHours:110,maximumRentalHours:1}},'GAME_CONFIG_INVALID'],
    [{starting_money:100000},'GAME_CONFIG_INVALID'],
  ] as const) {
    const response = await firebase.request('/preview',{etag,changes});
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({code:expected});
  }
  expect(firebase.validationPuts()).toHaveLength(0);
  expect((await firebase.request('/preview',{etag:'*',changes})).status).toBe(400);
  expect((await firebase.request('/preview',{etag,changes},owner,{REMOTE_CONFIG_RATE_LIMITER:{limit:async()=>({success:false})}})).status).toBe(429);
  const rejection = await firebase.request('/preview',{etag,changes});
  expect(await rejection.json()).toMatchObject({code:'FIREBASE_VALIDATION_FAILED',error:'Invalid Firebase condition expression'});
  expect(firebase.realPuts()).toHaveLength(0);
  const facilityJson = JSON.stringify(bundledDefaults.facility_unlock_config);
  for (const invalidJson of [
    facilityJson.replace('"level":1', '"level":999,"level":1'),
    facilityJson.replace('"level":1', '"level":1.0'),
  ]) {
    const invalid = fake({initialFacilityJson:invalidJson});
    const result = await invalid.request('/preview',{etag,changes});
    expect(result.status).toBe(422);
    expect(await result.json()).toMatchObject({code:'GAME_CONFIG_INVALID',error:expect.stringContaining('invalid nested JSON')});
    expect(invalid.validationPuts()).toHaveLength(0);
  }
});

test('stale ETags and intervening Firebase writes return current configuration without retries', async () => {
  const firebase = fake({conflictAtPublish:true});
  const stale = await firebase.request('/preview',{etag:'"etag-19"',changes});
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({code:'ETAG_CONFLICT',etag,template:firebase.initial});
  const draft = {etag,changes};
  const {confirmationToken} = await (await firebase.request('/preview',draft)).json();
  const conflict = await firebase.request('/publish',{...draft,confirmed:true,confirmationToken});
  expect(await conflict.json()).toMatchObject({code:'ETAG_CONFLICT',etag});
  expect(firebase.realPuts()).toHaveLength(1);
  expect(firebase.audited.at(-1)?.result).toBe('rejected');
  const race = await fake({conflictAtValidation:true}).request('/preview',draft);
  expect(await race.json()).toMatchObject({code:'ETAG_CONFLICT',etag});
});

test('history and rollback compare the full template and protect confirmation and compatibility', async () => {
  const firebase = fake();
  const history = await (await firebase.request('/history?cursor=p1')).json();
  expect(history.versions.map((version:any)=>version.versionNumber)).toEqual(['20','18']);
  expect(history.nextPageToken).toBe('page2');
  expect(firebase.calls[0].url.searchParams.get('pageToken')).toBe('p1');
  const old = await (await firebase.request('/version?version=18')).json();
  expect(old.template).toEqual(firebase.old);
  const draft = {etag,rollbackVersion:'18'};
  const {diff,confirmationToken} = await (await firebase.request('/preview',draft)).json();
  expect(diff).toContainEqual({path:'parameters.non_game_data.defaultValue.value',before:'untouched',after:'historical'});
  expect(firebase.realPuts()).toHaveLength(0);
  const result = await firebase.request('/publish',{...draft,confirmed:true,confirmationToken});
  expect(result.status).toBe(200);
  expect((await result.json()).revision).toMatch(/^rollback-v18-/);
  expect(firebase.audited.at(-1)).toMatchObject({operation:'rollback',rollbackVersion:'18',result:'verified'});
});

test('lost publish response verifies by read and unresolved attempts are never retried automatically', async () => {
  for (const options of [{lostPublishResponse:true}, {neverVerify:true, conflictAtPublish:false}]) {
    const firebase = fake(options);
    const draft = {etag,changes};
    const {confirmationToken} = await (await firebase.request('/preview',draft)).json();
    const request = {...draft, confirmed:true, confirmationToken};
    const result = await firebase.request('/publish',request);
    expect(result.status).toBe(options.neverVerify ? 502 : 200);
    expect(firebase.audited.at(-1)?.result).toBe(options.neverVerify ? 'unverified' : 'verified');
    expect(firebase.realPuts()).toHaveLength(1);
  }
});

test('duplicate confirmation calls share one durable audit lock and only one Firebase PUT', async () => {
  const firebase = fake();
  const draft = {etag,changes};
  const proof = await (await firebase.request('/preview',draft)).json();
  const confirmation = {...draft, confirmed:true, confirmationToken:proof.confirmationToken};
  const results = await Promise.all([firebase.request('/publish',confirmation),firebase.request('/publish',confirmation)]);
  expect(results.map(result=>result.status).sort()).toEqual([200,409]);
  expect(firebase.realPuts()).toHaveLength(1);
});

test('audit failures fail closed before publication and avoid false success after verification', async () => {
  for (const options of [{auditStartStatus:500}, {auditResultStatus:500}]) {
    const firebase = fake(options);
    const draft = {etag,changes};
    const {confirmationToken} = await (await firebase.request('/preview',draft)).json();
    const result = await firebase.request('/publish',{...draft, confirmed:true, confirmationToken});
    const start = !!options.auditStartStatus;
    expect(await result.json()).toMatchObject({code:start ? 'AUDIT_UNAVAILABLE' : 'PUBLISH_AUDIT_INCOMPLETE'});
    expect(firebase.realPuts()).toHaveLength(start ? 0 : 1);
  }
});

test('expired confirmation is rejected without Firebase or Firestore writes', async () => {
  const firebase = fake();
  const draft = {etag, changes};
  const {confirmationToken} = await (await firebase.request('/preview',draft)).json();
  const secret = new TextEncoder().encode(env.REMOTE_CONFIG_CONFIRMATION_SECRET);
  const {payload} = await jwtVerify(confirmationToken,secret);
  const expired = await new SignJWT(payload).setProtectedHeader({alg:'HS256'}).setExpirationTime(1).sign(secret);
  const response = await firebase.request('/publish',{...draft,confirmationToken:expired,confirmed:true});
  expect(await response.json()).toMatchObject({code:'CONFIRMATION_INVALID'});
  expect(firebase.realPuts()).toHaveLength(0);
  expect(firebase.audited).toHaveLength(0);
});

test('sandbox routes require authorization and never inherit production credentials',async()=>{
 const scoped=configurationBindings(env,'sandbox');
 expect(scoped.FIREBASE_REMOTE_CONFIG_JSON).toBeUndefined();
 expect(scoped.FIREBASE_DRAFT_WRITER_JSON).toBeUndefined();
 expect(scoped.REMOTE_CONFIG_CONFIRMATION_SECRET).toBeUndefined();
 expect(scoped.REMOTE_CONFIG_PUBLISH_ENABLED).toBeUndefined();
 for(const route of ['/api/sandbox/remote-config','/api/sandbox/remote-config/publish','/api/sandbox/audit']){
  expect((await worker.fetch(new Request('https://admin.test'+route),env)).status).toBe(401);
 }
 const response=await remoteConfigApi(new Request('https://admin.test/api/sandbox/remote-config/status'),env,owner,(body:unknown,status=200)=>Response.json(body,{status}),{environment:'sandbox'});
 expect(await response.json()).toEqual({configured:false,publishEnabled:false});
});
test('sandbox Remote Config rejects a production service account before token exchange',async()=>{
 await expect(remoteConfigAccessToken({FIREBASE_REMOTE_CONFIG_JSON:JSON.stringify({project_id:'car-dealer-simulator-3aa57',client_email:'cds-admin-remote-config@car-dealer-simulator-3aa57.iam.gserviceaccount.com'})},async()=>{throw Error('must not fetch');},'sandbox')).rejects.toMatchObject({code:'REMOTE_CONFIG_CREDENTIAL_INVALID'});
});
test('sandbox validation and publish use only sandbox endpoints and audit document names',async()=>{
 const mock=fake();
 const sandboxEnv={...env,SANDBOX_FIREBASE_REMOTE_CONFIG_JSON:'sandbox-config',SANDBOX_FIREBASE_AUDIT_JSON:'sandbox-audit',SANDBOX_REMOTE_CONFIG_PUBLISH_ENABLED:'true',SANDBOX_REMOTE_CONFIG_CONFIRMATION_SECRET:env.REMOTE_CONFIG_CONFIRMATION_SECRET};
 let template=structuredClone(mock.initial), writes=0, audits=0;
 const request=(route:string,body?:unknown,environment:'sandbox'|'production'='sandbox')=>remoteConfigApi(new Request('https://admin.test/api/'+(environment==='sandbox'?'sandbox/':'')+'remote-config'+route,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined}),sandboxEnv,owner,(value:unknown,status=200)=>Response.json(value,{status}),{environment,
  fetcher:async(input:string,init:RequestInit={})=>{
   const url=new URL(input);
   expect(url.pathname).toContain('cds-admin-sandbox');
   if(url.host==='firestore.googleapis.com'){
    const write=JSON.parse(String(init.body)).writes[0];
    expect(write.update.name).toContain('projects/cds-admin-sandbox/');
    audits++;return Response.json({});
   }
   if(init.method==='PUT'){
    if(!url.searchParams.has('validateOnly')){writes++;template=JSON.parse(String(init.body));template.version.versionNumber='21';}
    return Response.json({});
   }
   return Response.json(template,{headers:{ETag:writes?'"etag-21"':etag}});
  },
  getToken:async scoped=>{expect(scoped.FIREBASE_REMOTE_CONFIG_JSON).toBe('sandbox-config');return 'test-token';},
  getAuditToken:async scoped=>{expect(scoped.FIREBASE_DRAFT_WRITER_JSON).toBe('sandbox-audit');return 'test-audit';}
 });
 const preview=await request('/preview',{etag,changes});expect(preview.status).toBe(200);
 const approval=await preview.json();expect(writes).toBe(0);
 const cross=await request('/publish',{etag,changes,confirmed:true,confirmationToken:approval.confirmationToken},'production');
 expect(cross.status).toBe(400);expect((await cross.json()).code).toBe('CONFIRMATION_INVALID');expect(writes).toBe(0);
 const publish=await request('/publish',{etag,changes,confirmed:true,confirmationToken:approval.confirmationToken});
 expect(publish.status).toBe(200);expect(writes).toBe(1);expect(audits).toBe(2);
});
