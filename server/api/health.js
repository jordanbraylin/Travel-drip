import {duffelConfig} from './_duffel.js';
import {stripeSecret} from './_stripe-config.js';
import {walletFundingStatus} from './_wallet-funding.js';
import {stripeEnvironment} from './_stripe-settlement.js';
import { applySecurityHeaders } from "./_security.js";

export default function handler(_request, response) {
  applySecurityHeaders(response);
  const requiredChecks = {
    supabasePublicUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseServerUrlConfigured: Boolean(process.env.SUPABASE_URL),
    supabasePublishableKeyConfigured: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
        || process.env.SUPABASE_PUBLISHABLE_KEY
        || process.env.SUPABASE_ANON_KEY
    ),
    supabaseServiceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    adminEmailsConfigured: Boolean(process.env.SUPABASE_ADMIN_EMAILS),
    guestAccessPepperConfigured: Boolean(process.env.GUEST_ACCESS_PEPPER),
    vapidSubjectConfigured: Boolean(process.env.VAPID_SUBJECT),
    vapidPublicKeyConfigured: Boolean(process.env.VAPID_PUBLIC_KEY),
    vapidPrivateKeyConfigured: Boolean(process.env.VAPID_PRIVATE_KEY),
    cronSecretConfigured: Boolean(process.env.CRON_SECRET),
    appBaseUrlConfigured: Boolean(process.env.APP_BASE_URL)
  };
  const capabilityChecks = {
    stripeSecretConfigured: Boolean(stripeSecret()),
    stripeWebhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET)
  };
  const missingRequired = Object.entries(requiredChecks)
    .filter(([, configured]) => !configured)
    .map(([name]) => name);
  const requiredEnvNames = {
    supabasePublicUrlConfigured: "NEXT_PUBLIC_SUPABASE_URL",
    supabaseServerUrlConfigured: "SUPABASE_URL",
    supabasePublishableKeyConfigured: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    supabaseServiceRoleConfigured: "SUPABASE_SERVICE_ROLE_KEY",
    adminEmailsConfigured: "SUPABASE_ADMIN_EMAILS",
    guestAccessPepperConfigured: "GUEST_ACCESS_PEPPER",
    vapidSubjectConfigured: "VAPID_SUBJECT",
    vapidPublicKeyConfigured: "VAPID_PUBLIC_KEY",
    vapidPrivateKeyConfigured: "VAPID_PRIVATE_KEY",
    cronSecretConfigured: "CRON_SECRET",
    appBaseUrlConfigured: "APP_BASE_URL"
  };
  const capabilityEnvNames = {
    stripeSecretConfigured: "STRIPE_SECRET_KEY",
    stripeWebhookConfigured: "STRIPE_WEBHOOK_SECRET"
  };
  const missingCapabilities = Object.entries(capabilityChecks)
    .filter(([, configured]) => !configured)
    .map(([name]) => name);
  const optionalChecks = {
    ghlApiKeyConfigured: Boolean(process.env.GHL_API_KEY),
    ghlLocationConfigured: Boolean(process.env.GHL_LOCATION_ID),
    ghlPipelineConfigured: Boolean(process.env.GHL_PIPELINE_ID),
    ghlWorkflowConfigured: Boolean(process.env.GHL_DEFAULT_WORKFLOW_ID),
    googlePlacesConfigured: Boolean(process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY),
    flightAwareConfigured: Boolean(process.env.FLIGHTAWARE_API_KEY || process.env.FLIGHT_TRACKING_API_KEY),
    duffelConfigured:duffelConfig().configured,
    duffelSearchEnabled:duffelConfig().searchEnabled,
    duffelHotelsEnabled:duffelConfig().searchEnabled&&duffelConfig().staysEnabled,
    duffelMode:duffelConfig().mode,
    duffelBookingEnabled:duffelConfig().linksEnabled,
    amadeusFlightsConfigured: Boolean(process.env.AMADEUS_CLIENT_ID && process.env.AMADEUS_CLIENT_SECRET),
    amadeusHotelsConfigured: Boolean(process.env.AMADEUS_CLIENT_ID && process.env.AMADEUS_CLIENT_SECRET),
    openAiConfigured: Boolean(process.env.OPENAI_API_KEY),
    openAiModelConfigured: Boolean(process.env.OPENAI_MODEL),
    geminiFreeConfigured: process.env.GEMINI_FREE_TIER_CONFIRMED === 'true' && Boolean(process.env.GEMINI_API_KEY)
  };
  const requiredFeatures = {
    walletFunding: walletFundingStatus().available,
    webSearch: true,
    flightTracking: optionalChecks.flightAwareConfigured,
    hotelAvailability: optionalChecks.amadeusHotelsConfigured || optionalChecks.duffelHotelsEnabled,
    aiResearch: optionalChecks.geminiFreeConfigured || process.env.ALLOW_PAID_AI === 'true' && optionalChecks.openAiConfigured && optionalChecks.openAiModelConfigured
  };
  const unavailableFeatures = Object.entries(requiredFeatures).filter(([, configured]) => !configured).map(([name]) => name);
  const coreReady = missingRequired.length === 0;
  const configurationReady = coreReady && unavailableFeatures.length === 0;
  response.status(200).json({
    ok: true,
    app: "Travel-Drip",
    ready: configurationReady,
    coreReady,
    configurationReady,
    readinessStatus: !coreReady ? "blocked" : configurationReady ? "verification_required" : "limited",
    verificationScope: "configuration_only",
    providerConnectivityVerified: false,
    sharedSearchProtection: "database_rpc",
    searchProtectionVerified: false,
    primarySearchProvider: "openstreetmap_and_wikipedia",
    searchMode: "in_app_places_and_guides",
    freeWebSearchConfigured: true,
    unavailableFeatures,
    missingRequired,
    missingRequiredEnv: missingRequired.map((name) => requiredEnvNames[name] || name),
    missingCapabilities,
    missingCapabilityEnv: missingCapabilities.map((name) => capabilityEnvNames[name] || name),
    requiredChecks,
    capabilityChecks,
    optionalChecks,
    supabaseUrlConfigured: requiredChecks.supabasePublicUrlConfigured && requiredChecks.supabaseServerUrlConfigured,
    ...requiredChecks,
    ...capabilityChecks,
    ...optionalChecks,
    aiMode: process.env.ALLOW_PAID_AI === 'true' ? 'paid_provider' : optionalChecks.geminiFreeConfigured ? 'gemini_public_guides' : 'free_guides',
    travelBookingConfigured: duffelConfig().mode==='production'&&duffelConfig().linksEnabled,
    travelBookingMode: duffelConfig().configured?(duffelConfig().mode==='test'?'duffel_test':'duffel_search_and_verified_confirmations'):'saved_research_and_manual_confirmations',
    flightSearchEnvironment: process.env.AMADEUS_API_BASE_URL === "https://api.amadeus.com" ? "production" : "test",
    paidAiEnabled: process.env.ALLOW_PAID_AI === 'true',
    freeGuidedPlanningAvailable: true,
    invitationAiConfigured: Boolean(process.env.ALLOW_PAID_AI === 'true' && process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL),
    stripeEnvironment: stripeEnvironment(),
    walletFundingMissing: walletFundingStatus().missing,
    walletFundingConfigured: walletFundingStatus().available
  });
}
