import {importPKCS8, SignJWT} from 'jose';

const project = 'car-dealer-simulator-3aa57';
const account = `cds-admin-remote-config@${project}.iam.gserviceaccount.com`;
const tokenUrl = 'https://oauth2.googleapis.com/token';
const endpoint = `https://firebaseremoteconfig.googleapis.com/v1/projects/${project}/remoteConfig`;
let cached;

export class RemoteConfigError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    Object.assign(this, {status, code, details});
  }
}

export async function remoteConfigAccessToken(env, fetcher) {
  const credentials = env.FIREBASE_REMOTE_CONFIG_JSON;
  if (cached?.credentials === credentials && cached.expires > Date.now() + 60_000) return cached.token;
  let assertion;
  try {
    const service = JSON.parse(credentials);
    if (service.project_id !== project || service.client_email !== account) throw Error();
    const key = await importPKCS8(service.private_key, 'RS256');
    assertion = await new SignJWT({scope:'https://www.googleapis.com/auth/firebase.remoteconfig'})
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
  cached = {credentials, token:data.access_token, expires:Date.now() + Number(data.expires_in) * 1000};
  return cached.token;
}

export function validEtag(etag) {
  return typeof etag === 'string' && /^(?:"[!\x23-\x29\x2b-\x7e]{1,254}"|[\w.+=:-]{1,256})$/.test(etag);
}

export function remoteConfigClient(fetcher, token) {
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
