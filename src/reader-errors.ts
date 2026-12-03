const messages:Record<string,string>={
 CONFIG_MISSING:'Firestore reader secret is missing. Check the Worker configuration.',
 READER_CONFIG_INVALID:'Firestore reader configuration is invalid. Verify the reader service account and its JSON secret.',
 READER_KEY_REJECTED:'Google rejected the reader service account credentials. Verify that the active key has not been revoked and that the service account is enabled.',
 READER_AUTH_UNAVAILABLE:'Google authentication is temporarily unavailable. Try Refresh.',
 READER_AUTH_FAILED:'Unable to obtain the reader access token. Check the reader service account configuration.',
 READER_TOKEN_REJECTED:'Firestore rejected the reader access token after a retry. Check the service account credentials.',
 READER_PERMISSION_DENIED:'Firestore denied the reader service account access. Verify its Cloud Datastore Viewer role in the correct Firebase project.',
 FIRESTORE_RATE_LIMITED:'Firestore request limit reached. Try again later.',
 READER_RUNTIME_ERROR:'The server could not initialize the Firestore request. Contact the administrator.',
 FIRESTORE_NETWORK_ERROR:'The server could not connect to Firestore. Try Refresh.',
 FIRESTORE_UNAVAILABLE:'Firestore is temporarily unavailable. Try Refresh.',
 FIRESTORE_REQUEST_REJECTED:'Firestore rejected the request. Check the database configuration.',
 READ_FAILED:'Unable to retrieve player data. Try Refresh.'
};
export async function readerError(response:Response,fallback:string){const d=await response.json().catch(()=>null);if(response.status===401||response.status===403)return 'Session unauthorized. Sign in again.';const code=typeof d?.code==='string'?d.code:'';return Object.prototype.hasOwnProperty.call(messages,code)?messages[code]+' ('+code+')':fallback;}
