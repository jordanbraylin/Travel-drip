import {stripeSecret,stripePublishable,verifyStripeAccount} from '../server/api/_stripe-config.js';
import assert from 'node:assert/strict';
import {settleStripeCheckout,stripeEnvironment} from '../server/api/_stripe-settlement.js';
assert.equal(stripeEnvironment('sk_live_test-only'),'live');assert.equal(stripeEnvironment('rk_test_test-only'),'test');assert.equal(stripeEnvironment(''),'unknown');
const original={id:'contribution',trip_id:'trip',trip_wallet_id:'wallet',user_id:'user',amount_cents:1000,currency:'USD',status:'processing',metadata:{checkoutSessionId:'cs_live_fixture'}};
const session={payment_status:'paid',id:'cs_live_fixture',livemode:true,amount_total:1000,currency:'usd',payment_intent:'pi_fixture',metadata:{contribution_id:'contribution',trip_id:'trip',trip_wallet_id:'wallet',user_id:'user'}};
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

const production={VERCEL_ENV:'production',STRIPE_SECRET_KEY:'sk_test_fixture',LIVE_STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_PUBLISHABLE_KEY:'pk_test_fixture',NEXT_PUBLIC_LIVE_STRIPE_PUBLISHABLE_KEY:'pk_live_fixture'};
assert.equal(stripeSecret(production),'sk_live_fixture');assert.equal(stripeSecret({...production,VERCEL_ENV:'preview'}),'sk_test_fixture');assert.equal(stripePublishable(production),'pk_live_fixture');assert.equal(stripePublishable({...production,VERCEL_ENV:'preview'}),'pk_test_fixture');
let requests=0;let status=await verifyStripeAccount(production,{fetch:async(url,options)=>{requests++;assert.equal(url,'https://api.stripe.com/v1/account');assert.equal(options.method,undefined,'Read-only GET; no charge or Checkout Session');assert.equal(options.headers.Authorization,'Bearer sk_live_fixture');return {ok:true,json:async()=>({id:'acct_fixture',charges_enabled:true,payouts_enabled:true,requirements:{past_due:['external_account']},PRIVATE_BUSINESS:'never returned'})};}});assert.equal(status.connected,true);assert.equal(status.chargesEnabled,true);assert.equal(status.requiresAccountAction,true);assert.doesNotMatch(JSON.stringify(status),/PRIVATE_BUSINESS|acct_fixture|sk_live/);
status=await verifyStripeAccount(production,{fetch:async()=>({ok:false,status:401})});assert.equal(status.connected,false);assert.equal(requests,1);
console.log('Live Stripe configuration passed: production-only credential selection, matching publishable mode, read-only account verification and private-account-field exclusion.');
