import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {stripeCheckout} from '../server/api/wallet.js';
import {verifyWalletPassword,requestWalletRefund,reconcileWalletRefund,confirmWalletCheckout} from '../server/api/_wallet-payments.js';
const user={id:'u1',email:'controlled@example.com'};
let calls=0;
assert.equal(await verifyWalletPassword(user,'',{fetcher:async()=>{calls++;}}),false);assert.equal(calls,0);
assert.equal(await verifyWalletPassword(user,'wrong',{config:{url:'https://example.com',serviceRoleKey:'fixture'},fetcher:async()=>({ok:false})}),false);
assert.equal(await verifyWalletPassword(user,'correct',{config:{url:'https://example.com',serviceRoleKey:'fixture'},fetcher:async(_url,req)=>{assert.equal(JSON.parse(req.body).email,user.email);return {ok:true,json:async()=>({user:{id:'another'}})};}}),false);
assert.equal(await verifyWalletPassword(user,'correct',{config:{url:'https://example.com',serviceRoleKey:'fixture'},fetcher:async()=>({ok:true,json:async()=>({user:{id:user.id}})})}),true);
const originalFetch=globalThis.fetch,oldEnv={...process.env};
try{
 process.env.VERCEL_ENV='preview';process.env.STRIPE_SECRET_KEY='sk_test_fixture';process.env.STRIPE_WEBHOOK_SECRET='whsec_fixture';process.env.APP_BASE_URL='https://travel-drip.com';
 globalThis.fetch=async(url,req)=>{calls++;assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');assert.equal(req.headers.Authorization,'Bearer sk_test_fixture');assert.equal(req.headers['Idempotency-Key'],'traveldrip-wallet-c1');const form=new URLSearchParams(req.body);assert.equal(form.get('line_items[0][price_data][unit_amount]'),'1000');assert.equal(form.get('metadata[user_id]'),'u1');return {ok:true,json:async()=>({id:'cs_test_fixture',url:'https://checkout.stripe.com/c/pay/fixture'})};};
 const result=await stripeCheckout({headers:{}},{id:'c1'},{userId:'u1',trip:{id:'t1',title:'QA'},wallet:{id:'w1'},},1000,'USD');assert.equal(result.id,'cs_test_fixture');
}finally{globalThis.fetch=originalFetch;for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv);}
const env={VERCEL_ENV:'production',LIVE_STRIPE_SECRET_KEY:'sk_live_fixture'};
const contribution={id:'c1',user_id:'u1',trip_id:'t1',trip_wallet_id:'w1',amount_cents:1000,currency:'USD',metadata:{checkoutSessionId:'cs_fixture'}};
const paid={payment_status:'paid',livemode:true,payment_intent:'pi_fixture',amount_total:1000,currency:'usd',metadata:{user_id:'u1',contribution_id:'c1',trip_id:'t1',trip_wallet_id:'w1'}};
let writes=0,refundCalls=0;let reserved={id:'r1',amount_cents:400,currency:'USD',payment_intent:'pi_fixture',status:'submitting',created_at:new Date().toISOString()};
const db={from(name){return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:name==='trip_wallet_contributions'?contribution:reserved})};},rpc:async(name)=>{writes++;return {data:name==='begin_trip_wallet_refund'?reserved:null,error:null};}};
const body={tripId:'t1',contributionId:'c1',amountCents:400,idempotencyKey:'refund-fixture'};
const request=async(path,options)=>{if(path.startsWith('/checkout/'))return paid;refundCalls++;assert.equal(options.idempotencyKey,'traveldrip-refund-r1');assert.equal(options.data.payment_intent,'pi_fixture');return {id:'re_fixture',livemode:true,payment_intent:'pi_fixture',amount:400,currency:'usd',status:'succeeded',metadata:{wallet_refund_id:'r1'}};};
let result=await requestWalletRefund(db,user,body,{request,env});assert.equal(result.status,'succeeded');assert.equal(writes,2);assert.equal(refundCalls,1);
writes=0;await assert.rejects(requestWalletRefund(db,user,body,{env,request:async()=>({...paid,metadata:{...paid.metadata,user_id:'another'}})}));assert.equal(writes,0,'Mismatched payments cannot reserve or refund funds');
reserved={...reserved,status:'succeeded'};result=await requestWalletRefund(db,user,body,{request,env});assert.equal(refundCalls,1,'Completed retry cannot create another refund');
await assert.rejects(reconcileWalletRefund(db,{id:'re_fixture',livemode:false,metadata:{wallet_refund_id:'r1'}},{env}));
await assert.rejects(confirmWalletCheckout(db,user,'cs_fixture',{env,request:async()=>({...paid,metadata:{user_id:'another'}})}));
result=await confirmWalletCheckout(db,user,'cs_fixture',{env,request:async()=>({...paid,payment_status:'unpaid'})});assert.equal(result.confirmed,false);
reserved={...reserved,status:'submitting',created_at:'2000-01-01'};const beforeRefundCalls=refundCalls;await assert.rejects(requestWalletRefund(db,user,body,{request,env}),/provider review/);assert.equal(refundCalls,beforeRefundCalls);
console.log('Wallet payments passed: actual checkout helper, verified account password, original-payment ownership/mode/amount, durable refund key, no repeat refund, stale-attempt guard and unpaid-return rejection. No network calls or money moved.');

let starts=0;const postContext=vm.createContext({applySecurityHeaders:()=>{},requireAuthenticatedUser:async()=>({user,supabase:db}),getRequestBody:r=>r.body,sanitizeText:v=>v,takeSearchSlot:async()=>true,verifyWalletPassword:async(_u,p)=>p==='correct',createContributionCheckout:async()=>{starts++;}});
const walletSource=readFileSync(new URL('../server/api/wallet.js',import.meta.url),'utf8');vm.runInContext(walletSource.slice(walletSource.indexOf('export default async function handler')).replace('export default ',''),postContext);
for(const password of [undefined,'wrong','correct']){postContext.req={method:'POST',body:{action:'create_contribution_checkout',password}};postContext.res={status(n){this.code=n;return this;},json(v){this.body=v;}};await vm.runInContext('handler(req,res)',postContext);if(password!=='correct')assert.equal(postContext.res.code,403);}
assert.equal(starts,1,'Only a verified password can reach contribution checkout through the API handler');

let cancelled=false;
const expiredDb={from(){const q={select(){return q;},eq(){return q;},maybeSingle:async()=>({data:{...contribution,status:'processing'}}),update(v){assert.equal(v.status,'cancelled');cancelled=true;return q;},in(_key,states){assert.deepEqual(states,['pending','processing']);return Promise.resolve({error:null});}};return q;}};
result=await confirmWalletCheckout(expiredDb,user,'cs_fixture',{env,request:async()=>({...paid,id:'cs_fixture',status:'expired',payment_status:'unpaid'})});assert.equal(result.expired,true);assert.equal(cancelled,true);
cancelled=false;await assert.rejects(confirmWalletCheckout(expiredDb,user,'cs_other',{env,request:async()=>({...paid,id:'cs_other',status:'expired',payment_status:'unpaid'})}));assert.equal(cancelled,false,'Do not cancel a contribution bound to another checkout');
