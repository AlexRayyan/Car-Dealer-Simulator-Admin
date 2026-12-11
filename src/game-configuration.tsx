import {useEffect,useRef,useState} from 'react';
import type {User} from 'firebase/auth';
import {Action,Modal,SectionHead,Skeleton,UiIcon} from './ui';
import {bundledDefaults,descriptions,effectiveGroup,facilityModes,groupDescriptions,legacyDefaults,parseStrictJson,ranges,record,validateConfiguration,type Fields,type Json} from '../shared/game-config.mjs';
import {EconomyPreviews} from './configuration-previews';
import './game-configuration.css';

const modules:Record<string,string>={
 player_config:'Player settings',progression_config:'Progression & XP',economy_config:'Economy & valuation',
 vehicle_generation_config:'Vehicle generation',customer_config:'Customer generation',negotiation_config:'Negotiation',
 rental_config:'Rental economy',repair_config:'Repair shop',paint_config:'Paint shop',facility_unlock_config:'Facility unlocks',
 energy_config:'Energy',combined_order_config:'Combined orders',vehicle_visual_config:'Vehicle surface effects',
 vehicle_catalog:'Vehicle catalog',legacy:'Legacy parameters',history:'History & rollback',calculators:'Economy calculators'
};
type Parameter={defaultValue?:{value?:string};valueType?:string;description?:string};
type Template={
 parameters?:Record<string,Parameter>;
 parameterGroups?:Record<string,{parameters?:Record<string,Parameter>}>;
 version?:{versionNumber?:string;updateTime?:string};
};
type Snapshot={template:Template;etag:string};
type Version={versionNumber:string;updateTime?:string;description?:string};
type Change={path:string;before:Json;after:Json};
type Preview={diff:Change[];confirmationToken:string;revision:string};
type Approval={preview:Preview;request:{etag:string;changes?:Fields;rollbackVersion?:string}};
const demo:Snapshot={etag:'demo',template:{version:{versionNumber:'1'},parameters:Object.fromEntries(
 Object.entries({...bundledDefaults,...legacyDefaults}).filter(([key])=>key!=='vehicle_catalog').map(([key,value])=>[
  key,{valueType:key in legacyDefaults?'NUMBER':'JSON',defaultValue:{value:JSON.stringify(value)},description:groupDescriptions[key]}
 ])
)}};
const facilityLabels=['Sales parking','Rental parking','Repair shop','Repair courtyard','Paint shop','Paint courtyard'];
const label=(key:string)=>key.replace(/([a-z\d])([A-Z])/g,'$1 $2').toLowerCase().replace(/\bxp\b/g,'XP').replace(/^./,c=>c.toUpperCase());
const numberFormat=new Intl.NumberFormat('en-US',{maximumFractionDigits:6});
const percentFields=new Set(['bargainChance','paintConditionVehicleInfluence','paintDeteriorationChance','marketValuePerRentalHour','repairReferenceRate',
 'paintReferenceRate','ageLossRate','demandStep','demandCap','preferredPaintInterestBonus','preferredPaintWillingnessPremium','walkAway']);
const axisLabels:Record<string,string>={x:'Buy + Repair',y:'Buy + Paint',z:'Buy + Repair + Paint',w:'Repair + Paint'};
const show=(value:Json|undefined)=>value===undefined?'—':typeof value==='string'?value:JSON.stringify(value);
const findParameter=(template:Template,key:string)=>template.parameters?.[key]??Object.values(template.parameterGroups??{}).find(g=>g.parameters?.[key])?.parameters?.[key];
function decode(template:Template):Fields{
 return Object.fromEntries(Object.keys(bundledDefaults).flatMap(key=>{
  const json=findParameter(template,key)?.defaultValue?.value;
  return typeof json==='string'?[[key,parseStrictJson(json) as Json]]:[];
 }));
}
function facilityType(id:string){
 return id==='repair_shop'?'Repair shop':id==='paint_shop'?'Paint shop':id.startsWith('ML-1_')?'Repair courtyard':
  id.startsWith('MR-1_')?'Paint courtyard':id.startsWith('RT_')||id.startsWith('MR_')?'Rental parking':'Sales parking';
}
function saveJson(name:string,value:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Numeric({value,onChange,name,min,max,step=1}:{value:number;onChange:(value:number)=>void;name:string;min?:number;max?:number;step?:number|string}){
 return <input type="number" aria-label={name} min={min} max={max} step={step} value={Number.isFinite(value)?(Number.isInteger(value)?value:Number(value.toPrecision(7))):''}
  onChange={event=>onChange(event.currentTarget.valueAsNumber)}/>;
}
function FieldEditor({fields,defaults,onChange,search,path=''}:{fields:Fields;defaults:Fields;onChange:(value:Fields)=>void;search:string;path?:string}){
 const set=(key:string,value:Json)=>onChange({...fields,[key]:value});
 const formatted=(value:Json|undefined,scale:number)=>typeof value==='number'?numberFormat.format(value*scale)+(scale===100?'%':''):show(value);
 return <div className="cfg-fields">{Object.entries(fields).map(([key,value])=>{
  const title=path.endsWith('combinationWeights')?axisLabels[key]??label(key):
   key==='x'?'Minimum':key==='y'?'Maximum':label(key);
  const fieldPath=path?path+'.'+key:key;
  const matches=(title+' '+fieldPath+' '+(descriptions[key]??'')).toLowerCase().includes(search);
  const defaultValue=defaults[key];
  if(record(value))return <details key={key} open={Boolean(search)||undefined} className="cfg-details"><summary>{title}</summary>
   <FieldEditor fields={value} defaults={record(defaultValue)?defaultValue:{}} path={fieldPath} search={matches?'':search} onChange={child=>set(key,child)}/></details>;
  if(!matches)return null;
  if(Array.isArray(value)){
   const knots=value.length===6?[0,20,40,60,80,100]:[0,20,40,60,80,90,95,100];
   return <fieldset className="cfg-curve" key={key}><legend>{title}</legend><small>Effect strength by vehicle or paint condition. 100% must equal zero.</small>
    <div>{value.map((entry,index)=><label key={index}>{knots[index]}% condition
     <input aria-label={knots[index]+'% condition strength'} type="range" min={0} max={1} step={.01} value={Number(entry)}
      onChange={e=>set(key,value.map((n,i)=>i===index?e.currentTarget.valueAsNumber:n))}/>
     <output>{numberFormat.format(Number(entry)*100)}%</output></label>)}</div>
    <Action icon="refresh" onClick={()=>set(key,defaultValue)}>Reset curve</Action></fieldset>;
  }
  if(key==='supportedServices'&&typeof value==='number')return <fieldset className="cfg-curve" key={key}><legend>{title}</legend>
   {Object.values(axisLabels).map((name,index)=><label className="cfg-check" key={name}><input type="checkbox" checked={Boolean(value&(1<<index))}
    onChange={()=>set(key,value^(1<<index))}/>{name}</label>)}</fieldset>;
  const range=ranges[key];
  const scale=percentFields.has(key)?100:1;
  const unit=scale===100?'%':/Multiplier|Floor$|Influence$|Sensitivity$/.test(key)?'×':
   /Price|Expense|Cost|HourlyRate/.test(key)?'$':/Seconds/.test(key)?'s':/Hours/.test(key)?'h':/mileagePerRentalHour/i.test(key)?'km/h':'';
  return <div className="cfg-field" key={key}><label><strong>{title}{unit&&' ('+unit+')'}</strong>
   {typeof value==='boolean'?<input type="checkbox" checked={value} onChange={e=>set(key,e.currentTarget.checked)}/>:
    typeof value==='number'?<Numeric value={value*scale} name={title+(unit?' ('+unit+')':'')} min={range?.[0]===undefined?undefined:range[0]*scale}
      max={range?.[1]===undefined?undefined:range[1]*scale} step={range?.[2]?1:'any'} onChange={n=>set(key,n/scale)}/>:
    <input value={String(value??'')} onChange={e=>set(key,e.currentTarget.value)}/>}</label>
   {descriptions[key]&&<small>{descriptions[key]}</small>}{key==='startingMoney'&&<small>In-game dollars; applied only to newly initialized profiles.</small>}{key==='startingEnergy'&&<small>Energy points; existing saved balances are retained.</small>}
   <small>Bundled {formatted(defaultValue,scale)}{range&&' · '+formatted(range[0],scale)+' to '+formatted(range[1],scale)}</small>
   {defaultValue!==undefined&&<button type="button" className="cfg-reset" onClick={()=>set(key,defaultValue)}>Reset field</button>}</div>;
 })}</div>;
}
function FacilityEditor({rows,onChange,search}:{rows:Fields[];onChange:(rows:Fields[])=>void;search:string}){
 const [filter,setFilter]=useState('');
 const set=(id:string,field:string,value:Json)=>onChange(rows.map(row=>row.id===id?{...row,[field]:value}:row));
 const parents=rows.filter(row=>!['Sales parking','Rental parking'].includes(facilityType(String(row.id))));
 return <><label>Facility group <select value={filter} onChange={e=>setFilter(e.currentTarget.value)}><option value="">All facilities</option>
  {facilityLabels.map(item=><option key={item}>{item}</option>)}</select></label>
  <p className="cfg-count">{rows.filter(row=>(!filter||facilityType(String(row.id))===filter)&&String(row.id).toLowerCase().includes(search)).length} of {rows.length} facility definitions</p><div className="cfg-table" tabIndex={0} aria-label="Facility rules"><table><thead><tr><th>Facility</th><th>Available</th><th>Mode</th><th>Unlock level</th><th>Price ($)</th><th>Parent facility</th></tr></thead>
   <tbody>{facilityLabels.filter(group=>!filter||group===filter).flatMap(group=>{
    const matching=rows.filter(row=>facilityType(String(row.id))===group&&String(row.id).toLowerCase().includes(search));
    return matching.length?[<tr key={group}><th colSpan={6} className="cfg-group-row">{group}</th></tr>,...matching.map(row=>{
     const id=String(row.id), courtyard=group.includes('courtyard');
     const lockedMode=courtyard&&['ML-1_0','ML-1_3','MR-1_0','MR-1_3'].includes(id);
     return <tr key={id}><th scope="row">{id}</th><td><input type="checkbox" aria-label={id+' available'} checked={row.available===true} disabled={lockedMode}
      onChange={e=>set(id,'available',e.currentTarget.checked)}/></td><td><select aria-label={id+' unlock mode'} value={String(row.mode)} disabled={lockedMode}
       onChange={e=>onChange(rows.map(item=>item.id===id?{...item,mode:e.currentTarget.value,
        level:['Default','Parent'].includes(e.currentTarget.value)?1:item.level,cost:e.currentTarget.value==='Purchase'?Math.max(1,Number(item.cost)):0}:item))}>
       {facilityModes.map(mode=><option key={mode}>{mode}</option>)}</select></td>
      <td><Numeric name={id+' unlock level'} value={Number(row.level)} min={1} max={1000} onChange={value=>set(id,'level',value)}/></td>
      <td><Numeric name={id+' purchase price'} value={Number(row.cost)} min={0} onChange={value=>set(id,'cost',value)}/></td>
      <td><select aria-label={id+' parent facility'} value={String(row.parentId??'')} disabled={courtyard} onChange={e=>set(id,'parentId',e.currentTarget.value||null)}>
      <option value="">None</option>{parents.filter(p=>p.id!==id).map(p=><option key={String(p.id)}>{String(p.id)}</option>)}</select></td></tr>;
    })]:[];
   })}</tbody></table></div></>;
}
function CatalogEditor({rows,onChange,search,readOnly}:{rows:Fields[];onChange:(rows:Fields[])=>void;search:string;readOnly:boolean}){
 const installed=new Map((bundledDefaults.vehicle_catalog as Fields[]).map(row=>[row.carID,row]));
 const set=(id:Json,field:string,value:Json)=>onChange(rows.map(row=>row.carID===id?{...row,[field]:value}:row));
 return <fieldset className="cfg-catalog" disabled={readOnly}><div className="cfg-table" tabIndex={0} aria-label="Vehicle catalog"><table><thead>
  <tr><th>Model</th><th>Base price ($)</th><th>Unlock level</th><th>Delivery (min)</th><th>Spawn weight</th><th>Available</th></tr></thead><tbody>
  {rows.filter(row=>(row.carID+' '+row.carName).toLowerCase().includes(search)).map(row=>{
   const name=String(row.carName), prefab=installed.get(row.carID)?.prefabId;
   return <tr key={String(row.carID)}><th scope="row">{name}<small>{String(row.carID)} · {prefab?'Prefab mapped':'No installed prefab'}</small></th>
    <td><Numeric name={name+' base price'} min={100} value={Number(row.carBasePrice)} onChange={n=>set(row.carID,'carBasePrice',n)}/></td>
    <td><Numeric name={name+' unlock level'} min={1} max={1000} value={Number(row.unlockLevel)} onChange={n=>set(row.carID,'unlockLevel',n)}/></td>
    <td><Numeric name={name+' delivery minutes'} min={1} value={Number(row.deliveryTime)} onChange={n=>set(row.carID,'deliveryTime',n)}/></td>
    <td><Numeric name={name+' spawn weight'} min={0} max={1000000} step="any" value={Number(row.spawnWeight??1)} onChange={n=>set(row.carID,'spawnWeight',n)}/></td>
    <td><input type="checkbox" aria-label={name+' available'} checked={row.available!==false} disabled={!prefab}
      onChange={e=>set(row.carID,'available',e.currentTarget.checked)}/></td></tr>;
  })}</tbody></table></div></fieldset>;
}
function diffLabel(path:string){
 const match=path.match(/^(?:parameterGroups\.(.+?)\.)?parameters\.([^.\[]+)(.*)$/);
 const group=match?.[2]??path.split('.')[0];
 const rest=match?match[3].replace(/^\.defaultValue(?:\.value)?(?=\.|\[|$)/,'').replace(/^\./,''):path.slice(group.length).replace(/^\./,'');
 const title=modules[group]??(group==='config_metadata'?'Configuration metadata':label(group.replace(/_/g,' ')));
 return {group:match?.[1]?title+' · '+match[1]:title,field:rest?rest.split('.').map(part=>label(part.replace(/_/g,' '))).join(' / '):'Parameter'};
}
function DiffValue({value}:{value:Json}){
 if(value===null)return <span className="cfg-diff-empty">Not set / null</span>;
 if(typeof value==='object')return <details className="cfg-diff-json"><summary>View JSON ({Array.isArray(value)?value.length+' items':Object.keys(value).length+' fields'})</summary><pre>{JSON.stringify(value,null,2)}</pre></details>;
 return <span>{show(value)}</span>;
}
function DiffTable({diff,from='Previous',to='Proposed'}:{diff:Change[];from?:string;to?:string}){
 return <div className="cfg-table cfg-diff" tabIndex={0} aria-label="Configuration changes"><table><colgroup><col className="cfg-diff-field"/><col/><col/></colgroup><thead><tr><th scope="col">Field · {diff.length} changes</th><th scope="col">{from}</th><th scope="col">{to}</th></tr></thead>
 <tbody>{diff.map(row=>{const title=diffLabel(row.path);return <tr key={row.path}><th scope="row"><small>{title.group}</small><strong>{title.field}</strong><small className="cfg-diff-kind">{row.before===null?'Set / added':row.after===null?'Cleared / removed':'Modified'}</small><details className="cfg-diff-path"><summary>Field path</summary><code>{row.path}</code></details></th><td><DiffValue value={row.before}/></td><td><DiffValue value={row.after}/></td></tr>})}</tbody></table></div>;
}
const versionDate=(value?:string)=>value?new Date(value).toLocaleString():'Date unavailable';
function compare(from:unknown,to:unknown,prefix=''):Change[]{
 if(JSON.stringify(from)===JSON.stringify(to))return [];
 if(record(from)&&record(to))return [...new Set([...Object.keys(from),...Object.keys(to)])].flatMap(key=>compare(from[key],to[key],prefix?prefix+'.'+key:key));
 if(Array.isArray(from)&&Array.isArray(to))return Array.from({length:Math.max(from.length,to.length)},(_,index)=>compare(from[index],to[index],prefix+'['+index+']')).flat();
 return [{path:prefix,before:(from??null) as Json,after:(to??null) as Json}];
}
function comparable(template:Template){
 const params=(items:Record<string,Parameter>)=>Object.fromEntries(Object.entries(items).map(([key,p])=>{
  if(p.valueType!=='JSON'||typeof p.defaultValue?.value!=='string')return [key,p];
  try{return [key,{...p,defaultValue:{...p.defaultValue,value:parseStrictJson(p.defaultValue.value)}}];}
  catch{return [key,p];}
 }));
 return {...template,version:undefined,parameters:params(template.parameters??{}),parameterGroups:Object.fromEntries(
  Object.entries(template.parameterGroups??{}).map(([key,group])=>[key,{...group,parameters:params(group.parameters??{})}])
 )};
}
function draftEqual(a:unknown,b:unknown):boolean{return compare(a,b).length===0;}
function compactedEdit(before:Json|undefined,stored:Json|undefined,after:Json):Json|undefined{
 if(draftEqual(before,after))return stored;
 if(!record(before)||!record(after))return after;
 const next={...(record(stored)?stored:{})};
 for(const [key,val] of Object.entries(after)){
  const selected=compactedEdit(before[key],next[key],val);
  if(selected!==undefined)next[key]=selected;
 }
 return next;
}

export function GameConfiguration({user,isDemo,environment='production',onStateChange}:{user:User|null;isDemo:boolean;environment?:'sandbox'|'production';onStateChange?:(state:{dirty:boolean;busy:boolean})=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(isDemo?demo:null);
 const [published,setPublished]=useState<Fields>(()=>isDemo?decode(demo.template):{});
 const [draft,setDraft]=useState<Fields>({});
 const [module,setModule]=useState('player_config');
 const [search,setSearch]=useState('');
 const [busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [enabled,setEnabled]=useState(false);
 const [editor,setEditor]=useState<{mode:'raw'|'delta';text:string}|null>(null);
 const [editorError,setEditorError]=useState('');
 const [discard,setDiscard]=useState(false);
 const [conflict,setConflict]=useState<Change[]>([]);
 const [approval,setApproval]=useState<Approval|null>(null);
 const [acknowledged,setAcknowledged]=useState(false);
 const [needsReload,setNeedsReload]=useState(false);
 const [versions,setVersions]=useState<Version[]>([]);
 const [cursor,setCursor]=useState('');
 const [fromVersion,setFromVersion]=useState('');
 const [toVersion,setToVersion]=useState('');
 const [versionDiff,setVersionDiff]=useState<Change[]|null>(null);
 const token=user?.getIdToken.bind(user);
 async function api<T>(path='',body?:unknown):Promise<T>{
  if(!token)throw Error('Sign in as an administrator.');
  const result=await fetch((environment==='sandbox'?'/api/sandbox/remote-config':'/api/remote-config')+path,{method:body?'POST':'GET',cache:'no-store',
   headers:{Authorization:'Bearer '+await token(),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const data=await result.json();
  if(!result.ok){
   if(result.status===409||['PUBLISH_UNVERIFIED','PUBLISH_AUDIT_INCOMPLETE'].includes(data.code))setNeedsReload(true);
   if(data.code==='ETAG_CONFLICT'&&data.template&&snapshot)setConflict(compare(comparable(snapshot.template),comparable(data.template)));
   const issues=Array.isArray(data.issues)?data.issues.filter((issue:unknown)=>typeof issue==='string').join('\n'):'';
   if(issues)throw Error(String(data.error)+'\n'+issues);
   throw Error(typeof data.error==='string'?data.error:'The configuration request failed.');
  }
  return data;
 }
 function install(next:Snapshot){
  const data=decode(next.template);
  setSnapshot(next);setPublished(data);setDraft({});setNeedsReload(false);setApproval(null);setVersionDiff(null);setConflict([]);
 }
 async function run(task:()=>Promise<void>){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');setNotice('');
  try{await task();}catch(e){setError(e instanceof Error?e.message:'The configuration request failed.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function reload(){
  const [data,status]=await Promise.all([api<Snapshot>(),api<{configured:boolean;publishEnabled:boolean}>('/status')]);
  install(data);setEnabled(status.publishEnabled);
 }
 useEffect(()=>{if(!isDemo&&user)void run(reload);},[user,isDemo]);
 const values={...published,...draft};
 const dirty=Object.keys(draft).length>0;
 useEffect(()=>{onStateChange?.({dirty,busy});},[dirty,busy,onStateChange]);
 const errors=snapshot?validateConfiguration(values):[];
 const current=values[module];
 const defaults=bundledDefaults[module];
 const effective=effectiveGroup(defaults,current);
 const metadata=record(published.config_metadata)?published.config_metadata:{};
 function update(key:string,value:Json){
  setDraft(previous=>{
   const next={...previous};
   if(draftEqual(value,published[key]))delete next[key];else next[key]=value;
   return next;
  });
 }
 function editFields(value:Fields){
  const changed=compactedEdit(effective,current,value);
  if(changed!==undefined)update(module,changed);
 }
 function selectModule(key:string){setModule(key);setSearch('');}
 function exportDelta(){
  saveJson('game-configuration-'+environment+'.delta.json',{parameters:Object.fromEntries(Object.entries(draft).map(([key,value])=>[
   key,{valueType:'JSON',defaultValue:{value:JSON.stringify(value)}}
  ]))});
 }
 function applyJson(){
  if(!editor)return;
  try{
   const value:unknown=parseStrictJson(editor.text,editor.mode==='raw'?module:undefined);
   if(editor.mode==='raw'){
    const invalid=validateConfiguration({...values,[module]:value as Json});
    if(invalid.length)throw Error(invalid.join('\n'));
    update(module,value as Json);
   }else{
    if(!record(value)||!record(value.parameters)||Object.keys(value).length!==1)throw Error('Choose a Firebase JSON delta containing only parameters.');
    const changes:Fields={};
    for(const [key,parameter] of Object.entries(value.parameters)){
     if(!Object.hasOwn(bundledDefaults,key))throw Error('This import cannot change '+key+'.');
     if(!record(parameter)||!record(parameter.defaultValue)||typeof parameter.defaultValue.value!=='string'||
       parameter.valueType!==undefined&&parameter.valueType!=='JSON'||
       Object.keys(parameter).some(k=>!['valueType','defaultValue','description'].includes(k))||
       Object.keys(parameter.defaultValue).some(k=>k!=='value'))
      throw Error('Expected an encoded JSON default for '+key+'.');
     const imported=parseStrictJson(parameter.defaultValue.value,key) as Json;
     if(key==='config_metadata'&&record(imported))delete imported.revision;
     changes[key]=effectiveGroup(values[key],imported);
    }
    const invalid=validateConfiguration({...values,...changes});
    if(invalid.length)throw Error(invalid.join('\n'));
    for(const [key,entry] of Object.entries(changes))update(key,entry);
   }
   setEditor(null);
  }catch(e){setEditorError(e instanceof Error?e.message:'Invalid JSON.');}
 }
 function openEditor(mode:'raw'|'delta'){setEditorError('');setEditor({mode,text:mode==='raw'?JSON.stringify(effective,null,2):'{\n  "parameters": {}\n}'});}
 function preview(rollbackVersion?:string){
  if(!snapshot||needsReload)return;
  const request={etag:snapshot.etag,...(rollbackVersion?{rollbackVersion}:{changes:draft})};
  if(isDemo){setAcknowledged(false);setApproval({request,preview:{diff:compare(published,values),revision:'Demo draft',confirmationToken:''}});return;}
  void run(async()=>{
   const result=await api<Preview>('/preview',request);
   setAcknowledged(false);setApproval({preview:result,request});
  });
 }
 function publish(){
  if(!approval||!acknowledged||!enabled)return;
  void run(async()=>{
   try{
    const next=await api<Snapshot&{superseded?:boolean}>('/publish',{...approval.request,confirmationToken:approval.preview.confirmationToken,confirmed:true});
    install(next);setNotice(next.superseded?'Firebase verified this publication in history. A newer template is now active.':'Firebase verified the published template.');
   }catch(e){setApproval(null);setNeedsReload(true);throw e;}
  });
 }
 function fetchHistory(nextCursor=''){
  void run(async()=>{
   const page=await api<{versions:Version[];nextPageToken?:string}>('/history'+(nextCursor?'?cursor='+encodeURIComponent(nextCursor):''));
   setVersions(previous=>nextCursor?[...previous,...page.versions]:page.versions);setCursor(page.nextPageToken??'');
  });
 }
 function compareVersions(){
  void run(async()=>{
   const get=(version:string)=>version?api<Snapshot>('/version?version='+encodeURIComponent(version)):Promise.resolve(snapshot!);
   const [from,to]=await Promise.all([get(fromVersion),get(toVersion)]);
   setVersionDiff(compare(comparable(from.template),comparable(to.template)));
  });
 }
 return <section className="module-panel cfg-panel">
  <SectionHead icon="chart" title="Remote Config" description={environment==='sandbox'?'Sandbox only. Test changes here before importing an approved delta into Production.':'Production. Compatible Unity clients activate validated changes on a subsequent launch.'}>
   {!isDemo&&<Action icon="refresh" disabled={busy} onClick={()=>dirty?setDiscard(true):void run(reload)}>Reload published</Action>}
   {snapshot&&<Action icon="list" disabled={busy} onClick={()=>openEditor('delta')}>Import delta</Action>}{snapshot&&<Action icon='list' onClick={()=>saveJson('firebase-'+environment+'-published-template.json',snapshot.template)}>Export published</Action>}
  </SectionHead>
  {error&&<p role="alert" className="cfg-alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}{conflict.length>0&&<details open><summary>Firebase changes since this draft was opened</summary><DiffTable diff={conflict}/></details>}
  {!snapshot?busy?<Skeleton/>:null:<>
   <dl className="cfg-meta"><div><dt>Revision</dt><dd>{show(metadata.revision)}</dd></div>
    <div><dt>Firebase version</dt><dd>{snapshot.template.version?.versionNumber??'—'}</dd></div>
    <div><dt>Schema / Catalog</dt><dd>{show(metadata.schemaVersion)} / {show(metadata.catalogVersion)}</dd></div>
    <div><dt>Compatible game versions</dt><dd>{show(metadata.minGameVersion)}–{show(metadata.maxGameVersion)}</dd></div>
    <div><dt>Last published</dt><dd>{snapshot.template.version?.updateTime?new Date(snapshot.template.version.updateTime).toLocaleString():'—'}</dd></div></dl>
   <div className="cfg-toolbar">
    <strong>{dirty?Object.keys(draft).length+(Object.keys(draft).length===1?' group':' groups')+' with unsaved changes':'Published values'}</strong>
    {needsReload&&<span>Reload the current Firebase version before reviewing or publishing again.</span>}
    {dirty&&<><Action icon="x" disabled={busy} onClick={()=>setDraft({})}>Discard draft</Action><Action icon="list" disabled={errors.length>0} onClick={exportDelta}>Export delta</Action>
     <Action icon="eye" className="primary" disabled={busy||errors.length>0||needsReload} onClick={()=>preview()}>Validate & review</Action></>}
   </div>
   {errors.length>0&&<details className="cfg-alert" open><summary>{errors.length} configuration issues</summary><ul>{errors.map((item,index)=><li key={index}>{item}</li>)}</ul></details>}
   <div className="cfg-layout"><div className="cfg-modules" role="group" aria-label="Configuration modules">{Object.entries(modules).map(([key,name])=>
    <button key={key} type="button" aria-pressed={module===key} onClick={()=>selectModule(key)}>{name}{Object.hasOwn(draft,key)&&' •'}</button>)}</div>
    <div className="cfg-workspace">
     <h3>{modules[module]}</h3><p>{groupDescriptions[module]}</p>
     {module==='legacy'?<dl>{Object.keys(legacyDefaults).map(key=><div key={key}><dt><code>{key}</code></dt>
      <dd>{findParameter(snapshot.template,key)?.defaultValue?.value??'Absent'} · Compatibility for older releases. Grouped settings take precedence in current Unity.</dd></div>)}</dl>:
      module==='history'?<><Action icon="clock" disabled={isDemo||busy} onClick={()=>fetchHistory()}>Load history</Action>
       {versions.length>0&&<><div className="cfg-history"><label>Compare from <select value={fromVersion} onChange={e=>{setFromVersion(e.currentTarget.value);setVersionDiff(null);}}>
        <option value="">Current version</option>{versions.map(v=><option key={v.versionNumber} value={v.versionNumber}>Version {v.versionNumber} · {versionDate(v.updateTime)}</option>)}</select></label>
        <label>Compare to <select value={toVersion} onChange={e=>{setToVersion(e.currentTarget.value);setVersionDiff(null);}}><option value="">Current version</option>
         {versions.map(v=><option key={v.versionNumber} value={v.versionNumber}>Version {v.versionNumber} · {versionDate(v.updateTime)}</option>)}</select></label>
        <Action icon="eye" disabled={busy||fromVersion===toVersion} onClick={compareVersions}>Compare versions</Action>
        <Action icon="refresh" disabled={busy||!toVersion||dirty||needsReload} onClick={()=>preview(toVersion)}>Review rollback</Action>
        {cursor&&<Action icon="plus" disabled={busy} onClick={()=>fetchHistory(cursor)}>More versions</Action>}</div>
        {dirty&&<p>Discard or publish the current draft before reviewing a rollback.</p>}</>}
       {versionDiff&&(versionDiff.length?<DiffTable diff={versionDiff} from={fromVersion?'Version '+fromVersion:'Current version'} to={toVersion?'Version '+toVersion:'Current version'}/>:<p>No configuration differences.</p>)}</>:
      module==='calculators'?<EconomyPreviews values={values}/>:<>
       <div className="cfg-toolbar"><label>Search fields <input type="search" value={search} onChange={e=>setSearch(e.currentTarget.value)}/></label>
        {(module!=='vehicle_catalog'||current!==undefined)&&<><Action icon="refresh" onClick={()=>update(module,defaults)}>Reset group</Action>
         <Action icon="code" onClick={()=>openEditor('raw')}>Advanced JSON</Action></>}</div>
       {module==='vehicle_catalog'&&current===undefined&&<><p>The bundled supplier catalog is active. You can explicitly add a remote catalog to this draft.</p>
        <Action icon="plus" onClick={()=>update(module,defaults)}>Add catalog to draft</Action></>}
       {module==='facility_unlock_config'&&Array.isArray(effective)&&<FacilityEditor rows={effective.filter(record)} onChange={rows=>update(module,rows)} search={search.trim().toLowerCase()}/>}
       {module==='vehicle_catalog'&&Array.isArray(effective)&&<CatalogEditor readOnly={current===undefined} rows={effective.filter(record)}
        onChange={rows=>current!==undefined&&update(module,rows)} search={search.trim().toLowerCase()}/>}
       {environment==='sandbox'&&!dirty&&current!==undefined&&Object.hasOwn(bundledDefaults,module)&&module!=='config_metadata'&&<p><Action icon="list" onClick={()=>saveJson('sandbox-approved-'+module+'.delta.json',{parameters:{[module]:{valueType:'JSON',defaultValue:{value:JSON.stringify(current)}}}})}>Export published group for Production review</Action></p>}
       {record(effective)&&record(defaults)&&<FieldEditor fields={effective} defaults={defaults} search={search.trim().toLowerCase()} onChange={editFields}/>}
      </>}
    </div></div>
  </>}
  {discard&&<Modal title="Reload published configuration" onClose={()=>setDiscard(false)}><p>Reloading discards unsaved changes.</p>
   <Action icon="refresh" className="primary" onClick={()=>{setDiscard(false);void run(reload);}}>Discard draft and reload</Action></Modal>}
  {editor&&<Modal title={editor.mode==='raw'?'Advanced JSON':'Import Firebase JSON delta'} wide onClose={()=>setEditor(null)}>
   <label className="cfg-json">{editor.mode==='raw'?'Group defaults JSON':'Firebase delta JSON'}
    <textarea spellCheck={false} value={editor.text} onChange={e=>setEditor({...editor,text:e.currentTarget.value})}/></label>
   {editor.mode==='delta'&&<label>Load a JSON file <input type='file' accept='.json,application/json' onChange={e=>{const file=e.currentTarget.files?.[0];if(!file)return;if(file.size>262144){setEditorError('The delta must be smaller than 256 KiB.');return;}void file.text().then(content=>setEditor({...editor,text:content})).catch(()=>setEditorError('The selected file could not be read.'));}}/></label>}{editorError&&<p role='alert' className="cfg-alert">{editorError}</p>}
   <Action icon="check" className="primary" onClick={applyJson}>Validate and add to draft</Action></Modal>}
  {approval&&<Modal title={approval.request.rollbackVersion?'Review rollback':'Review configuration changes'} wide busy={busy} onClose={()=>setApproval(null)}>
   <div className="cfg-review-intro"><p>{approval.request.rollbackVersion?'Restore settings from Firebase version '+approval.request.rollbackVersion+' as a new version.':'Publish reviewed settings as a new Firebase version.'} {isDemo?'Demo only.':'Compatible game clients activate validated changes on a subsequent launch.'}</p><div className="environment-banner" data-environment={environment}><UiIcon name={environment==='sandbox'?'flask':'warning'} size={22}/><div className="environment-copy"><strong>{environment==='sandbox'?'SANDBOX — test configuration only':'PRODUCTION — affects compatible live games'}</strong><span>{isDemo?'Demo preview — no live publication.':environment==='sandbox'?'Target: cds-admin-sandbox':'Target: car-dealer-simulator-3aa57 · This is a live publication.'}</span></div><span className="environment-tag">{isDemo?'DEMO':environment==='sandbox'?'TEST ONLY':'LIVE DATA'}</span></div><p>Proposed revision <strong>{approval.preview.revision}</strong></p></div><DiffTable diff={approval.preview.diff} from="Published" to={approval.request.rollbackVersion?'Restored':'Proposed'}/>
   <div className="cfg-review-actions">{enabled?<label className="cfg-check"><input type="checkbox" checked={acknowledged} onChange={e=>setAcknowledged(e.currentTarget.checked)}/>
    I approve publishing these changes to the {environment==='sandbox'?'Sandbox':'Production'} Firebase client template.</label>:<p>{isDemo?'Demo preview.':'Publishing is disabled for this Cloudflare environment.'}</p>}
   <Action icon="check" className="primary" disabled={!acknowledged||!enabled||busy||!approval.preview.diff.length} onClick={publish}>Publish confirmed changes</Action></div>
  </Modal>}
 </section>;
}
