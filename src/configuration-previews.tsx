import {useState} from 'react';
import {bundledDefaults,effectiveGroup,validateConfiguration,type Fields} from '../shared/game-config.mjs';
import {pricePreview,type PreviewInputs} from '../shared/economy-preview.mjs';

const settings:Record<string,[string,number,number,number?]>={
 basePrice:['Base price ($)',100,1000000000],year:['Manufacturing year',1886,new Date().getUTCFullYear()],mileage:['Mileage (km)',0,600000],
 condition:['Vehicle condition (%)',0,100],paintCondition:['Paint condition (%)',0,100],demandDay:['Dealership day',1,10000],
 openingRoll:['Opening roll (0–1)',0,1,.01],preferenceMatch:['Vehicle preference match (0–1)',0,1,.01],
 proposedPrice:['Proposed price ($)',100,1000000000],previousLow:['Lowest previous ask ($)',100,1000000000],remainingRounds:['Rounds remaining',0,10]
};
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const pct=new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:1});
const initial:PreviewInputs={basePrice:10000,year:new Date().getUTCFullYear()-4,mileage:40000,condition:65,paintCondition:80,
 demandDay:1,vehicleType:'Sedan',colorChange:false,personality:'normal',openingRoll:.5,preferenceMatch:1,preferredPaint:false,proposedPrice:5500,previousLow:6500,remainingRounds:4};
export function EconomyPreviews({values}:{values:Fields}){
 const [input,setInput]=useState(initial);
 const cfg=Object.fromEntries(Object.entries(bundledDefaults).map(([key,defaults])=>[key,effectiveGroup(defaults,values[key])]));
 const invalid=validateConfiguration(values).length>0||Object.entries(settings).some(([key,[,min,max]])=>{
  const val=Number(input[key as keyof PreviewInputs]);return !Number.isFinite(val)||val<min||val>max;
 });
 const estimate=invalid?null:pricePreview(input,cfg);
 return <><p>Estimates use the visible draft and a catalog-backed vehicle. Workshop profit is the projected increase in market value less expenses. Negotiation uses a representative opening roll and preference match for the selected buyer.</p>
  <div className="cfg-fields">{Object.entries(settings).map(([key,[name,min,max,step]])=><label className="cfg-field" key={key}>{name}
   <input type="number" min={min} max={max} step={step??1} value={Number.isNaN(input[key as keyof PreviewInputs])?'':String(input[key as keyof PreviewInputs])}
    onChange={e=>setInput({...input,[key]:e.currentTarget.valueAsNumber})}/></label>)}
   <label className="cfg-field">Vehicle category <select value={input.vehicleType} onChange={e=>setInput({...input,vehicleType:e.currentTarget.value})}>
    {[...new Set((bundledDefaults.vehicle_catalog as Fields[]).map(row=>String(row.type)))].map(value=><option key={value}>{value}</option>)}</select></label>
   <label className="cfg-field">Buyer personality <select value={input.personality} onChange={e=>setInput({...input,personality:e.currentTarget.value})}>
    {['normal','bargainHunter','impatient','selective','enthusiastic'].map(value=><option key={value} value={value}>{value.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase())}</option>)}</select></label>
   <label className="cfg-check"><input type="checkbox" checked={input.colorChange} onChange={e=>setInput({...input,colorChange:e.currentTarget.checked})}/>Change paint color</label>
   <label className="cfg-check"><input type="checkbox" checked={input.preferredPaint} onChange={e=>setInput({...input,preferredPaint:e.currentTarget.checked})}/>Matches buyer’s preferred paint</label>
  </div>
  {estimate?<dl className="cfg-meta">{Object.entries({
   'Market valuation':currency.format(estimate.market),'Vehicle depreciation':pct.format(estimate.mechanicalDepreciation),
   'Paint depreciation':pct.format(estimate.paintDepreciation),'Repair expense':currency.format(estimate.repairExpense),
   'Repair profit':currency.format(estimate.repairProfit),'Paint expense':currency.format(estimate.paintExpense),
   'Paint profit':currency.format(estimate.paintProfit),'Hourly rental estimate':currency.format(estimate.hourlyRate)+'/hr',
   'Buyer opening offer':currency.format(estimate.openingOffer),'Buyer ceiling':currency.format(estimate.ceiling),
   'Offer acceptance':pct.format(estimate.acceptance)
  }).map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>:<p role="status">Correct the draft or calculator inputs to see estimates.</p>}
 </>;
}
