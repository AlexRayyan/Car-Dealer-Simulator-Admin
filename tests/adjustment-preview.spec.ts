import {test,expect} from '@playwright/test';
import {previewAdjustment} from '../src/adjustment-validation';
const base={kind:'cash' as const,direction:'add' as const,amount:'100',reason:'Test grant',inform:false,message:'',balance:200,eligible:true};
test('valid adjustment estimates balance',()=>{expect(previewAdjustment(base)).toEqual({ok:true,amount:100,before:200,after:300})});
test('rejects negative, decimal, zero and overflow',()=>{for(const amount of ['-1','1.5','0','2147483648'])expect(previewAdjustment({...base,amount}).ok).toBe(false)});
test('rejects insufficient funds or unknown balance',()=>{expect(previewAdjustment({...base,direction:'deduct',amount:'201'}).ok).toBe(false);expect(previewAdjustment({...base,balance:null}).ok).toBe(false)});
test('requires reason and optional notification message',()=>{expect(previewAdjustment({...base,reason:''}).ok).toBe(false);expect(previewAdjustment({...base,inform:true}).ok).toBe(false)});
test('rejects ambiguous legacy IDs',()=>{expect(previewAdjustment({...base,eligible:false}).ok).toBe(false)});
