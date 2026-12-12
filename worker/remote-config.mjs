import {parseStrictJson} from '../shared/game-config.mjs';
import {jwtVerify, SignJWT} from 'jose';
import {draftWrite, draftWriterToken} from './drafts.mjs';
import {workerFetch} from './players.mjs';
import {firebaseError, remoteConfigAccessToken, remoteConfigClient, RemoteConfigError, validEtag, configurationBindings, projectFor, sandboxAuditAccessToken} from './remote-config-firebase.mjs';
import {canonical, isRecord, prepareTemplate, revisionOf, sameTemplate} from './remote-config-template.mjs';

const prefix = '/api/remote-config';
const bodyLimit = 256 * 1024;
const issuer = 'cds-admin-remote-config-preview';
const encoder = new TextEncoder();
const validVersion = version => typeof version === 'string' && /^[1-9][0-9]{0,18}$/.test(version) && BigInt(version) <= 9223372036854775807n;
const usableSecret = secret => typeof secret === 'string' && encoder.encode(secret.trim()).length >= 32;

function publishEnabled(env) {
  return env.REMOTE_CONFIG_PUBLISH_ENABLED === 'true' && !!env.FIREBASE_REMOTE_CONFIG_JSON &&
    !!env.FIREBASE_DRAFT_WRITER_JSON && usableSecret(env.REMOTE_CONFIG_CONFIRMATION_SECRET) &&
    typeof env.REMOTE_CONFIG_RATE_LIMITER?.limit === 'function';
}

async function limit(request, env, identity, environment) {
  const binding = env.REMOTE_CONFIG_RATE_LIMITER;
  if (!binding) throw new RemoteConfigError(503, 'RATE_LIMIT_CONFIG_MISSING', 'Remote Config request throttling is not configured.');
  const {success} = await binding.limit({key:`${identity.uid}:${environment}:${request.method === 'GET' ? 'read' : 'write'}`});
  if (!success) throw new RemoteConfigError(429, 'RATE_LIMITED', 'Remote Config request limit reached. Wait one minute and try again.');
}

async function requestBody(request, publishing) {
  if (request.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RemoteConfigError(415, 'JSON_REQUIRED', 'Send an application/json request.');
  }
  if (Number(request.headers.get('Content-Length')) > bodyLimit) throw new RemoteConfigError(413, 'BODY_TOO_LARGE', 'Configuration request exceeds 256 KiB.');
  const reader = request.body?.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let raw = '', size = 0, body;
  try {
    while (reader) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bodyLimit) {
        void reader.cancel().catch(() => undefined);
        throw new RemoteConfigError(413, 'BODY_TOO_LARGE', 'Configuration request exceeds 256 KiB.');
      }
      raw += decoder.decode(value, {stream:true});
    }
    body = parseStrictJson(raw + decoder.decode());
  } catch (error) {
    if (error instanceof RemoteConfigError) throw error;
    throw new RemoteConfigError(400, 'INVALID_JSON', 'The request body must contain valid JSON with unique object keys.');
  } finally {
    reader?.releaseLock();
  }
  const rollback = body?.rollbackVersion !== undefined;
  const allowed = new Set(['etag', rollback ? 'rollbackVersion' : 'changes', ...(publishing ? ['confirmed', 'confirmationToken'] : [])]);
  if (!isRecord(body) || Object.keys(body).some(key => !allowed.has(key)) || !validEtag(body.etag) ||
      (rollback ? !validVersion(body.rollbackVersion) : !isRecord(body.changes))) {
    throw new RemoteConfigError(400, 'INVALID_REQUEST', 'Provide the latest ETag and either a changes object or a rollback version.');
  }
  if (publishing && (body.confirmed !== true || typeof body.confirmationToken !== 'string' || body.confirmationToken.length > 4096)) {
    throw new RemoteConfigError(400, 'CONFIRMATION_REQUIRED', 'Validate the draft and explicitly confirm publication.');
  }
  return body;
}

async function digest(candidate, body) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(canonical([body.etag, body.rollbackVersion ?? null, candidate])));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readConfirmation(body, identity, secret, environment) {
  try {
    const {payload} = await jwtVerify(body.confirmationToken, secret, {
      issuer:issuer+':'+environment, subject:identity.uid, algorithms:['HS256'], requiredClaims:['exp','jti','revision','candidate'],
    });
    if (typeof payload.jti !== 'string' || !/^[a-f0-9-]{36}$/.test(payload.jti) || typeof payload.revision !== 'string') throw Error();
    return payload;
  } catch {
    throw new RemoteConfigError(400, 'CONFIRMATION_INVALID', 'This confirmation is invalid or expired. Validate the draft again.');
  }
}

function newRevision(body, id) {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const action = body.rollbackVersion ? `rollback-v${body.rollbackVersion}` : 'game-config';
  return `${action}-${date}-${id.replaceAll('-', '').slice(0, 24)}`;
}

async function stale(client, known) {
  const latest = known ?? await client.get().catch(() => ({}));
  return new RemoteConfigError(409, 'ETAG_CONFLICT', 'Firebase changed after this draft was loaded. Refresh and review the current template.', latest);
}

async function auditWrite(env, fetcher, identity, record, status, getAuditToken, environment) {
  const project = projectFor(environment);
  const auditEndpoint = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:commit`;
  const token = await getAuditToken(env, fetcher);
  const id = `remote_config_${record.id}`;
  const operation = record.rollbackVersion ? 'rollback' : 'publish';
  const payload = {
    type:'remote-config', title:`Game configuration ${operation}`, target:'all', inform:false, message:'',
    reason:`${record.previousRevision ?? 'No revision'} → ${record.newRevision} · ${record.fields.length} affected fields`,
    ...record, operation, result:status, environment,
  };
  const result = status !== 'attempted';
  const write = draftWrite(result ? `${id}_result` : id, identity.uid, payload, project);
  Object.assign(write.writes[0].update.fields, {
    action:{stringValue:`remote-config-${operation}-${status}`}, status:{stringValue:status}, rootId:{stringValue:id},
    ...(result ? {parentId:{stringValue:id}} : {}),
  });
  const response = await fetcher(auditEndpoint, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(10_000),
    headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'}, body:JSON.stringify(write),
  });
  if (response.status === 409) throw new RemoteConfigError(409, 'OPERATION_ALREADY_RECORDED', 'A publication already used this confirmation. Check Firebase history before creating a new preview.');
  if (!response.ok) throw new RemoteConfigError(503, 'AUDIT_UNAVAILABLE', 'The audit record could not be stored.');
}

async function publishCandidate(client, current, candidate) {
  let sent;
  try { sent = await client.update(candidate, current.etag, false); }
  catch { /* An absent response can still mean Firebase applied the update. Verify before reporting. */ }

  if (sent && !sent.ok && sent.status < 500 && sent.status !== 408) {
    const error = await firebaseError(sent);
    return {status:'rejected', error:error.code === 'ETAG_CONFLICT' ? await stale(client) : error};
  }
  await sent?.body?.cancel().catch(() => undefined);

  const matches = snapshot => snapshot?.template.version?.description === candidate.version.description && sameTemplate(snapshot.template, candidate);
  const latest = await client.get().catch(() => null);
  if (matches(latest)) return {status:'verified', snapshot:latest};

  const previous = current.template.version?.versionNumber;
  const expected = validVersion(previous) ? String(BigInt(previous) + 1n) : null;
  const active = latest?.template.version?.versionNumber;
  if (validVersion(expected) && validVersion(active) && BigInt(active) > BigInt(expected)) {
    const history = await client.get(expected).catch(() => null);
    if (matches(history)) return {status:'verified', snapshot:latest, superseded:true};
  }
  return {status:'unverified', error:new RemoteConfigError(502, 'PUBLISH_UNVERIFIED', 'Publication could not be verified. Check the latest template and Firebase history before starting another attempt.')};
}

export async function remoteConfigApi(request, rawEnv, identity, json, {
  fetcher = workerFetch, getToken = remoteConfigAccessToken, environment = 'production',
  getAuditToken = environment === 'sandbox' ? sandboxAuditAccessToken : draftWriterToken,
} = {}) {
  const env = configurationBindings(rawEnv, environment);
  const url = new URL(request.url);
  const route = url.pathname.slice((environment === 'sandbox' ? '/api/sandbox/remote-config' : prefix).length);
  const read = request.method === 'GET';
  const publishing = request.method === 'POST' && route === '/publish';
  const previewing = request.method === 'POST' && route === '/preview';
  const configured = !!env.FIREBASE_REMOTE_CONFIG_JSON;

  try {
    if (read && route === '/status') return json({configured, publishEnabled:publishEnabled(env)});
    if (!(read && ['', '/version', '/history'].includes(route)) && !publishing && !previewing) {
      return json({error:'Remote Config endpoint not found.'},404);
    }
    await limit(request, env, identity, environment);
    if (!configured) throw new RemoteConfigError(503, 'REMOTE_CONFIG_MISSING', 'The Remote Config service account secret is not configured.');
    if (publishing && !publishEnabled(env)) throw new RemoteConfigError(503, 'PUBLISH_DISABLED', 'Remote Config publishing is disabled or missing its audit or confirmation configuration.');
    if (previewing && !usableSecret(env.REMOTE_CONFIG_CONFIRMATION_SECRET)) throw new RemoteConfigError(503, 'CONFIRMATION_CONFIG_MISSING', 'The Remote Config confirmation secret is not configured.');

    if (read) {
      const version = url.searchParams.get('version');
      const cursor = url.searchParams.get('cursor');
      if ((route === '/version' && !validVersion(version)) || (route === '/history' && cursor && (cursor.length > 1024 || !/^[\x21-\x7e]+$/.test(cursor)))) {
        throw new RemoteConfigError(400, 'INVALID_QUERY', 'Provide a valid Firebase version or history cursor.');
      }
      const client = remoteConfigClient(fetcher, await getToken(env, fetcher, environment), environment);
      if (route === '/history') return json(await client.history(cursor));
      return json(await client.get(route === '/version' ? version : null));
    }

    const body = await requestBody(request, publishing);
    const secret = encoder.encode(env.REMOTE_CONFIG_CONFIRMATION_SECRET);
    const confirmation = publishing ? await readConfirmation(body, identity, secret, environment) : null;
    const client = remoteConfigClient(fetcher, await getToken(env, fetcher, environment), environment);
    const current = await client.get();
    if (current.etag !== body.etag) throw await stale(client, current);
    const id = confirmation?.jti ?? crypto.randomUUID();
    const revision = confirmation?.revision ?? newRevision(body, id);
    const rollback = body.rollbackVersion ? (await client.get(body.rollbackVersion)).template : null;
    const {candidate, diff} = prepareTemplate(current.template, body.changes, rollback, revision);
    const stamp = await digest(candidate, body);
    if (previewing) {
      const response = await client.update(candidate, current.etag, true);
      if (!response.ok) {
        const error = await firebaseError(response);
        throw error.code === 'ETAG_CONFLICT' ? await stale(client) : error;
      }
      await response.body?.cancel();
      const confirmationToken = await new SignJWT({revision, candidate:stamp}).setProtectedHeader({alg:'HS256'})
        .setIssuer(issuer+':'+environment).setSubject(identity.uid).setJti(id).setExpirationTime('10m').sign(secret);
      return json({diff, confirmationToken, revision});
    }

    if (confirmation.candidate !== stamp) throw new RemoteConfigError(400, 'CONFIRMATION_CHANGED', 'The draft changed after the preview. Validate the updated draft again.');
    const record = {
      id, previousRevision:revisionOf(current.template), newRevision:revision,
      fields:diff.map(row => row.path), rollbackVersion:body.rollbackVersion ?? null,
      previousTemplateVersion:current.template.version?.versionNumber ?? null,
    };
    try { await auditWrite(env, fetcher, identity, record, 'attempted', getAuditToken, environment); }
    catch (error) {
      if (error instanceof RemoteConfigError && error.code === 'OPERATION_ALREADY_RECORDED') throw error;
      throw new RemoteConfigError(503, 'AUDIT_UNAVAILABLE', 'The audit record could not be verified. Firebase publication was not attempted.');
    }

    let outcome;
    try { outcome = await publishCandidate(client, current, candidate); }
    catch { outcome = {status:'unverified', error:new RemoteConfigError(502, 'PUBLISH_UNVERIFIED', 'Check Firebase history before starting another publication.')}; }
    try {
      await auditWrite(env, fetcher, identity, {
        ...record, currentTemplateVersion:outcome.snapshot?.template.version?.versionNumber ?? null,
        errorCode:outcome.error?.code ?? null, superseded:!!outcome.superseded,
      }, outcome.status, getAuditToken, environment);
    } catch {
      throw new RemoteConfigError(502, 'PUBLISH_AUDIT_INCOMPLETE', 'The publication result could not be stored in the audit log. Check Firebase history and the audit log before starting another attempt.', {revision, firebaseVerified:outcome.status === 'verified'});
    }
    if (outcome.error) throw outcome.error;
    return json({...outcome.snapshot, revision, superseded:!!outcome.superseded});
  } catch (error) {
    if (error instanceof RemoteConfigError) return json({error:error.message, code:error.code, ...error.details},error.status);
    return json({error:'Remote Config request could not be completed.', code:'REMOTE_CONFIG_UNAVAILABLE'},503);
  }
}
