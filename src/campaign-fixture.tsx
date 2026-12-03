import {useState} from 'react';
import {AdminDrafts,type Payload} from './admin-drafts';
type Item={id:string;actor:string;payload:Payload;createdAt:string;status:string;action:string;parentId:string|null;rootId:string};
const records:Item[]=[];
const request=async(path:string,body?:unknown)=>{
 if(path==='/status')return {enabled:true,delivery:false};
 if(!body)return {records:[...records],nextCursor:null};
 const x=body as {id:string;payload:Payload;parentId?:string;action?:string};
 if(x.payload.title==='FAIL_TEST')throw Error('Simulated storage failure');
 const parent=records.find(r=>r.id===x.parentId);
 if(parent&&records.some(r=>r.parentId===parent.id))throw Error('Record has a newer revision');
 if(!parent&&x.payload.type==='voucher'&&records.some(r=>r.payload.type==='voucher'&&r.payload.title===x.payload.title))throw Error('Voucher code already reserved.');
 const row={id:x.id,actor:'synthetic-admin',payload:x.payload,createdAt:new Date().toISOString(),status:x.action==='ready'?'ready':x.action==='cancel'?'cancelled':'draft',action:x.action||'create',parentId:parent?.id||null,rootId:parent?.rootId||x.id};
 records.unshift(row);return {id:row.id,status:row.status,delivery:false};
};
export function CampaignFixture(){const [page,setPage]=useState<'Vouchers'|'Rewards'|'Announcements'|'Audit logs'>('Vouchers');return <div className="app dark"><aside><nav aria-label="Fixture navigation">{(['Vouchers','Rewards','Announcements','Audit logs'] as const).map(p=><button key={p} onClick={()=>setPage(p)}>{p}</button>)}</nav></aside><main><AdminDrafts key={page} page={page} request={request}/></main></div>}
