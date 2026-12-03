import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
export function Modal({title,children,onClose,busy=false,wide=false}:{title:string;children:ReactNode;onClose:()=>void;busy?:boolean;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>{el?.close()}},[]);
 return <dialog ref={ref} className={'modal'+(wide?' modal-wide':'')} aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!busy)onClose()}}><div className="modal-head"><h2 id={id}>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button></div><div className="modal-body">{children}</div></dialog>;
}
export function Status({value}:{value:string}){return <span className={'status-chip '+(['draft','ready','cancelled'].includes(value)?value:'neutral')}>{value==='ready'?'Ready':value==='cancelled'?'Cancelled':value==='draft'?'Draft':value}</span>}
export function Toast({message,onClose}:{message:string;onClose:()=>void}){const ref=useRef(onClose);ref.current=onClose;useEffect(()=>{const timer=setTimeout(()=>ref.current(),6500);return()=>clearTimeout(timer)},[message]);return <div className="toast" role="status"><span aria-hidden="true">✓</span><div>{message}</div><button aria-label="Dismiss notification" onClick={onClose}>×</button></div>}
export function Empty({title,children}:{title:string;children:ReactNode}){return <div className="empty-state"><span aria-hidden="true">◇</span><strong>{title}</strong><p>{children}</p></div>}
export function useReviewState(){const [busy,setBusy]=useState(false);return {busy,setBusy};}
