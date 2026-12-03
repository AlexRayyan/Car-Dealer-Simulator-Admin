import {AdjustmentPreview} from './adjustment-preview';
import {useEffect,useRef,useState} from 'react';
import type {User} from 'firebase/auth';
type Player={id:string;email:string|null;lastCloudSaveUtc:number|null;lastLoginUtc:number|null;appVersion:string|null;inventoryCount:number|null;deliveryCount:number|null;userName:string|null;money:number|null;currentEnergy:number|null;playerLevel:number|null;currentXP:number|null;currentDay:number|null;saveReadable:boolean};
type Result={players:Player[];nextCursor:string|null};
export function LivePlayers({user}:{user:User}){
 const [input,setInput]=useState(''),[email,setEmail]=useState(''),[cursors,setCursors]=useState<string[]>(['']),[page,setPage]=useState(0),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[selected,setSelected]=useState<Player|null>(null);
 const [sort,setSort]=useState('default');
 const cache=useRef(new Map<string,{data:Result,time:number}>());
 const cursor=cursors[page]||'';
 useEffect(()=>{
 const controller=new AbortController();let active=true;
 const key=JSON.stringify([email,cursor]);setSelected(null);setError('');
 const old=cache.current.get(key);
 if(old&&Date.now()-old.time<60000){setResult(old.data);setBusy(false);return;}
 setBusy(true);setResult(null);
 (async()=>{try{
 const params=new URLSearchParams();if(email)params.set('id',email);else if(cursor)params.set('cursor',cursor);
 const token=await user.getIdToken();if(!active)return;
 const r=await fetch('/api/players?'+params,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
 if(!r.ok){const detail=await r.json().catch(()=>null);throw Error(r.status===401||r.status===403?'Session unauthorized. Sign in again.':detail?.code==='CONFIG_MISSING'?'Firestore credentials missing. Configure the Worker secret.':'Unable to retrieve player data. Try Refresh.');}
 const data:Result=await r.json();if(!Array.isArray(data.players))throw Error('Invalid player response.');
 if(active){if(cache.current.size>=10)cache.current.delete(cache.current.keys().next().value!);cache.current.set(key,{data,time:Date.now()});setResult(data);}
 }catch(e){if(active)setError(e instanceof Error?e.message:'Player request failed.');}finally{if(active)setBusy(false);}})();
 return ()=>{active=false;controller.abort()};
 },[user,email,cursor,refresh]);
 const fmt=(v:number|null)=>v==null?'Unavailable':v.toLocaleString();
 const date=(v:number|null)=>v==null?'Unavailable':new Date(v*1000).toLocaleString();
 const sorted=[...(result?.players||[])];if(sort==='name')sorted.sort((a,b)=>(a.userName||a.id).localeCompare(b.userName||b.id));else if(sort==='cash'||sort==='level'||sort==='energy'){const key=sort==='cash'?'money':sort==='level'?'playerLevel':'currentEnergy';sorted.sort((a,b)=>(b[key]??-Infinity)-(a[key]??-Infinity));}
 return <article><form className="toolbar" onSubmit={e=>{e.preventDefault();setEmail(input.trim());setCursors(['']);setPage(0)}}><input aria-label="Search player email or ID" placeholder="Exact email or account ID" type="text" value={input} onChange={e=>setInput(e.target.value)}/><button type="submit" disabled={busy}>Search</button><button type="button" disabled={busy} onClick={()=>{setInput('');setEmail('');setCursors(['']);setPage(0)}}>Clear</button><button type="button" disabled={busy} onClick={()=>{cache.current.clear();setRefresh(n=>n+1)}}>Refresh</button><select aria-label="Sort current page" value={sort} onChange={e=>setSort(e.target.value)}><option value="default">Default order</option><option value="name">Name</option><option value="cash">Highest cash</option><option value="level">Highest level</option><option value="energy">Highest energy</option></select></form><p>Live Firestore · Read-only · Up to 20 players per page · Sorting applies to current page</p>{busy&&<p role="status">Loading players…</p>}{error&&<p role="alert">{error}</p>}{result&&<><div className="scroll"><table><thead><tr>{['Player','Level','Cash','Energy',''].map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{sorted.map(p=><tr key={p.id}><td>{p.userName||p.email||'Account ID'}<small>{p.email?(p.userName?p.email:'Name not recorded'):'ID: '+p.id}</small></td><td>{fmt(p.playerLevel)}</td><td>{fmt(p.money)}</td><td>{fmt(p.currentEnergy)}</td><td><button onClick={()=>setSelected(p)}>View</button></td></tr>)}</tbody></table></div>{!result.players.length&&<p>No players found.</p>}<div className="toolbar"><button disabled={page===0||busy} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1}</span><button disabled={!result.nextCursor||busy} onClick={()=>{setCursors(c=>[...c.slice(0,page+1),result.nextCursor!]);setPage(p=>p+1)}}>Next</button></div></>}{selected&&<section><h2>{selected.userName||selected.email||'Account details'}</h2><p>{selected.email||'Account ID: '+selected.id}</p><p>{selected.saveReadable?'Readable cloud save':'No readable cloud save'}</p><dl>{[['Last cloud save',date(selected.lastCloudSaveUtc)],['Last login',date(selected.lastLoginUtc)],['App version',selected.appVersion||'Unavailable']].map(([k,v])=><div className="detail" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{!selected.saveReadable&&<p>Save unavailable or unreadable.</p>}<dl>{[['Cash',selected.money],['Energy',selected.currentEnergy],['Level',selected.playerLevel],['XP',selected.currentXP],['Day',selected.currentDay],['Parked vehicles',selected.inventoryCount],['Active deliveries',selected.deliveryCount]].map(([k,v])=><div key={String(k)} className="detail"><dt>{k}</dt><dd>{fmt(v as number|null)}</dd></div>)}</dl><AdjustmentPreview key={selected.id} player={selected}/> <button onClick={()=>setSelected(null)}>Close</button></section>}</article>;
}
