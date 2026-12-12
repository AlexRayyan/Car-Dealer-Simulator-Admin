const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const snap=value=>clamp(Math.round(value/100)*100,100,1e9);
// Unity gameplay converts serialized Single settings to decimal for pricing.
const decimalSingle=value=>Number(Number(value).toPrecision(7));
const factor=(floor,condition)=>decimalSingle(floor)+(1-decimalSingle(floor))*clamp(condition,0,100)/100;
const priceBounds=(value,min,max)=>clamp(Math.round(value),min,max);

export function pricePreview(input,cfg,currentYear=new Date().getUTCFullYear()){
 const {economy_config:e,rental_config:r,repair_config:repair,paint_config:paint,negotiation_config:n}=cfg;
 const {basePrice,year,mileage,condition,paintCondition,demandDay,vehicleType,colorChange,personality,openingRoll,preferenceMatch,preferredPaint,proposedPrice,previousLow,remainingRounds}=input;
 const mechFactor=factor(e.conditionValueFloor,condition),paintFactor=factor(e.paintConditionValueFloor,paintCondition);
 const age=year>=1886&&year<=currentYear?currentYear-year:0;
 const reference=Math.max(100,basePrice)*Math.max(decimalSingle(e.ageValueFloor),Math.exp(-decimalSingle(e.ageLossRate)*age))*
  Math.max(decimalSingle(e.mileageValueFloor),1-Math.max(0,mileage)/e.mileageValueDivisor);
 function projected(mech,appearance){
  let seed=0;
  for(let index=0;index<vehicleType.length;index++)seed=(seed+vehicleType.charCodeAt(index))%7;
  const demand=((Math.max(1,demandDay)%7+seed)%7-3)*e.demandStep-
   (mileage>=150000?e.highMileageDemandPenalty:0)-(mech<40?e.poorConditionDemandPenalty:0);
  return snap(reference*factor(e.conditionValueFloor,mech)*factor(e.paintConditionValueFloor,appearance)*(1+clamp(demand,-e.demandCap,e.demandCap)));
 }
 const market=projected(condition,paintCondition);
 const repairGap=Math.max(0,repair.repairTargetCondition-condition);
 const repairExpense=repairGap?priceBounds(repair.playerServiceCost+repairGap*repair.repairCostPerConditionPoint+
  snap(reference)*decimalSingle(repair.repairReferenceRate)*repairGap/100,repair.minimumRepairExpense,repair.maximumRepairExpense):0;
 const paintGap=Math.max(0,paint.paintTargetCondition-paintCondition);
 const paintExpense=paintGap||colorChange?priceBounds(paint.playerServiceCost+snap(reference)*decimalSingle(paint.paintReferenceRate)*paintGap/100+
  (colorChange?paint.paintColorChangeExpense:0),paint.minimumPaintExpense,paint.maximumPaintExpense):0;
 const repairGain=repairGap?projected(repair.repairTargetCondition,paintCondition)-market:0;
 const paintGain=paintGap?projected(condition,paint.paintTargetCondition)-market:0;
 const hourlyRate=clamp(Math.round(market*decimalSingle(r.marketValuePerRentalHour)*decimalSingle(r.incomeMultiplier)/r.hourlyRateIncrement)*
  r.hourlyRateIncrement,r.minimumHourlyRate,r.maximumHourlyRate);
 const p=n.personalities[personality];
 const ceiling=Math.trunc(clamp(market*(p.willingness*(1-.22*p.preferenceSensitivity*(1-clamp(preferenceMatch,0,1)))+
  (preferredPaint?e.preferredPaintWillingnessPremium:0)),100,2e9));
 const openingOffer=Math.min(ceiling,snap(market*(p.initialMin+(p.initialMax-p.initialMin)*clamp(openingRoll,0,1))));
 const price=snap(proposedPrice);
 const width=Math.min(Math.max(100,market*n.acceptanceWindow*(.5+.5*p.flexibility*clamp(remainingRounds/p.maxRounds,0,1))),ceiling-openingOffer);
 const acceptance=price<=openingOffer?1:price>=ceiling?0:
  clamp((ceiling-price)/width,0,1)**n.acceptanceExponent*(price<=previousLow?1:p.flexibility);
 return {market,mechanicalDepreciation:1-mechFactor,paintDepreciation:1-paintFactor,repairExpense,
  repairProfit:repairGain-repairExpense,paintExpense,paintProfit:paintGain-paintExpense,hourlyRate,ceiling,openingOffer,acceptance};
}
