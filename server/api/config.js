import {stripePublishable} from './_stripe-config.js';
import { applySecurityHeaders } from "./_security.js";

export default function handler(_request, response) {
  applySecurityHeaders(response);
  response.status(200).json({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL
      || process.env.SUPABASE_URL
      || "https://osjexitranwtndehqyxw.supabase.co",
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.SUPABASE_ANON_KEY
      || "",
    stripePublishableKey: stripePublishable(),
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || ""
  });
}
