import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {PlayerBrowser} from './players';
import {Campaigns} from './campaigns';
const pages=['Dashboard','Players','Vouchers','Rewards','Announcements','Audit logs','Settings'] as const;
type Page=typeof pages[number];

function App(){const [page,setPage]=useState<Page>('Dashboard');const [dark,setDark]=useState(()=>localStorage.getItem('cds-theme')!=='light');
return <div className={dark?'app dark':'app'}><aside><h2>CDS <small>ADMIN</small></h2><p>Dealership operations</p><nav>{pages.map(p=><button key={p} className={p===page?'active':''} onClick={()=>{setPage(p)}}>{p}</button>)}</nav></aside><main><header><div><small>ADMINISTRATION / {page.toUpperCase()}</small><h1>{page}</h1></div><button onClick={()=>{localStorage.setItem('cds-theme',dark?'light':'dark');setDark(!dark)}}>{dark?'Light mode':'Dark mode'}</button></header><div className="notice">Demo workspace · No connection to production Firebase · Real mutations disabled</div>{page==='Dashboard'?<><section className="metrics">{[['Demo players','32'],['Demo cash','945,600'],['Active campaigns','0'],['Pending actions','0']].map(([label,value])=><article key={label}><small>{label}</small><h2>{value}</h2></article>)}</section><article><h2>Player management</h2><p>Explore the existing save schema with synthetic player records.</p><button onClick={()=>setPage('Players')}>View players</button></article></>:page==='Players'?<PlayerBrowser/>:page==='Vouchers'||page==='Rewards'||page==='Announcements'||page==='Audit logs'?<Campaigns key={page} page={page}/>:<article><h2>{page}</h2><p>{page==='Settings'?'Production authentication and backend configuration are not connected.':'This module is reserved for secure backend integration. No live actions are available.'}</p></article>}</main></div>}
createRoot(document.getElementById('root')!).render(<App/>);
