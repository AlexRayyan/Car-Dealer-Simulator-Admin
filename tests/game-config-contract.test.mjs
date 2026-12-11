import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bundledDefaults,parseStrictJson,validateConfiguration} from '../shared/game-config.mjs';
import {pricePreview} from '../shared/economy-preview.mjs';

const initial={basePrice:10000,year:2026,mileage:0,condition:100,paintCondition:100,demandDay:3,
 vehicleType:'',colorChange:false,personality:'normal',openingRoll:.5,preferenceMatch:1,
 preferredPaint:false,proposedPrice:10000,previousLow:11000,remainingRounds:4};

test('Unity export is accepted without an optional remote catalog; all 43 rows are checked',()=>{
 const cfg=structuredClone(bundledDefaults);
 delete cfg.vehicle_catalog;
 assert.equal(Object.keys(cfg).length+2,16);
 assert.equal(cfg.facility_unlock_config.length,43);
 assert.deepEqual(validateConfiguration(cfg),[]);
 cfg.facility_unlock_config.pop();
 assert.match(validateConfiguration(cfg).join(' '),/All 43/);
});

test('invalid ranges, probabilities, dependency cycles and unsupported prefab activation are blocked',()=>{
 const cfg=structuredClone(bundledDefaults);
 cfg.rental_config.minimumHourlyRate=5001;
 cfg.negotiation_config.personalities.selective.walkAway=1.1;
 cfg.facility_unlock_config.find(row=>row.id==='repair_shop').parentId='ML-1_0';
 cfg.vehicle_catalog.find(row=>!row.prefabId).available=true;
 const issues=validateConfiguration(cfg).join('\n');
 for(const expected of [/must not exceed/,/walkAway/,/Circular/,/no compatible installed prefab/])assert.match(issues,expected);
});

test('Unity Phase4RentalOperationTests.DefaultHourlyQuoteRoundsToNearestFive fixture',()=>{
 for(const [basePrice,expected] of [[2000,30],[4900,75],[6000,90],[10000,150],[25000,375],[50000,750]])
  assert.equal(pricePreview({...initial,basePrice},bundledDefaults,2026).hourlyRate,expected);
 assert.equal(pricePreview({...initial,basePrice:500},bundledDefaults,2026).hourlyRate,25);
});

test('Unity Phase3WorkshopOperationTests repair valuation and expense fixture',()=>{
 const estimate=pricePreview({...initial,basePrice:7700,condition:60},bundledDefaults,2026);
 assert.deepEqual([estimate.market,estimate.repairExpense,estimate.repairProfit],[6000,1778,-78]);
});

test('independent depreciation and buyer acceptance vary with the expected inputs',()=>{
 const worn=pricePreview({...initial,condition:50,paintCondition:20},bundledDefaults,2026);
 assert.ok(Math.abs(worn.mechanicalDepreciation-.275)<1e-9);
 assert.ok(Math.abs(worn.paintDepreciation-.12)<1e-9);
 const result=pricePreview(initial,bundledDefaults,2026);
 assert.equal(result.openingOffer,8900);
 assert.equal(result.ceiling,11000);
 assert.ok(Math.abs(result.acceptance-Math.pow(1000/1870,1.25))<1e-9);
 assert.equal(pricePreview({...initial,proposedPrice:12000},bundledDefaults,2026).acceptance,0);
});


test('configuration JSON rejects duplicate keys, including escaped equivalents',()=>{
 assert.throws(()=>parseStrictJson('{"plant":1,"\u0070lant":2}'),/duplicate object key/);
 assert.throws(()=>parseStrictJson('[{"level":1,"level":2}]'),/duplicate object key/);
 assert.deepEqual(parseStrictJson('{"sample":"text with a colon: }", "rows":[{"level":1},{"level":2}]}'),
  {sample:'text with a colon: }',rows:[{level:1},{level:2}]});
});


test('Unity integer fields reject decimal or exponent spellings in preserved JSON',()=>{
 assert.throws(()=>parseStrictJson('{"startingLevel":1e0}','progression_config'),/integer JSON tokens/);
 assert.throws(()=>parseStrictJson('[{"level":1.0}]','facility_unlock_config'),/integer JSON tokens/);
 assert.doesNotThrow(()=>parseStrictJson('{"minimumRentalHours":1,"incomeMultiplier":1.0}','rental_config'));
 assert.doesNotThrow(()=>parseStrictJson('{"combinationWeights":{"x":1.0}}','combined_order_config'));
});
