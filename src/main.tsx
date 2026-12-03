import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {PlayerBrowser} from './players';
import {Campaigns} from './campaigns';
import {AdminIdentity} from './auth';
const pages=['Dashboard','Players','Vouchers','Rewards','Announcements','Audit logs','Settings'] as const;
type Page=typeof pages[number];
const paths:Record<Page,string>={Dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',Players:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M20 21v-2a4 4 0 0 0-3-4',Vouchers:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M12 5v14',Rewards:'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C4 8 5 1 9 4z M12 8c8 0 7-7 3-4z',Announcements:'M3 10v4h4l12 5V5L7 10z M7 14l2 7', 'Audit logs':'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4',Settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2'};
function NavIcon({page}:{page:Page}){return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[page]}/></svg>}


function App(){const [page,setPage]=useState<Page>('Dashboard');const [dark,setDark]=useState(()=>localStorage.getItem('cds-theme')!=='light');
return <div className={dark?'app dark':'app'}><aside><div className="brand"><span className="brand-mark">CD</span><div><h2>Dealer Admin</h2><small>Car Dealer Simulator</small></div></div><nav aria-label="Admin navigation">{pages.map(p=><button key={p} aria-current={p===page?'page':undefined} className={p===page?'active':''} onClick={()=>{setPage(p)}}><NavIcon page={p}/>{p}</button>)}</nav><div className="side-status">Demo workspace</div></aside><main><header><div><small>ADMINISTRATION / {page.toUpperCase()}</small><h1>{page}</h1></div><button onClick={()=>{localStorage.setItem('cds-theme',dark?'light':'dark');setDark(!dark)}}>{dark?'Light mode':'Dark mode'}</button></header><div className="notice">Demo workspace · No connection to production Firebase · Real mutations disabled</div>{page==='Dashboard'?<><section className="metrics">{[['Demo players','32'],['Demo cash','945,600'],['Data source','Demo'],['Live writes','Disabled']].map(([label,value])=><article key={label}><small>{label}</small><h2>{value}</h2></article>)}</section><h2 className="section-title">Quick actions</h2><section className="quick-actions">{(['Players','Vouchers','Rewards','Announcements'] as Page[]).map(p=><button key={p} onClick={()=>setPage(p)}><NavIcon page={p}/><strong>{p}</strong><span>Open module →</span></button>)}</section></>:page==='Players'?<PlayerBrowser/>:page==='Vouchers'||page==='Rewards'||page==='Announcements'||page==='Audit logs'?<Campaigns key={page} page={page}/>:<article><AdminIdentity/></article>}</main></div>}
createRoot(document.getElementById('root')!).render(<App/>);
