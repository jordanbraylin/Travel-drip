import {stripeEnvironment} from './_stripe-settlement.js';
export function walletFundingStatus(env = process.env) {
  const missing = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'APP_BASE_URL'].filter(name => !String(env[name] || '').trim());
  const environment=stripeEnvironment(env.STRIPE_SECRET_KEY);
  if(env.VERCEL_ENV==='production'&&environment!=='live'&&!missing.includes('STRIPE_SECRET_KEY'))missing.push('STRIPE_SECRET_KEY_LIVE_MODE');
  return {
    environment,
    available: missing.length === 0,
    missing,
    message: missing.length ? 'Payments are temporarily unavailable while the secure payment connection is completed. No money has been moved.' : ''
  };
}
