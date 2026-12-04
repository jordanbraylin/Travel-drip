-- Apply as the project owner. Browser roles may read their own refunds but never mutate money.
begin;
drop policy if exists "Members add own wallet contributions" on public.trip_wallet_contributions;
create table if not exists public.trip_wallet_refunds (
 id uuid primary key default gen_random_uuid(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 contribution_id uuid not null references public.trip_wallet_contributions(id),trip_id uuid not null references public.trips(id),
 trip_wallet_id uuid not null references public.trip_virtual_wallets(id),user_id uuid not null references auth.users(id),
 amount_cents bigint not null check(amount_cents>0),currency text not null,payment_intent text not null,
 idempotency_key text not null,provider_ref text unique,status text not null default 'submitting' check(status in ('submitting','pending','requires_action','succeeded','failed','canceled')),
 unique(user_id,idempotency_key)
);
alter table public.trip_wallet_refunds enable row level security;
drop policy if exists "Users read own wallet refunds" on public.trip_wallet_refunds;
create policy "Users read own wallet refunds" on public.trip_wallet_refunds for select to authenticated using(user_id=auth.uid());
revoke insert,update,delete on public.trip_wallet_contributions from authenticated,anon;
revoke all on public.trip_wallet_refunds from anon,authenticated;
grant select on public.trip_wallet_refunds to authenticated;
grant all on public.trip_wallet_refunds to service_role;
create or replace function public.begin_trip_wallet_refund(p_user_id uuid,p_contribution_id uuid,p_amount_cents bigint,p_key text,p_payment_intent text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.trip_wallet_contributions%rowtype; w public.trip_virtual_wallets%rowtype; r public.trip_wallet_refunds%rowtype;
begin
 select * into c from public.trip_wallet_contributions where id=p_contribution_id and user_id=p_user_id for update;
 if c.id is null then raise exception 'Contribution unavailable';end if;
 select * into r from public.trip_wallet_refunds where user_id=p_user_id and idempotency_key=p_key;
 if r.id is not null then
  if r.contribution_id<>c.id or r.amount_cents<>p_amount_cents or r.payment_intent<>p_payment_intent then raise exception 'Refund retry mismatch';end if;
  return to_jsonb(r);
 end if;
 if not exists(select 1 from public.trip_members where trip_id=c.trip_id and user_id=p_user_id and status='active') then raise exception 'Membership required';end if;
 if p_amount_cents<1 or p_amount_cents>c.refundable_cents or c.status<>'completed' or p_payment_intent !~ '^pi_[A-Za-z0-9]+$' then raise exception 'Funds not refundable';end if;
 select * into w from public.trip_virtual_wallets where id=c.trip_wallet_id for update;
 if w.id is null or w.status<>'active' or w.available_cents<p_amount_cents then raise exception 'Uncommitted funds unavailable';end if;
 insert into public.trip_wallet_refunds(contribution_id,trip_id,trip_wallet_id,user_id,amount_cents,currency,payment_intent,idempotency_key)
 values(c.id,c.trip_id,c.trip_wallet_id,p_user_id,p_amount_cents,c.currency,p_payment_intent,p_key) returning * into r;
 update public.trip_wallet_contributions set refundable_cents=refundable_cents-p_amount_cents where id=c.id;
 update public.trip_virtual_wallets set available_cents=available_cents-p_amount_cents,pending_refund_cents=pending_refund_cents+p_amount_cents where id=w.id;
 update public.wallet_transactions set refundable_cents=greatest(0,refundable_cents-p_amount_cents) where transaction_type='deposit' and metadata->>'contribution_id'=c.id::text;
 insert into public.wallet_transactions(trip_id,group_bank_id,user_id,transaction_type,amount_cents,status,provider,requires_pin,metadata)
 values(c.trip_id,w.group_bank_id,p_user_id,'refund_request',p_amount_cents,'processing','stripe',true,jsonb_build_object('refund_id',r.id,'contribution_id',c.id));
 return to_jsonb(r);
end;$$;
create or replace function public.finish_trip_wallet_refund(p_refund_id uuid,p_provider_ref text,p_status text)
returns void language plpgsql security definer set search_path=public as $$
declare r public.trip_wallet_refunds%rowtype; c public.trip_wallet_contributions%rowtype; w public.trip_virtual_wallets%rowtype;
begin
 select * into r from public.trip_wallet_refunds where id=p_refund_id;
 if r.id is null then raise exception 'Refund unavailable';end if;
 select * into c from public.trip_wallet_contributions where id=r.contribution_id for update;
 select * into w from public.trip_virtual_wallets where id=r.trip_wallet_id for update;
 select * into r from public.trip_wallet_refunds where id=p_refund_id for update;
 if r.provider_ref is not null and r.provider_ref<>p_provider_ref then raise exception 'Refund reference mismatch';end if;
 if r.status in ('succeeded','failed','canceled') then return;end if;
 if p_status not in ('pending','requires_action','succeeded','failed','canceled') or p_provider_ref !~ '^re_[A-Za-z0-9]+$' then raise exception 'Invalid refund state';end if;
 update public.trip_wallet_refunds set status=p_status,provider_ref=p_provider_ref,updated_at=now() where id=r.id;
 if p_status in ('succeeded','failed','canceled') then
  update public.trip_virtual_wallets set pending_refund_cents=pending_refund_cents-r.amount_cents,
   available_cents=available_cents+case when p_status='succeeded' then 0 else r.amount_cents end where id=w.id;
  update public.wallet_transactions set status=case when p_status='succeeded' then 'completed' else 'failed' end,
   transaction_type=case when p_status='succeeded' then 'refund_completed' else 'refund_request' end,provider_ref=p_provider_ref
   where metadata->>'refund_id'=r.id::text;
  if p_status in ('failed','canceled') then
   update public.trip_wallet_contributions set refundable_cents=refundable_cents+r.amount_cents where id=c.id;
   update public.wallet_transactions set refundable_cents=refundable_cents+r.amount_cents where transaction_type='deposit' and metadata->>'contribution_id'=c.id::text;
  elsif (select coalesce(sum(amount_cents),0) from public.trip_wallet_refunds where contribution_id=c.id and status='succeeded')=c.amount_cents then
   update public.trip_wallet_contributions set status='refunded' where id=c.id;
  end if;
 end if;
end;$$;
revoke execute on function public.begin_trip_wallet_refund(uuid,uuid,bigint,text,text) from public,anon,authenticated;
revoke execute on function public.finish_trip_wallet_refund(uuid,text,text) from public,anon,authenticated;
grant execute on function public.begin_trip_wallet_refund(uuid,uuid,bigint,text,text) to service_role;
grant execute on function public.finish_trip_wallet_refund(uuid,text,text) to service_role;
-- A delayed duplicate deposit event after a full refund must not credit again.
create or replace function public.complete_trip_wallet_contribution(
  p_contribution_id uuid,
  p_trip_id uuid,
  p_amount_cents bigint,
  p_provider_ref text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  contribution_record public.trip_wallet_contributions%rowtype;
  wallet_record public.trip_virtual_wallets%rowtype;
begin
  select * into contribution_record
    from public.trip_wallet_contributions
   where id = p_contribution_id
   for update;

  if contribution_record.id is null then
    raise exception 'Wallet contribution was not found';
  end if;
  if contribution_record.trip_id <> p_trip_id
     or contribution_record.amount_cents <> p_amount_cents then
    raise exception 'Wallet contribution metadata does not match';
  end if;
  if contribution_record.status in ('completed', 'refunded') then
    return;
  end if;
  if contribution_record.status not in ('pending', 'processing') then
    raise exception 'Wallet contribution is not payable';
  end if;

  select * into wallet_record
    from public.trip_virtual_wallets
   where id = contribution_record.trip_wallet_id
     and trip_id = contribution_record.trip_id
   for update;
  if wallet_record.id is null or wallet_record.status <> 'active' then
    raise exception 'Trip wallet is not active';
  end if;

  update public.trip_wallet_contributions
     set status = 'completed',
         refundable_cents = contribution_record.amount_cents,
         metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
           'provider', 'stripe_checkout',
           'provider_ref', p_provider_ref,
           'completed_at', now()
         )
   where id = contribution_record.id;

  update public.trip_virtual_wallets
     set available_cents = available_cents + contribution_record.amount_cents,
         total_contributions_cents = total_contributions_cents + contribution_record.amount_cents
   where id = wallet_record.id;

  insert into public.wallet_transactions (
    trip_id, wallet_id, group_bank_id, user_id, transaction_type,
    amount_cents, refundable_cents, status, provider, provider_ref,
    requires_pin, metadata
  ) values (
    contribution_record.trip_id, null, wallet_record.group_bank_id,
    contribution_record.user_id, 'deposit', contribution_record.amount_cents,
    contribution_record.amount_cents, 'completed', 'stripe_checkout',
    p_provider_ref, true,
    jsonb_build_object('contribution_id', contribution_record.id, 'source', 'trip_wallet_add_funds')
  );

  insert into public.notifications (
    trip_id, user_id, notification_type, title, body, channels, status, metadata
  )
  select
    contribution_record.trip_id,
    tm.user_id,
    'wallet_deposit_confirmed',
    'Trip wallet deposit confirmed',
    'A trip wallet deposit was confirmed. Open Travel-Drip to review your contribution and shared wallet.',
    array['in_app','push']::text[],
    'queued',
    jsonb_build_object(
      'contribution_id', contribution_record.id,
      'provider_ref', p_provider_ref
    )
  from public.trip_members tm
  where tm.trip_id = contribution_record.trip_id
    and tm.status = 'active';
end;
$$;


commit;
