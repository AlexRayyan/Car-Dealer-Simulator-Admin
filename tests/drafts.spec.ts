import {test,expect} from '@playwright/test';import {validateDraft,draftWrite} from '../worker/drafts.mjs';
const sample={type:'reward',title:'Welcome',target:'all',resource:'cash',amount:100,inform:false,message:''};
test('draft validation rejects invalid amounts and targets',()=>{expect(()=>validateDraft({...sample,amount:-1})).toThrow();expect(()=>validateDraft({...sample,target:'bad'})).toThrow();expect(validateDraft(sample).amount).toBe(100)});
test('draft writes are create-only and separate from player saves',()=>{const d=draftWrite('test','admin',validateDraft(sample));expect(d.writes[0].currentDocument.exists).toBe(false);expect(d.writes[0].update.name).toContain('/cdsAdminDrafts/');expect(d.writes[0].update.fields.status.stringValue).toBe('draft')});
test('voucher and message validation',()=>{expect(()=>validateDraft({...sample,type:'voucher',title:'CODE',limit:1,perPlayer:2})).toThrow();expect(()=>validateDraft({...sample,inform:true})).toThrow()});
