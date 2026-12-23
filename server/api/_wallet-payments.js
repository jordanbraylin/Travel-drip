import {getSupabaseServerConfig} from './_security.js';
import {stripeSecret} from './_stripe-config.js';
import {stripeEnvironment,settleStripeCheckout} from './_stripe-settlement.js';
export async function verifyWalletPassword(user,password,{fetcher=fetch,config=getSupabaseServerConfig()}={}){
 if(typeof password!=='string'||!password||password.length>1024||!user.email)return false;
 try{const r=await fetcher(config.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:config.serviceRoleKey,'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password}),signal:AbortSignal.timeout(10000)});if(!r.ok)return false;const data=await r.json();return data.user?.id===user.id;}catch{return false;}
}
export async function stripeWalletRequest(path,{method='GET',data,idempotencyKey,fetcher=fetch,env=process.env}={}){
 if(!/^\/(?:checkout\/sessions\/cs_[A-Za-z0-9_]+|refunds(?:\/re_[A-Za-z0-9]+)?)$/.test(path))throw new Error('Invalid payment operation.');
 const secret=stripeSecret(env);if(!secret)throw new Error('Secure payment connection unavailable.');
 const r=await fetcher('https://api.stripe.com/v1'+path,{method,headers:{Authorization:'Bearer '+secret,...(data?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{})},...(data?{body:new URLSearchParams(data)}:{}),signal:AbortSignal.timeout(15000)});
 const result=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error('The payment provider could not complete this operation. Retry the same request; do not start another payment.'),{status:502});return result;
}
export async function confirmWalletCheckout(db,user,sessionId,{request=stripeWalletRequest,env=process.env}={}){
 if(!/^cs_[A-Za-z0-9_]+$/.test(sessionId||''))throw new Error('Invalid checkout reference.');
 const session=await request('/checkout/sessions/'+sessionId);if(session.metadata?.user_id!==user.id)throw new Error('This payment does not belong to your account.');
 if(session.payment_status!=='paid'){
  if(session.status==='expired'){
   const mode=stripeEnvironment(stripeSecret(env));if(mode==='unknown'||session.livemode!==(mode==='live')||mode==='test'&&(env.VERCEL_ENV==='production'||env.STRIPE_ALLOW_TEST_SETTLEMENT!=='true'))throw new Error('Checkout environment mismatch.');
   const {data:row,error}=await db.from('trip_wallet_contributions').select('id,user_id,trip_id,trip_wallet_id,amount_cents,currency,status,metadata').eq('id',session.metadata?.contribution_id).eq('user_id',user.id).maybeSingle();
   if(error||!row||row.trip_id!==session.metadata?.trip_id||row.trip_wallet_id!==session.metadata?.trip_wallet_id||row.metadata?.checkoutSessionId!==session.id||row.amount_cents!==session.amount_total||row.currency?.toLowerCase()!==session.currency)throw new Error('Expired checkout does not match this contribution.');
   const {error:saveError}=await db.from('trip_wallet_contributions').update({status:'cancelled',metadata:{...row.metadata,checkoutExpiredAt:new Date().toISOString()}}).eq('id',row.id).eq('user_id',user.id).in('status',['pending','processing']);if(saveError)throw new Error('Expired checkout status could not be updated.');
   return {confirmed:false,expired:true,message:'This checkout expired without a confirmed payment. Start a new Add funds request.'};
  }
  return {confirmed:false,message:'Payment is not confirmed yet. No balance has been added.'};
 }
 const result=await settleStripeCheckout(db,session,session.livemode,stripeSecret(env));if(result.status!==200)throw new Error(result.error);return {confirmed:true,message:'Payment confirmed and recorded in your trip wallet.'};
}
export async function reconcileWalletRefund(db,refund,{env=process.env}={}){
 const mode=stripeEnvironment(stripeSecret(env));if(refund.livemode!==(mode==='live')||mode==='unknown'||mode==='test'&&(env.VERCEL_ENV==='production'||env.STRIPE_ALLOW_TEST_SETTLEMENT!=='true'))throw new Error('Refund environment mismatch.');
 const id=refund.metadata?.wallet_refund_id;if(!id)return {ignored:true};
 const {data:row,error}=await db.from('trip_wallet_refunds').select('*').eq('id',id).maybeSingle();
 const pi=typeof refund.payment_intent==='string'?refund.payment_intent:refund.payment_intent?.id;
 if(error||!row||row.amount_cents!==refund.amount||row.currency.toLowerCase()!==refund.currency||row.payment_intent!==pi||row.provider_ref&&row.provider_ref!==refund.id)throw new Error('Refund confirmation does not match this wallet.');
 const {error:saveError}=await db.rpc('finish_trip_wallet_refund',{p_refund_id:id,p_provider_ref:refund.id,p_status:refund.status});if(saveError)throw new Error('Refund accounting is pending confirmation.');return {refundId:id,status:refund.status};
}
export async function requestWalletRefund(db,user,body,{request=stripeWalletRequest,env=process.env}={}){
 const mode=stripeEnvironment(stripeSecret(env));if(mode==='unknown'||mode==='test'&&(env.VERCEL_ENV==='production'||env.STRIPE_ALLOW_TEST_SETTLEMENT!=='true'))throw new Error('This payment environment cannot issue wallet refunds.');
 if(!Number.isSafeInteger(body.amountCents)||body.amountCents<1||!/^[-a-zA-Z0-9_]{8,120}$/.test(body.idempotencyKey||''))throw new Error('Choose an eligible contribution, refund amount and request reference.');
 const {data:contribution,error}=await db.from('trip_wallet_contributions').select('*').eq('id',body.contributionId).eq('user_id',user.id).eq('trip_id',body.tripId).maybeSingle();
 if(error||!contribution||!contribution.metadata?.checkoutSessionId)throw new Error('Your original contribution could not be verified.');
 // Re-fetch the original payment before reserving money; never trust a client-supplied payment ID.
 const session=await request('/checkout/sessions/'+contribution.metadata.checkoutSessionId);const pi=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id;
 if(session.payment_status!=='paid'||session.metadata?.user_id!==user.id||session.metadata?.contribution_id!==contribution.id||session.metadata?.trip_id!==contribution.trip_id||session.metadata?.trip_wallet_id!==contribution.trip_wallet_id||session.amount_total!==contribution.amount_cents||session.currency?.toUpperCase()!==contribution.currency||session.livemode!==(stripeEnvironment(stripeSecret(env))==='live')||!/^pi_[A-Za-z0-9]+$/.test(pi||''))throw new Error('The original Stripe payment could not be verified.');
 const {data:row,error:reserveError}=await db.rpc('begin_trip_wallet_refund',{p_user_id:user.id,p_contribution_id:contribution.id,p_amount_cents:body.amountCents,p_key:body.idempotencyKey,p_payment_intent:pi});
 if(reserveError||!row)throw new Error('Refund could not be reserved. Check your unused balance and retry the same request.');
 if(['succeeded','failed','canceled'].includes(row.status))return {refundId:row.id,status:row.status};
 // A timeout leaves the reservation intact. Retries reuse the same Stripe key to avoid duplicate refunds.
 if(!row.provider_ref&&Date.now()-Date.parse(row.created_at)>23*3600000)throw new Error('This pending refund needs a provider review before retrying. Do not create another refund.');
 const refund=row.provider_ref?await request('/refunds/'+row.provider_ref):await request('/refunds',{method:'POST',idempotencyKey:'traveldrip-refund-'+row.id,data:{payment_intent:pi,amount:String(row.amount_cents),'metadata[wallet_refund_id]':row.id}});
 return reconcileWalletRefund(db,refund,{env});
}

export async function refreshWalletRefunds(db,user,tripId,{request=stripeWalletRequest,env=process.env}={}){
 const {data:rows,error}=await db.from('trip_wallet_refunds').select('provider_ref').eq('user_id',user.id).eq('trip_id',tripId).in('status',['pending','requires_action']).not('provider_ref','is',null).limit(5);
 if(error)throw new Error('Refund status could not be checked.');
 for(const row of rows||[]){try{const refund=await request('/refunds/'+row.provider_ref);await reconcileWalletRefund(db,refund,{env});}catch{/* Keep existing holds when the provider cannot confirm a change. */}}
}

export async function refreshWalletCheckouts(db,user,tripId,dependencies={}){
 const {data:rows,error}=await db.from('trip_wallet_contributions').select('metadata').eq('user_id',user.id).eq('trip_id',tripId).in('status',['pending','processing']).order('created_at',{ascending:false}).limit(5);
 if(error)throw new Error('Pending payment status could not be checked.');
 for(const row of rows||[]){const id=row.metadata?.checkoutSessionId;if(id)try{await confirmWalletCheckout(db,user,id,dependencies);}catch{/* Preserve pending status when provider verification is unavailable. */}}
}
