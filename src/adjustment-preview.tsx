import {Modal,Toast,Action,UiIcon} from './ui';
import {DraftSubmit} from './admin-drafts';
import {useState} from 'react';
import {previewAdjustment} from './adjustment-validation';
type Target={id:string;email:string|null;money:number|null;currentEnergy:number|null;saveReadable:boolean};
export function AdjustmentPreview({player}:{player:Target}){
 const [open,setOpen]=useState(false),[kind,setKind]=useState<'cash'|'energy'>('cash'),[direction,setDirection]=useState<'add'|'deduct'>('add'),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[inform,setInform]=useState(true),[message,setMessage]=useState(''),[confirmed,setConfirmed]=useState(false),[saving,setSaving]=useState(false),[toast,setToast]=useState('');
 const result=previewAdjustment({kind,direction,amount,reason,inform,message,balance:kind==='cash'?player.money:player.currentEnergy,eligible:player.saveReadable&&!!player.email});
 function reset(){setConfirmed(false)}
 if(!open)return <Action icon="wallet" className="primary" onClick={()=>setOpen(true)} disabled={!player.saveReadable||!player.email}>Preview cash / energy adjustment</Action>;
 return <section className="adjustment"><h3 className="detail-section-title"><UiIcon name="wallet" size={18}/> Cash and energy management</h3><p>Prepare an administrative draft. No reward is sent and no save is edited.</p><form className="campaign-form" onSubmit={e=>{e.preventDefault();if(result.ok)setConfirmed(true)}}>
 <label>Resource<select value={kind} onChange={e=>{setKind(e.target.value as 'cash'|'energy');reset()}}><option value="cash">Cash</option><option value="energy">Energy</option></select></label>
 <label>Operation<select value={direction} onChange={e=>{setDirection(e.target.value as 'add'|'deduct');reset()}}><option value="add">Add</option><option value="deduct">Deduct</option></select></label>
 <label>Amount<input type="number" min="1" step="1" required value={amount} onChange={e=>{setAmount(e.target.value);reset()}}/></label>
 <label>Reason<input required maxLength={250} value={reason} onChange={e=>{setReason(e.target.value);reset()}}/></label>
 <label className="check"><input type="checkbox" checked={inform} onChange={e=>{setInform(e.target.checked);reset()}}/>Inform Player</label>
 {inform&&<label className="wide">In-game message<textarea required maxLength={500} value={message} onChange={e=>{setMessage(e.target.value);reset()}}/></label>}
 {result.ok?<div className="wide"><p>Current snapshot: {result.before.toLocaleString()} → Estimated balance: {result.after.toLocaleString()}</p><p>Actual result must be validated against the latest game balance and energy cap when delivered.</p></div>:<p className="wide">{result.error}</p>}
 <div className="wide toolbar"><Action icon="eye" className="primary" type="submit" disabled={!result.ok}>Review adjustment</Action><button type="button" onClick={()=>{setOpen(false);reset()}}>Cancel</button></div></form>
 {confirmed&&result.ok&&player.email&&<Modal title="Adjustment review" busy={saving} onClose={()=>setConfirmed(false)}><h3>Review — not submitted</h3><p>Target: {player.email}</p><p>{direction==='add'?'+':'−'}{result.amount.toLocaleString()} {kind}</p><p>Reason: {reason.trim()}</p><p>Notify player: {inform?'Yes':'No'}</p>{inform&&<div className="popup"><small>IN-GAME POPUP PREVIEW</small><h3>Account adjustment</h3><p>{message}</p></div>}<DraftSubmit key={JSON.stringify([player.id,kind,direction,amount,reason,inform,message])} payload={{type:'adjustment',target:player.email,title:'Balance adjustment',resource:kind,amount:result.amount,direction,reason:reason.trim(),inform,message:inform?message:''}} onBusy={setSaving} onSaved={()=>{setConfirmed(false);setAmount('');setReason('');setMessage('');setToast('Adjustment draft saved. No game delivery.')}}/></Modal>}{toast&&<Toast message={toast} onClose={()=>setToast('')}/>}
 </section>;
}
