import {stripeSecret} from './_stripe-config.js';
export function stripeEnvironment(secret=stripeSecret()){const match=/^(?:sk|rk)_(live|test)_/.exec(String(secret||''));return match?.[1]||'unknown';}
export async function settleStripeCheckout(db,session,eventMode,secret=stripeSecret()){
 if(session.payment_status!=='paid')return {status:400,error:'Stripe payment is not paid.'};
 const environment=stripeEnvironment(secret);
 if(environment==='test'&&(process.env.VERCEL_ENV==='production'||process.env.STRIPE_ALLOW_TEST_SETTLEMENT!=='true'))return {status:400,error:'Test payments cannot credit this wallet.'};
 if(environment==='unknown')return {status:503,error:'Stripe payment verification is not configured.'};
 if(typeof eventMode!=='boolean'||session.livemode!==eventMode||eventMode!==(environment==='live'))return {status:400,error:'Stripe environment does not match this wallet.'};
 const contributionId=session.metadata?.contribution_id||session.client_reference_id,tripId=session.metadata?.trip_id;
 const amount=Number(session.amount_total),currency=String(session.currency||'').toUpperCase();
 if(!contributionId||!tripId||!Number.isSafeInteger(amount)||amount<1||!/^[A-Z]{3}$/.test(currency)||!session.id)return {status:400,error:'Contribution metadata is incomplete.'};
 const {data:record,error}=await db.from('trip_wallet_contributions').select('id,trip_id,trip_wallet_id,user_id,amount_cents,currency,status,metadata').eq('id',contributionId).maybeSingle();
 if(error)return {status:503,error:'Wallet contribution verification is temporarily unavailable.'};
 if(!record||record.trip_id!==tripId||record.amount_cents!==amount||record.currency?.toUpperCase()!==currency||record.trip_wallet_id!==session.metadata?.trip_wallet_id||record.user_id!==session.metadata?.user_id||record.metadata?.checkoutSessionId!==session.id)return {status:400,error:'Stripe payment does not match the saved contribution.'};
 const reference=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id||session.id;
 const {error:completionError}=await db.rpc('complete_trip_wallet_contribution',{p_contribution_id:contributionId,p_trip_id:tripId,p_amount_cents:amount,p_provider_ref:reference});
 if(completionError)return {status:503,error:'The payment could not be recorded yet. Stripe will retry confirmation.'};
 return {status:200,contributionId,tripId};
}
