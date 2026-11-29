import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('wallet-studio.js','utf8');
const context=vm.createContext({}); vm.runInContext(source,context);
const access={status:'ready',tripId:'trip',wallet:{currency:'USD'},contributionVisibility:'all_members',contributions:[
 {userId:'me',amountCents:10000,refundableCents:8000,currency:'USD',status:'completed'},
 {userId:'other',amountCents:900000,refundableCents:900000,currency:'USD',status:'completed'},
 {userId:'me',amountCents:3000,refundableCents:0,currency:'USD',status:'processing'},
 {userId:'me',amountCents:5000,refundableCents:0,currency:'USD',status:'failed'},
 {userId:'me',amountCents:1000,refundableCents:0,currency:'EUR',status:'completed'}]};
const snapshot=(data=access,user='me',trip='trip')=>JSON.parse(JSON.stringify(context.walletPersonalSnapshot(data,user,trip)));
assert.deepEqual(snapshot(),{currency:'USD',confirmedCents:10000,refundableCents:8000,pendingCount:1,pendingCents:3000});
assert.equal(snapshot(access,'','trip'),null);
assert.equal(snapshot(access,'me','other-trip'),null);
for(const patch of [{status:'loading'},{status:'error'},{wallet:null},{contributionVisibility:'restricted'}])assert.equal(snapshot({...access,...patch}),null);
assert.deepEqual(snapshot({...access,contributions:[]}),{currency:'USD',confirmedCents:0,refundableCents:0,pendingCount:0,pendingCents:0});
console.log('Wallet studio passed: personal-only totals, currency isolation, confirmed/pending distinction, restricted and stale-trip guards.');

vm.runInContext(fs.readFileSync('trip-workspaces.js','utf8'),context);
const custom=(total,shares)=>Array.from(context.walletCustomSplit(total,shares));
assert.deepEqual(custom('100.00',['60','40']),[6000,4000]);
assert.deepEqual(custom('0.01',['0','0.01']),[0,1]);
for(const [total,shares] of [['100',['30','30']],['100',['-1','101']],['100',['1e2']],['0',['0']],['100',[]],['100',['100.001']]])assert.throws(()=>custom(total,shares));
console.log('Custom split passed: exact totals, zero shares, invalid amounts and participant limits.');
