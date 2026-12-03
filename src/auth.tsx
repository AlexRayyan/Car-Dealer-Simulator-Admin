import {useEffect,useState} from 'react';
import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onIdTokenChanged,type User} from 'firebase/auth';
const env=import.meta.env;
const config={apiKey:env.VITE_FIREBASE_API_KEY||'AIzaSyCgGmx48lXrtUUYiSVVAWe2Lam1QdbJmto',authDomain:env.VITE_FIREBASE_AUTH_DOMAIN||'car-dealer-simulator-3aa57.firebaseapp.com',projectId:env.VITE_FIREBASE_PROJECT_ID||'car-dealer-simulator-3aa57',appId:env.VITE_FIREBASE_APP_ID||'1:721395550765:web:325b73e7ac169bbda346a4'};
const configured=Object.values(config).every(v=>typeof v==='string'&&v.trim().length>0);
const auth=configured?getAuth(initializeApp(config)):null;
export function useIdentity(){
 const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const demo=import.meta.env.MODE==='test';
 useEffect(()=>{
 if(demo||!auth){setReady(true);return;}
 let generation=0;
 const unsubscribe=onIdTokenChanged(auth,async u=>{
 const current=++generation;setUser(null);setReady(false);
 try{
 if(!u)return;
 const token=await u.getIdToken();
 const response=await fetch('/api/session',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
 if(!response.ok)throw Error(response.status===403?'Access denied. Use the authorized administrator account.':'Unable to verify administrator session.');
 const result=await response.json();
 if(result.authorized!==true)throw Error('Administrator verification failed.');
 if(current===generation){setUser(u);setError('');}
 }catch(e){if(current===generation){setError(e instanceof Error?e.message:'Verification failed.');}}
 finally{if(current===generation)setReady(true);}
 },()=>{generation++;setUser(null);setReady(true);setError('Unable to verify identity.');});
 return ()=>{generation++;unsubscribe();};
 },[demo]);
 async function login(){if(!auth||busy)return;setBusy(true);setError('');try{await signInWithPopup(auth,new GoogleAuthProvider());}catch{setError('Sign-in cancelled or failed. Try again.');}finally{setBusy(false);}}
 async function logout(){if(!auth||busy)return;setBusy(true);setError('');try{await signOut(auth);}catch{setError('Logout failed. Try again.');}finally{setBusy(false);}}
 return {user,ready,busy,error,login,logout,demo};
}
