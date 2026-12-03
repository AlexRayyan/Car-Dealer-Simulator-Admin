import {before,after,beforeEach,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc} from 'firebase/firestore';
const projectId='demo-cds-rules';
let env;
const aliceEmail='alice@example.invalid',bobEmail='bob@example.invalid';
const user=(uid,email,verified=true)=>env.authenticatedContext(uid,email===undefined?{}:{email,email_verified:verified}).firestore();
const ref=(db,id)=>doc(db,'usersData',id);
const alice=()=>user('alice-uid',aliceEmail);
before(async()=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Emulator required; refusing to run.');
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('./firestore.rules',import.meta.url),'utf8')}});
});
beforeEach(async()=>{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
 const db=ctx.firestore();
 await Promise.all([setDoc(ref(db,aliceEmail),{saveJson:'{}'}),setDoc(ref(db,bobEmail),{saveJson:'{}'}),setDoc(ref(db,'legacy-uid'),{saveJson:'{}'}),setDoc(doc(db,'cdsAdminDrafts','test-draft'),{status:'draft'})]);
 });
});
after(async()=>{if(env)await env.cleanup()});
test('verified owner can read email save',()=>assertSucceeds(getDoc(ref(alice(),aliceEmail))));
test('verified owner can update email save',()=>assertSucceeds(updateDoc(ref(alice(),aliceEmail),{saveJson:'{"money":100}'})));
test('verified owner can create their own profile',()=>assertSucceeds(setDoc(ref(user('new-uid','new@example.invalid'),'new@example.invalid'),{userName:'New'})));
test('another authenticated player cannot read save',()=>assertFails(getDoc(ref(alice(),bobEmail))));
test('another authenticated player cannot update save',()=>assertFails(updateDoc(ref(alice(),bobEmail),{saveJson:'{}'})));
test('another authenticated player cannot create save for third party',()=>assertFails(setDoc(ref(alice(),'third@example.invalid'),{saveJson:'{}'})));
test('owner cannot delete save',()=>assertFails(deleteDoc(ref(alice(),aliceEmail))));
test('signed out client cannot read or write',async()=>{const db=env.unauthenticatedContext().firestore();await assertFails(getDoc(ref(db,aliceEmail)));await assertFails(setDoc(ref(db,'new'),{saveJson:'{}'}));});
test('unverified email cannot access email save',()=>assertFails(getDoc(ref(user('alice-uid',aliceEmail,false),aliceEmail))));
test('legacy UID owner can read and update own save',async()=>{const db=user('legacy-uid');await assertSucceeds(getDoc(ref(db,'legacy-uid')));await assertSucceeds(updateDoc(ref(db,'legacy-uid'),{saveJson:'{"money":50}'}));});
test('another UID cannot read legacy save',()=>assertFails(getDoc(ref(alice(),'legacy-uid'))));
test('client cannot list all player records',()=>assertFails(getDocs(collection(alice(),'usersData'))));
test('client cannot read or list admin drafts',async()=>{const db=alice();await assertFails(getDoc(doc(db,'cdsAdminDrafts','test-draft')));await assertFails(getDocs(collection(db,'cdsAdminDrafts')));});
test('client cannot create update or delete admin drafts',async()=>{const db=alice();await assertFails(setDoc(doc(db,'cdsAdminDrafts','new'),{status:'draft'}));await assertFails(updateDoc(doc(db,'cdsAdminDrafts','test-draft'),{status:'ready'}));await assertFails(deleteDoc(doc(db,'cdsAdminDrafts','test-draft')));});
test('other collections and nested documents denied',async()=>{const db=alice();await assertFails(setDoc(doc(db,'unknown','x'),{value:1}));await assertFails(setDoc(doc(db,'usersData',aliceEmail,'nested','x'),{value:1}));});
