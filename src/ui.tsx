import {useEffect,useLayoutEffect,useId,useRef,useState,type ReactNode,type ButtonHTMLAttributes} from 'react';
// Native modal dialogs make the background inert, but do not lock document scrolling.
const openDialogs=new Set<HTMLDialogElement>();
let savedScroll:{x:number;y:number}|null=null;
function lockDocument(dialog:HTMLDialogElement){
 if(openDialogs.size===0){
  savedScroll={x:window.scrollX,y:window.scrollY};
  document.documentElement.classList.add('modal-scroll-lock');
 }
 openDialogs.add(dialog);
}
function unlockDocument(dialog:HTMLDialogElement){
 if(!openDialogs.delete(dialog)||openDialogs.size)return;
 document.documentElement.classList.remove('modal-scroll-lock');
 const scroll=savedScroll;savedScroll=null;
 if(scroll)window.scrollTo({left:scroll.x,top:scroll.y,behavior:'auto'});
}
export function Modal({title,children,onClose,busy=false,wide=false}:{title:string;children:ReactNode;onClose:()=>void;busy?:boolean;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 useLayoutEffect(()=>{
  const el=ref.current;if(!el)return;
  const previous=document.activeElement;
  lockDocument(el);
  try{el.showModal();el.querySelector<HTMLElement>('[data-dialog-autofocus]')?.focus({preventScroll:true})}catch(error){unlockDocument(el);throw error}
  return ()=>{
   if(el.open)el.close();
   unlockDocument(el);
   if(previous instanceof HTMLElement&&previous.isConnected&&(!openDialogs.size||Array.from(openDialogs).some(d=>d.contains(previous))))previous.focus({preventScroll:true});
  };
 },[]);
 return <dialog ref={ref} className={'modal'+(wide?' modal-wide':'')} aria-labelledby={id} aria-busy={busy||undefined} onCancel={e=>{e.preventDefault();e.stopPropagation();if(e.target!==e.currentTarget||Array.from(openDialogs)[openDialogs.size-1]!==ref.current)return;if(!busy)onClose()}}><div className="modal-head"><h2 id={id}>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><UiIcon name="x"/></button></div><div className="modal-body" tabIndex={0} aria-label={title+' content'}>{children}</div></dialog>;
}
export function Status({value}:{value:string}){const style=value==='verified'?'ready':value==='rejected'?'cancelled':value==='attempted'?'draft':['draft','ready','cancelled'].includes(value)?value:'neutral';const title=['attempted','verified','rejected','unverified','draft','ready','cancelled'].includes(value)?value.charAt(0).toUpperCase()+value.slice(1):value;return <span className={'status-chip '+style}>{title}</span>}
export function Toast({message,onClose}:{message:string;onClose:()=>void}){const ref=useRef(onClose);ref.current=onClose;useEffect(()=>{const timer=setTimeout(()=>ref.current(),6500);return()=>clearTimeout(timer)},[message]);return <div className="toast" role="status"><span className="toast-mark" aria-hidden="true"><UiIcon name="check"/></span><div>{message}</div><button aria-label="Dismiss notification" onClick={onClose}>×</button></div>}
export function Empty({title,children}:{title:string;children:ReactNode}){return <div className="empty-state"><span className="empty-icon" aria-hidden="true"><UiIcon name="database" size={26}/></span><strong>{title}</strong><p>{children}</p></div>}
export function useReviewState(){const [busy,setBusy]=useState(false);return {busy,setBusy};}

const iconPaths:Record<string,string>={flask:'M9 3h6 M10 3v7L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3 M7 15h10',warning:'M12 3 2 21h20L12 3z M12 9v5 M12 17h.01',plus:'M12 5v14 M5 12h14',x:'M6 6l12 12 M18 6 6 18',refresh:'M20 11a8 8 0 0 0-14-5L3 9 M3 3v6h6 M4 13a8 8 0 0 0 14 5l3-3 M21 21v-6h-6',eye:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',edit:'M4 20h4L20 8l-4-4L4 16z M14 6l4 4',ticket:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M12 5v14',gift:'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C4 8 5 1 9 4z M12 8c8 0 7-7 3-4z',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',bolt:'M13 2 4 14h7l-1 8 10-12h-7z',user:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2',filter:'M3 5h18l-7 8v6l-4 2v-8z',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',monitor:'M3 4h18v13H3z M8 21h8 M12 17v4',info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 11v5 M12 8h.01',award:'M12 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M7 14l-2 8 7-3 7 3-2-8',list:'M4 5h16 M4 12h16 M4 19h16',logout:'M10 4H4v16h6 M9 12h12 M17 8l4 4-4 4',car:'M3 16v-5l3-5h12l3 5v5 M3 12h18 M5 16v2 M19 16v2 M6 14h2 M16 14h2',shield:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M9 12l2 2 4-4',users:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M20 21v-2a4 4 0 0 0-3-4',wallet:'M4 6h16v14H4z M4 6l11-3 2 3 M20 11h-5v4h5',database:'M4 6c0-5 16-5 16 0s-16 5-16 0z M4 6v12c0 5 16 5 16 0V6 M4 12c0 5 16 5 16 0',pause:'M9 5H6v14h3z M18 5h-3v14h3z',sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',moon:'M20 15A9 9 0 0 1 9 4 9 9 0 1 0 20 15z',arrow:'M5 12h14 M13 6l6 6-6 6',search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M16 16l4 4',chevron:'M7 10l5 5 5-5',google:'M20 12h-8 M20 12a8 8 0 1 1-2.5-5.8',chart:'M4 4v16h16 M7 15l4-4 3 2 5-7',check:'M5 12l4 4L19 6'};
export function UiIcon({name,size=20}:{name:string;size?:number}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]||iconPaths.chart}/></svg>}
export function Skeleton({rows=3}:{rows?:number}){return <div className="skeleton-stack" aria-hidden="true">{Array.from({length:rows},(_,i)=><span className="skeleton-bar" key={i}/>)}</div>}

export function Action({icon,children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{icon:string;children?:ReactNode}){return <button {...props} className={'action-button '+(props.className||'')}><UiIcon name={icon} size={17}/>{children}</button>}
export function SectionHead({icon,title,description,children}:{icon:string;title:string;description?:string;children?:ReactNode}){return <div className="panel-heading section-head"><div className="section-identity"><span className="section-icon"><UiIcon name={icon}/></span><div><h2>{title}</h2>{description&&<p>{description}</p>}</div></div>{children&&<div className="section-tools">{children}</div>}</div>}
export function Identity({name,subtitle}:{name:string;subtitle?:string}){return <div className="identity-cell"><span className="identity-avatar" aria-hidden="true">{name.trim().slice(0,2).toUpperCase()||'?'}</span><div><strong>{name}</strong>{subtitle&&<small>{subtitle}</small>}</div></div>}
