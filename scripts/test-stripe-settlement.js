import assert from 'node:assert/strict';
import {settleStripeCheckout,stripeEnvironment} from '../server/api/_stripe-settlement.js';
assert.equal(stripeEnvironment('sk_live_test-only'),'live');assert.equal(stripeEnvironment('rk_test_test-only'),'test');assert.equal(stripeEnvironment(''),'unknown');
const original={id:'contribution',trip_id:'trip',trip_wallet_id:'wallet',user_id:'user',amount_cents:1000,currency:'USD',status:'processing',metadata:{checkoutSessionId:'cs_live_fixture'}};
const session={id:'cs_live_fixture',livemode:true,amount_total:1000,currency:'usd',payment_intent:'pi_fixture',metadata:{contribution_id:'contribution',trip_id:'trip',trip_wallet_id:'wallet',user_id:'user'}};
let row=structuredClone(original),rpcCalls=0,dbError=false;
const db={from(){return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:row,error:null})};},rpc:async(name,args)=>{rpcCalls++;assert.equal(name,'complete_trip_wallet_contribution');assert.equal(args.p_amount_cents,1000);return {error:dbError?{message:'PRIVATE DATABASE DETAIL'}:null};}};
let result=await settleStripeCheckout(db,session,true,'sk_live_test-only');assert.equal(result.status,200);assert.equal(rpcCalls,1);
for(const patch of [{currency:'EUR'},{amount_cents:1001},{trip_id:'other'},{user_id:'other'},{trip_wallet_id:'other'},{metadata:{checkoutSessionId:'other'}}]){row={...original,...patch};result=await settleStripeCheckout(db,session,true,'sk_live_test-only');assert.equal(result.status,400);assert.equal(rpcCalls,1,'Mismatched paid events cannot credit wallets');}
row=original;
assert.equal((await settleStripeCheckout(db,{...session,livemode:false},false,'sk_live_test-only')).status,400);
assert.equal((await settleStripeCheckout(db,session,true,'sk_test_test-only')).status,400);
assert.equal((await settleStripeCheckout(db,session,true,'unknown')).status,503);
dbError=true;result=await settleStripeCheckout(db,session,true,'sk_live_test-only');assert.equal(result.status,503);assert.doesNotMatch(JSON.stringify(result),/PRIVATE DATABASE DETAIL/);
console.log('Stripe settlement passed: mode, currency, amount, trip, member, wallet and Checkout Session binding before the atomic credit RPC; safe retriable failure.');
