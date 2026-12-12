import {readFileSync,writeFileSync} from 'node:fs';
const read = path => readFileSync(path,'utf8').replace(/^\uFEFF/,'');
const config = JSON.parse(read('Docs/AgentTeam/RemoteConfig/firebase.remoteconfig.template.json'));
const source = ['Phase1MarketSettings','Phase1ServiceSettings'].map(name=>read('Assets/Scripts/Gameplay/Configuration/'+name+'.cs')).join('\n');
const ranges = {}, descriptions = {};
const constants = Object.fromEntries([...source.matchAll(/const int (\w+) = ([\d_]+);/g)].map(([,name,value])=>[name,Number(value.replaceAll('_',''))]));
const number = value=> constants[value] ?? Number(value.trim().replace(/f$/,'').replaceAll('_',''));
for(const [,attributes,type,name] of source.matchAll(/((?:\[[^\n]*\]\s*)+)private (int|float|bool|Vector2Int|Vector4|CombinedServiceMask) (\w+)[ ;=]/g)){
 const range=attributes.match(/Range\(([^,]+),\s*([^)]+)\)/);
 const tooltip=attributes.match(/Tooltip\("([^"]+)"\)/);
 if(range) ranges[name]=[number(range[1]),number(range[2]),type==='int'];
 if(tooltip) descriptions[name]=tooltip[1];
}
Object.assign(ranges,{
 startingMoney:[0,2147483647,true],startingEnergy:[0,100,true],startingLevel:[1,1000,true],startingXp:[0,2147483646,true],xpToNextLevel:[1,2147483647,true],
 unlockLevel:[1,1000,true],gameplaySecondsPerRentalHour:[1,86400,true],supportedServices:[0,15,true],
 acceptanceWindow:[.01,1],acceptanceExponent:[.1,5],weight:[0,100],initialMin:[.1,3],initialMax:[.1,3],willingness:[.1,3],
 counterStep:[.01,.5],flexibility:[0,1],preferenceSensitivity:[0,2],maxRounds:[1,10,true],walkAway:[0,1],interestMultiplier:[0,3],
 tilingMultiplier:[.5,2],contrastMultiplier:[.5,1.5],multiplier:[0,2],coverageMultiplier:[.5,2],
});
for(const [key,range] of Object.entries(ranges))if(!range.slice(0,2).every(Number.isFinite))throw Error(key+': '+range);
const groups = Object.fromEntries(Object.entries(config.parameters).map(([k,v]) => [k,JSON.parse(v.defaultValue.value)]));
const groupDescriptions=Object.fromEntries(Object.entries(config.parameters).map(([k,v])=>[k,v.description]));
writeFileSync(process.argv[2]??'.utmp/phase65-admin/shared/unity-config.fixture.json',JSON.stringify({groups,groupDescriptions,ranges,descriptions},null,2)+'\n');
