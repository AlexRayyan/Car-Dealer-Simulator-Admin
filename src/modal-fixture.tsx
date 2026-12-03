import {useState} from 'react';import {Modal} from './ui';
export function ModalFixture(){
 const [outer,setOuter]=useState(false),[inner,setInner]=useState(false),[busy,setBusy]=useState(false);
 return <div className="app dark"><main><div style={{height:650}}/><button onClick={()=>setOuter(true)}>Open player</button><div style={{height:1800}}/>
 {outer&&<Modal title="Player details" wide onClose={()=>{setInner(false);setOuter(false)}}><button onClick={()=>setInner(true)}>Open adjustment</button>{Array.from({length:50},(_,i)=><p key={i}>Player details row {i+1}</p>)}<button>Last detail</button>
 {inner&&<Modal title="Adjustment review" busy={busy} onClose={()=>setInner(false)}><button onClick={()=>setBusy(b=>!b)}>{busy?'Finish saving':'Begin saving'}</button>{Array.from({length:40},(_,i)=><p key={i}>Review row {i+1}</p>)}</Modal>}</Modal>}</main></div>
}
