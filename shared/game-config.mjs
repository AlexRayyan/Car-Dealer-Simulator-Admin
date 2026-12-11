import fixture from './unity-config.fixture.json' with { type: 'json' };

export const {groups:bundledDefaults,groupDescriptions,ranges,descriptions}=fixture;
export const legacyDefaults={starting_money:20000,xp_to_next_level:200};
export const own=(object,key)=>Object.hasOwn(object,key);
export const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const bounded=(value,min,max,integer=false)=>Number.isFinite(value)&&value>=min&&value<=max&&(!integer||Number.isInteger(value));
export const facilityModes=['Default','Level','Purchase','Parent'];
const requiredBay=new Set(['ML-1_0','ML-1_3','MR-1_0','MR-1_3']);
const identity=new Map(bundledDefaults.vehicle_catalog.map(row=>[row.carID,row]));
const types=new Set(bundledDefaults.vehicle_catalog.map(row=>row.type));
const rarities=new Set(bundledDefaults.vehicle_catalog.map(row=>row.rarity));
const shopFor=id=>id.startsWith('ML-1_')?'repair_shop':id.startsWith('MR-1_')?'paint_shop':null;
const shops=['repair_shop','paint_shop'];

export function effectiveGroup(defaults,supplied){
 if(!record(defaults)||!record(supplied))return supplied===undefined?defaults:supplied;
 return Object.fromEntries([...new Set([...Object.keys(defaults),...Object.keys(supplied)])].map(key=>[
  key,own(supplied,key)?effectiveGroup(own(defaults,key)?defaults[key]:undefined,supplied[key]):defaults[key]
 ]));
}

function validateShape(defaults,value,path,fail){
 if(defaults===undefined){fail(path,'Unsupported field.');return;}
 if(record(defaults)){
  if(!record(value)){fail(path,'Expected an object.');return;}
  if(own(defaults,'x')&&Object.keys(defaults).some(key=>!own(value,key))){fail(path,'All range or distribution values must be present.');return;}
  for(const [key,child] of Object.entries(value))validateShape(own(defaults,key)?defaults[key]:undefined,child,path+'.'+key,fail);
  return;
 }
 const leaf=path.split('.').at(-1);
 if(typeof defaults==='number'){
  const range=ranges[leaf]??(['x','y','z','w'].includes(leaf)?[0,100]:null);
  if((range&&!bounded(value,...range))||(!range&&!Number.isFinite(value)))fail(path,range?'Expected '+(range[2]?'an integer':'a number')+' from '+range[0]+' to '+range[1]+'.':'Expected a finite number.');
 }else if(Array.isArray(defaults)){
  if(!Array.isArray(value)||![6,8].includes(value.length)||value.at(-1)!==0||
    value.some((n,i)=>!bounded(n,0,1)||(i>0&&n>value[i-1])))fail(path,'Use six legacy or eight samples from 0 to 1, decreasing toward zero at 100% condition.');
 }else if(typeof defaults!==typeof value)fail(path,'Expected '+typeof defaults+'.');
}

function validateFacilities(rows,fail){
 const key='facility_unlock_config';
 if(!Array.isArray(rows)||rows.length!==bundledDefaults[key].length){fail(key,'All 43 facility definitions are required.');return;}
 const ids=new Set(bundledDefaults[key].map(row=>row.id));
 const byId=new Map();
 for(const row of rows){
  if(!record(row)||!ids.has(row.id)||byId.has(row.id)){fail(key,'Unknown or duplicate facility ID.');continue;}
  byId.set(row.id,row);
  const path=key+'.'+row.id;
  if(Object.keys(row).some(field=>!['id','mode','level','cost','parentId','available'].includes(field))||
    !facilityModes.includes(row.mode)||!bounded(row.level,1,1000,true)||!bounded(row.cost,0,2147483647,true)||
    typeof row.available!=='boolean')fail(path,'Invalid availability, fields, unlock mode, price or level.');
  if((row.mode==='Purchase')!==(row.cost>0)||(['Parent','Default'].includes(row.mode)&&row.level!==1))
    fail(path,'Purchase requires a positive price. Other modes are free. Default and Parent require level 1.');
  if((row.parentId!=null&&(!ids.has(row.parentId)||(!shops.includes(row.parentId)&&!shopFor(row.parentId))))||
    (shopFor(row.id)&&row.parentId!==shopFor(row.id))||(row.mode==='Parent'&&!row.parentId))fail(path,'Invalid parent facility.');
  if(requiredBay.has(row.id)&&(!row.available||row.mode!=='Parent'))fail(path,'This courtyard space must unlock automatically with its shop.');
 }
 const start=(row,seen=new Set())=>{
  if(!row||seen.has(row.id)||!row.available||row.level!==1||row.mode==='Purchase')return false;
  seen.add(row.id);return row.parentId==null||start(byId.get(row.parentId),seen);
 };
 for(const row of byId.values()){
  const seen=new Set();
  for(let parent=row;parent;parent=byId.get(parent.parentId)){
   if(seen.has(parent.id)){fail(key+'.'+row.id,'Circular facility dependency.');break;}
   seen.add(parent.id);
  }
 }
 if(![...byId.values()].some(row=>row.id.startsWith('LT_')&&start(row)))fail(key,'Keep at least one free level 1 starter sales bay.');
 if(!shops.some(id=>start(byId.get(id))))fail(key,'Keep at least one free level 1 workshop.');
}

function validateCatalog(rows,fail){
 const key='vehicle_catalog';
 if(!Array.isArray(rows)||!rows.length||rows.length>identity.size){fail(key,'Select at least one vehicle from the installed registry.');return;}
 const seen=new Set();
 for(const row of rows){
  const installed=record(row)&&identity.get(row.carID);
  if(!installed||seen.has(row.carID)){fail(key,'Unknown or duplicate vehicle identity.');continue;}
  seen.add(row.carID);
  const path=key+'.'+row.carID;
  const fields=['carID','carName','type','rarity','unlockLevel','deliveryTime','carBasePrice','prefabId','displayName','yearRange','mileageRange','conditionRange','spawnWeight','available'];
  if(Object.keys(row).some(key=>!fields.includes(key)))fail(path,'Unsupported field or an unverified paint palette.');
  if(row.carName!==installed.carName||!types.has(row.type)||!rarities.has(row.rarity))fail(path,'Invalid installed model, type or rarity.');
  if((row.prefabId!==undefined&&row.prefabId!==installed.prefabId)||(!installed.prefabId&&row.available!==false&&(row.spawnWeight??1)>0))
    fail(path,'This vehicle has no compatible installed prefab.');
  if(!bounded(row.carBasePrice,100,1e9,true)||!bounded(row.unlockLevel,1,1000,true)||!bounded(row.deliveryTime,1,35791394,true)||
    (row.available!==undefined&&typeof row.available!=='boolean')||(row.spawnWeight!==undefined&&!bounded(row.spawnWeight,0,1e6)))
    fail(path,'Invalid price, level, delivery time, availability or spawn weight.');
  if(row.displayName!==undefined&&(typeof row.displayName!=='string'||!row.displayName.trim()||row.displayName.length>100||/[\u0000-\u001f\u007f-\u009f]/.test(row.displayName)))
    fail(path+'.displayName','Enter 1–100 characters without control characters.');
  for(const [field,min,max] of [['yearRange',2005,new Date().getUTCFullYear()],['mileageRange',0,600000],['conditionRange',0,100]]){
   if(!own(row,field))continue;
   const value=row[field];
   if(!record(value)||Object.keys(value).length!==2||!bounded(value.minimum,min,max,true)||!bounded(value.maximum,value.minimum,max,true))
    fail(path+'.'+field,'Invalid minimum and maximum.');
  }
 }
}

const orderedFields={
 vehicle_generation_config:[['bargainMinimum','bargainMaximum'],['regularMinimum','regularMaximum'],['minimumCondition','maximumCondition'],['minimumPaintCondition','maximumPaintCondition']],
 economy_config:[['minimumAskingMultiplier','maximumAskingMultiplier']],
 rental_config:[['minimumRentalHours','maximumRentalHours'],['minimumHourlyRate','maximumHourlyRate'],['minimumPaintDeterioration','maximumPaintDeterioration']],
 repair_config:[['minimumRepairExpense','maximumRepairExpense'],['customerConditionMinimum','customerConditionMaximum']],
 paint_config:[['minimumPaintExpense','maximumPaintExpense'],['customerPaintConditionMinimum','customerPaintConditionMaximum']],
 combined_order_config:[['minimumRequiredCondition','requiredConditionPercent'],['minimumRequiredPaintCondition','requiredPaintConditionPercent']]
};

export function validateConfiguration(values){
 const errors=[];
 const fail=(path,message)=>errors.push(path+': '+message);
 for (const [key, minimum] of [['starting_money', 0], ['xp_to_next_level', 1]]) {
  if (!own(values, key)) continue;
  const value = values[key];
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !bounded(Number(value), minimum, 2147483647, true))
   fail(key, 'Expected a legacy non-negative integer string within the Unity bounds.');
 }
 for(const [key,defaults] of Object.entries(bundledDefaults)){
  const value=own(values,key)?values[key]:undefined;
  if(value===undefined){
   if(key!=='vehicle_catalog')fail(key,'This parameter must have a JSON default.');
   continue;
  }
  if(key==='facility_unlock_config'){validateFacilities(value,fail);continue;}
  if(key==='vehicle_catalog'){validateCatalog(value,fail);continue;}
  const count=errors.length;
  validateShape(defaults,value,key,fail);
  if(errors.length!==count)continue;
  const data=effectiveGroup(defaults,value);
  const require=(condition,message)=>{if(!condition)fail(key,message);};
  for(const [min,max] of orderedFields[key]??[])require(data[min]<=data[max],min+' must not exceed '+max+'.');
  switch(key){
   case 'config_metadata': {
    require(value.schemaVersion===1&&typeof value.revision==='string'&&value.revision.trim().length>0&&value.revision.length<=80,'Unsupported schema or revision.');
    for(const field of ['catalogVersion','minGameVersion','maxGameVersion'])
     require(typeof value[field]==='string'&&value[field].trim().length>0&&value[field].length<=80,field+' is required.');
    const cmp=(a,b)=>{
     if(!/^\d+\.\d+(?:\.\d+){0,2}$/.test(a)||!/^\d+\.\d+(?:\.\d+){0,2}$/.test(b))return false;
     const left=a.split('.').map(Number),right=b.split('.').map(Number);
     if([...left,...right].some(part=>part>2147483647))return false;
     for(let i=0;i<4;i++){const diff=(left[i]??0)-(right[i]??0);if(diff)return diff<0;}
     return true;
    };
    require(cmp(data.minGameVersion,defaults.maxGameVersion)&&cmp(defaults.minGameVersion,data.maxGameVersion),'The compatibility range must include the supported Unity version.');
    break;
   }
   case 'progression_config':
    require(data.startingXp<data.xpToNextLevel,'Starting XP must be below the first threshold.');
    break;
   case 'customer_config':
    require(Object.values(data).some(weight=>weight>0),'At least one customer weight must be positive.');
    break;
   case 'negotiation_config':
    require(Object.values(data.personalities).some(profile=>profile.weight>0),'At least one personality weight must be positive.');
    for(const [name,p] of Object.entries(data.personalities))require(p.initialMin<=p.initialMax&&p.initialMax<=p.willingness,name+' requires initial minimum ≤ initial maximum ≤ willingness.');
    break;
   case 'rental_config':
    require(data.maximumRentalHours*data.gameplaySecondsPerRentalHour<=86400,'Maximum rental exceeds 86400 gameplay seconds.');
    require(['perfectReturnWeight','minorDamageWeight','moderateDamageWeight','majorDamageWeight'].some(k=>data[k]>0),'At least one return weight must be positive.');
    {const bands=['majorReturnCondition','moderateReturnCondition','minorReturnCondition'];
     bands.forEach((name,i)=>{
      const band=data[name];
      require(bounded(band.x,i+1,99,true)&&bounded(band.y,band.x,99,true)&&(!i||data[bands[i-1]].y<band.x),name+' must be an ordered, nonoverlapping range ending below 100.');
     });}
    break;
   case 'combined_order_config':
    require(!data.supportedServices||!data.requestChancePercent||['x','y','z','w'].some((axis,i)=>(data.supportedServices&(1<<i))&&data.combinationWeights[axis]>0),
     'Enabled combinations require a positive supported weight.');
    break;
  }
 }
 return errors;
}


const facilityIntegers = new Set(['level', 'cost']);
const catalogIntegers = new Set(['unlockLevel', 'deliveryTime', 'carBasePrice', 'minimum', 'maximum']);

function usesUnityInteger(group, key) {
 if (!group) return false;
 if (group === 'config_metadata') return key === 'schemaVersion';
 if (group === 'facility_unlock_config') return facilityIntegers.has(key);
 if (group === 'vehicle_catalog') return catalogIntegers.has(key);
 if (group === 'rental_config' && (key === 'x' || key === 'y')) return true;
 return Object.hasOwn(ranges, key) && ranges[key][2] === true;
}

export function parseStrictJson(source, group) {
 const parsed = JSON.parse(source);
 const tokens = /("(?:[^"\\]|\\.)*")\s*(:)?|([{}\[\]])/g;
 const numberToken = /\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/iy;
 const containers = [];
 for (const match of source.matchAll(tokens)) {
  const [token, text, colon, boundary] = match;
  if (boundary === '{') containers.push(new Set());
  else if (boundary === '[') containers.push(null);
  else if (boundary === '}' || boundary === ']') containers.pop();
  else if (colon) {
   const key = JSON.parse(text);
   const keys = containers.at(-1);
   if (keys.has(key)) throw new SyntaxError('JSON contains a duplicate object key.');
   keys.add(key);
   if (usesUnityInteger(group, key)) {
    numberToken.lastIndex = match.index + token.length;
    const number = numberToken.exec(source)?.[1];
    if (number && /[.e]/i.test(number)) throw new SyntaxError('Unity integer fields require integer JSON tokens.');
   }
  }
 }
 return parsed;
}
