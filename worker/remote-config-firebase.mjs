import {importPKCS8, SignJWT} from 'jose';

export const productionProject = 'car-dealer-simulator-3aa57';
export const sandboxProject = 'cds-admin-sandbox';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const cache = new Map();
export function projectFor(environment) {
  if (environment === 'production') return productionProject;
  if (environment === 'sandbox') return sandboxProject;
  throw new RemoteConfigError(400, 'INVALID_ENVIRONMENT', 'Unknown configuration environment.');
}
export function configurationBindings(env, environment) {
  projectFor(environment);
  if (environment === 'production') return env;
  return {
    FIREBASE_REMOTE_CONFIG_JSON:env.SANDBOX_FIREBASE_REMOTE_CONFIG_JSON,
    FIREBASE_DRAFT_WRITER_JSON:env.SANDBOX_FIREBASE_AUDIT_JSON,
    REMOTE_CONFIG_CONFIRMATION_SECRET:env.SANDBOX_REMOTE_CONFIG_CONFIRMATION_SECRET,
    REMOTE_CONFIG_PUBLISH_ENABLED:env.SANDBOX_REMOTE_CONFIG_PUBLISH_ENABLED,
    REMOTE_CONFIG_RATE_LIMITER:env.REMOTE_CONFIG_RATE_LIMITER,
  };
}

export class RemoteConfigError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    Object.assign(this, {status, code, details});
  }
}

async function serviceAccessToken(credentials, fetcher, project, accountName, scope) {
  const account = `${accountName}@${project}.iam.gserviceaccount.com`;
  const cacheKey = project + ':' + accountName + ':' + scope;
  const cached = cache.get(cacheKey);
  if (cached?.credentials === credentials && cached.expires > Date.now() + 60_000) return cached.token;
  let assertion;
  try {
    const service = JSON.parse(credentials);
    if (service.project_id !== project || service.client_email !== account) throw Error();
    const key = await importPKCS8(service.private_key, 'RS256');
    assertion = await new SignJWT({scope})
      .setProtectedHeader({alg:'RS256'}).setIssuer(account).setAudience(tokenUrl)
      .setIssuedAt().setExpirationTime('5m').sign(key);
  } catch {
    throw new RemoteConfigError(503, 'REMOTE_CONFIG_CREDENTIAL_INVALID', 'Check the Remote Config service account secret and identity.');
  }

  const response = await fetcher(tokenUrl, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(10_000),
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion}),
  });
  const data = response.ok ? await response.json() : null;
  if (typeof data?.access_token !== 'string' || !data.access_token || !Number.isFinite(Number(data.expires_in))) {
    throw new RemoteConfigError(503, 'REMOTE_CONFIG_AUTH_FAILED', 'Firebase credentials could not be exchanged. Check the service account key.');
  }
  cache.set(cacheKey, {credentials, token:data.access_token, expires:Date.now() + Number(data.expires_in) * 1000});
  return data.access_token;
}
export function remoteConfigAccessToken(env, fetcher, environment = 'production') {
  return serviceAccessToken(env.FIREBASE_REMOTE_CONFIG_JSON, fetcher, projectFor(environment), 'cds-admin-remote-config', 'https://www.googleapis.com/auth/firebase.remoteconfig');
}
export function sandboxAuditAccessToken(env, fetcher) {
  return serviceAccessToken(env.FIREBASE_DRAFT_WRITER_JSON, fetcher, sandboxProject, 'cds-admin-sandbox-audit', 'https://www.googleapis.com/auth/datastore');
}

export function validEtag(etag) {
  return typeof etag === 'string' && /^(?:"[!\x23-\x29\x2b-\x7e]{1,254}"|[\w.+=:-]{1,256})$/.test(etag);
}

export function remoteConfigClient(fetcher, token, environment = 'production') {
  const endpoint = `https://firebaseremoteconfig.googleapis.com/v1/projects/${projectFor(environment)}/remoteConfig`;
  function send(url, options = {}) {
    return fetcher(url, {
      ...options, redirect:'error', signal:AbortSignal.timeout(10_000),
      headers:{Authorization:`Bearer ${token}`, 'Accept-Encoding':'gzip', ...options.headers},
    });
  }

  return {
    async get(version) {
      const url = new URL(endpoint);
      if (version) url.searchParams.set('versionNumber', version);
      const response = await send(url.href);
      if (!response.ok) throw await firebaseError(response);
      const etag = response.headers.get('ETag');
      if (!validEtag(etag) && !version) throw new RemoteConfigError(502, 'ETAG_MISSING', 'Firebase did not return a usable latest ETag.');
      return {template:await response.json(), etag:validEtag(etag) ? etag : null};
    },
    async history(cursor) {
      const url = new URL(endpoint + ':listVersions');
      url.searchParams.set('pageSize', '25');
      if (cursor) url.searchParams.set('pageToken', cursor);
      const response = await send(url.href);
      if (!response.ok) throw await firebaseError(response);
      const data = await response.json();
      return {versions:data.versions ?? [], nextPageToken:data.nextPageToken ?? null};
    },
    update(template, etag, validateOnly) {
      if (!validEtag(etag)) throw new RemoteConfigError(400, 'INVALID_ETAG', 'A specific Firebase ETag is required.');
      const url = new URL(endpoint);
      if (validateOnly) url.searchParams.set('validateOnly', 'true');
      return send(url.href, {
        method:'PUT', headers:{'If-Match':etag, 'Content-Type':'application/json'}, body:JSON.stringify(template),
      });
    },
  };
}

export async function firebaseError(response) {
  if (response.status === 409 || response.status === 412) {
    return new RemoteConfigError(409, 'ETAG_CONFLICT', 'Firebase changed after this draft was loaded. Refresh and review the current template.');
  }
  if (response.status === 400) {
    const body = await response.json().catch(() => null);
    // Only forward Firebase's template-validation text. OAuth and IAM responses stay private.
    const message = typeof body?.error?.message === 'string' ? body.error.message.slice(0, 2000) : '';
    if (/etag.*mismatch|version mismatch|(?:invalid|stale|outdated) etag/i.test(message)) {
      return new RemoteConfigError(409, 'ETAG_CONFLICT', 'Firebase changed after this draft was loaded. Refresh and review the current template.');
    }
    const sanitized = message.replace(/-----BEGIN [A-Z ]+-----[\s\S]*?(?:-----END [A-Z ]+-----|$)|\bBearer\s+\S+|\b(?:ya29\.|eyJ)[A-Za-z0-9_.-]+/g, '[redacted]');
    return new RemoteConfigError(422, 'FIREBASE_VALIDATION_FAILED', sanitized || 'Firebase rejected the template. Review the configuration and conditions.');
  }
  if (response.status === 404) return new RemoteConfigError(404, 'FIREBASE_NOT_FOUND', 'The Firebase template or requested version is unavailable.');
  if (response.status === 401 || response.status === 403) return new RemoteConfigError(503, 'REMOTE_CONFIG_PERMISSION_DENIED', 'Check the Remote Config service account permissions and API access.');
  if (response.status === 429) return new RemoteConfigError(429, 'FIREBASE_RATE_LIMITED', 'Firebase request quota reached. Try again shortly.');
  return new RemoteConfigError(502, 'FIREBASE_UNAVAILABLE', 'Firebase Remote Config is unavailable.');
}
