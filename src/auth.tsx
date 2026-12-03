import {useEffect,useState} from 'react';
import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onIdTokenChanged,type User} from 'firebase/auth';
const env=import.meta.env;
const config={apiKey:env.VITE_FIREBASE_API_KEY||'AIzaSyBPrgeBKwKYvhnMteTHNv27E4o3MctZQSk',authDomain:env.VITE_FIREBASE_AUTH_DOMAIN||'car-dealer-simulator-5e5c0.firebaseapp.com',projectId:env.VITE_FIREBASE_PROJECT_ID||'car-dealer-simulator-5e5c0',appId:env.VITE_FIREBASE_APP_ID||'1:604011512238:web:8cf38e2e0492f06096c83f'};
const configured=Object.values(config).every(v=>typeof v==='string'&&v.trim().length>0);
const auth=configured?getAuth(initializeApp(config)):null;
export function useIdentity(){
 const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const demo=import.meta.env.MODE==='test';
 useEffect(()=>{if(demo||!auth){setReady(true);return;}return onIdTokenChanged(auth,u=>{if(u&&(!u.emailVerified||u.email?.toLowerCase()!=='sayyedrayyan7@gmail.com')){setUser(null);setError('Access denied. Use the authorized administrator account.');void signOut(auth!).catch(()=>setError('Access denied. Unable to clear session.'));}else{setUser(u);}setReady(true);},()=>{setUser(null);setReady(true);setError('Unable to verify identity.');});},[demo]);
 async function login(){if(!auth||busy)return;setBusy(true);setError('');try{await signInWithPopup(auth,new GoogleAuthProvider());}catch{setError('Sign-in cancelled or failed. Try again.');}finally{setBusy(false);}}
 async function logout(){if(!auth||busy)return;setBusy(true);setError('');try{await signOut(auth);}catch{setError('Logout failed. Try again.');}finally{setBusy(false);}}
 return {user,ready,busy,error,login,logout,demo};
}
