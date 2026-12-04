import {stripeWalletRequest,reconcileWalletRefund} from '../server/api/_wallet-payments.js';
import {settleStripeCheckout} from '../server/api/_stripe-settlement.js';
import { createHmac, timingSafeEqual } from "node:crypto";
import { applySecurityHeaders, createSupabaseAdminClient } from "../server/api/_security.js";
import { dispatchQueuedNotifications } from "../server/api/_push-notifications.js";

export const config = { api: { bodyParser: false } };

async function rawBody(request) {
  if (Buffer.isBuffer(request.rawBody)) return request.rawBody.toString("utf8");
  if (typeof request.rawBody === "string") return request.rawBody;
  if (Buffer.isBuffer(request.body)) return request.body.toString("utf8");
  if (typeof request.body === "string") return request.body;
  if (!request[Symbol.asyncIterator]) return "";
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_048_576) throw new Error("Stripe webhook payload is too large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function validStripeSignature(payload, header, secret) {
  const parts = String(header || "").split(",").reduce((result, item) => {
    const [key, value] = item.trim().split("=", 2);
    if (key && value) result[key] = result[key] ? [].concat(result[key], value) : value;
    return result;
  }, {});
  const timestamp = Number(parts.t);
  const signature = Array.isArray(parts.v1) ? parts.v1 : [parts.v1];
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  return signature.some((candidate) => {
    if (!/^[a-f0-9]{64}$/i.test(candidate || "")) return false;
    return timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(candidate, "utf8"));
  });
}

export default async function handler(request, response) {
  applySecurityHeaders(response);
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ error: "Method not allowed" });
    return;
  }

  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || "").trim();
  let payload;
  try {
    payload = await rawBody(request);
  } catch (_error) {
    response.status(400).json({ error: "Invalid webhook payload" });
    return;
  }
  if (!secret || !payload || !validStripeSignature(payload, request.headers["stripe-signature"], secret)) {
    response.status(400).json({ error: "Invalid Stripe webhook signature" });
    return;
  }

  let event;
  try {
    event = JSON.parse(payload);
  } catch (_error) {
    response.status(400).json({ error: "Invalid webhook payload" });
    return;
  }

  if(['refund.created','refund.updated','refund.failed'].includes(event.type)) {
    const object=event.data?.object||{};if(!object.metadata?.wallet_refund_id){response.status(200).json({received:true,ignored:true});return;}
    const {client:db}=createSupabaseAdminClient();if(!db){response.status(503).json({error:'Refund storage unavailable.'});return;}
    try{if(!/^re_[A-Za-z0-9]+$/.test(object.id||''))throw new Error();const refund=await stripeWalletRequest('/refunds/'+object.id);await reconcileWalletRefund(db,refund);response.status(200).json({received:true});}catch{response.status(503).json({error:'Refund reconciliation pending. Stripe should retry.'});}return;
  }
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
    response.status(200).json({ received: true, ignored: true });
    return;
  }

  const session = event.data?.object || {};
  if (session.payment_status !== "paid") {
    response.status(200).json({ received: true, pending: true });
    return;
  }

  // Other Checkout products on the same Stripe account are not wallet deposits.
  if (!session.metadata?.contribution_id && !session.metadata?.trip_id) {
    response.status(200).json({received:true,ignored:true});return;
  }
  const { client: supabase, error: configError } = createSupabaseAdminClient();
  if (configError || !supabase) { response.status(503).json({error:"Payment storage is temporarily unavailable."});return; }
  const settled=await settleStripeCheckout(supabase,session,event.livemode);
  if(settled.status!==200){response.status(settled.status).json({error:settled.error});return;}
  const {contributionId,tripId}=settled;

  let push = { enabled: false, sent: 0, checked: 0 };
  try {
    const { data: notifications } = await supabase
      .from("notifications")
      .select("id")
      .eq("trip_id", tripId)
      .eq("notification_type", "wallet_deposit_confirmed")
      .contains("metadata", { contribution_id: contributionId })
      .eq("status", "queued");
    push = await dispatchQueuedNotifications(supabase, { notificationIds: (notifications || []).map((item) => item.id) });
  } catch (pushError) {
    console.error("Wallet deposit push dispatch failed", pushError);
  }

  response.status(200).json({ received: true, contributionCompleted: true, push });
}
