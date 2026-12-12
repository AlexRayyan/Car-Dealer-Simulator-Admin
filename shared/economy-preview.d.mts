import type {Fields} from './game-config.mjs';
export type PreviewInputs={
 basePrice:number;year:number;mileage:number;condition:number;paintCondition:number;demandDay:number;
 vehicleType:string;colorChange:boolean;personality:string;openingRoll:number;preferenceMatch:number;
 preferredPaint:boolean;proposedPrice:number;previousLow:number;remainingRounds:number;
};
export function pricePreview(input:PreviewInputs,config:Fields,currentYear?:number):{
 market:number;mechanicalDepreciation:number;paintDepreciation:number;repairExpense:number;repairProfit:number;
 paintExpense:number;paintProfit:number;hourlyRate:number;ceiling:number;openingOffer:number;acceptance:number;
};
