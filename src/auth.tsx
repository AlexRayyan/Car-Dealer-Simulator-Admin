import {useEffect,useState} from 'react';
import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onIdTokenChanged,type User} from 'firebase/auth';
const env=import.meta.env;
const config={apiKey:env.VITE_FIREBASE_API_KEY,authDomain:env.VITE_FIREBASE_AUTH_DOMAIN,projectId:env.VITE_FIREBASE_PROJECT_ID,appId:env.VITE_FIREBASE_APP_ID};
const configured=Object.values(config).every(v=>typeof v==='string'&&v.trim().length>0);
const auth=configured?getAuth(initializeApp(config)):null;
export function AdminIdentity(){
 const [user,setUser]=useState<User|null>(null);const [status,setStatus]=useState('Checking identity…');const [busy,setBusy]=useState(false);
 useEffect(()=>{if(!auth){setStatus('Firebase is not configured. Demo only.');return;}return onIdTokenChanged(auth,async u=>{setUser(u);setStatus(u?'Google identity verified. Live administrator authorization is not enabled.':'Not signed in.');},()=>setStatus('Unable to verify identity.'));},[]);
 async function login(){if(!auth||busy)return;setBusy(true);try{await signInWithPopup(auth,new GoogleAuthProvider());}catch{setStatus('Sign-in was cancelled or failed. Try again.');}finally{setBusy(false);}}
 async function logout(){if(!auth||busy)return;setBusy(true);try{await signOut(auth);}catch{setStatus('Sign-out failed. Try again.');}finally{setBusy(false);}}
 return <section><h2>Administrator identity</h2><p role="status">{status}</p>{user&&<p>{user.email}</p>}{auth&&<button disabled={busy} onClick={user?logout:login}>{busy?'Processing…':user?'Sign out':'Sign in with Google'}</button>}<p>Live player access and writes are disabled. Google identity alone does not grant administrator access.</p></section>;
}
