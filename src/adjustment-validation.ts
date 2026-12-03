export function previewAdjustment(x:{kind:'cash'|'energy';direction:'add'|'deduct';amount:string;reason:string;inform:boolean;message:string;balance:number|null;eligible:boolean}):{ok:true;amount:number;before:number;after:number}|{ok:false;error:string}{
 const fail=(error:string)=>({ok:false as const,error});
 if(!x.eligible||x.balance===null||!Number.isSafeInteger(x.balance)||x.balance<0)return fail('A readable email-based save and valid balance are required.');
 if(!/^[0-9]+$/.test(x.amount))return fail('Enter a positive whole amount.');
 const n=Number(x.amount);if(!Number.isSafeInteger(n)||n<=0||n>2147483647)return fail('Amount is outside the supported integer range.');
 const after=x.balance+(x.direction==='add'?n:-n);
 if(after<0||after>2147483647)return fail('Adjustment would exceed the supported balance range.');
 if(!x.reason.trim()||x.reason.length>250)return fail('Enter an adjustment reason.');
 if(x.inform&&(!x.message.trim()||x.message.length>500))return fail('Enter a player message or disable notification.');
 return {ok:true,amount:n,before:x.balance,after};
}
