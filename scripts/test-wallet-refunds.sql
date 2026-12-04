begin;
do $$
declare u uuid; w public.trip_virtual_wallets%rowtype; cid uuid:=gen_random_uuid(); r jsonb; r2 jsonb; k text:=gen_random_uuid()::text; n bigint;
begin
 select tm.user_id into u from public.trip_members tm join auth.users a on a.id=tm.user_id
 where tm.trip_id='b5678a58-cf2d-44f6-a106-8942fc151595' and tm.status='active' and lower(a.email) in ('jordanbraylin@hotmail.com','jordanbraylin@gmail.com') limit 1;
 if u is null then raise exception 'Controlled QA member unavailable';end if;
 select * into w from public.trip_virtual_wallets where trip_id='b5678a58-cf2d-44f6-a106-8942fc151595' and status='active' for update;
 if w.id is null then raise exception 'Controlled QA wallet unavailable';end if;
 update public.trip_virtual_wallets set available_cents=available_cents+1000 where id=w.id;
 insert into public.trip_wallet_contributions(id,trip_wallet_id,trip_id,user_id,amount_cents,currency,status,refundable_cents,metadata)
 values(cid,w.id,w.trip_id,u,1000,w.currency,'completed',1000,'{"qa_rollback_only":true}');
 r:=public.begin_trip_wallet_refund(u,cid,400,k,'pi_fixture');
 r2:=public.begin_trip_wallet_refund(u,cid,400,k,'pi_fixture');
 if r->>'id'<>r2->>'id' then raise exception 'Retry created duplicate refund';end if;
 select available_cents into n from public.trip_virtual_wallets where id=w.id;if n<>w.available_cents+600 then raise exception 'Reservation accounting incorrect';end if;
 perform public.finish_trip_wallet_refund((r->>'id')::uuid,'re_fixturefailed','failed');
 perform public.finish_trip_wallet_refund((r->>'id')::uuid,'re_fixturefailed','failed');
 select available_cents into n from public.trip_virtual_wallets where id=w.id;if n<>w.available_cents+1000 then raise exception 'Failed refund did not restore exactly once';end if;
 r:=public.begin_trip_wallet_refund(u,cid,1000,gen_random_uuid()::text,'pi_fixture');
 begin
  perform public.begin_trip_wallet_refund(u,cid,1,gen_random_uuid()::text,'pi_fixture');
  raise exception 'Over-refund was permitted';
 exception when others then if sqlerrm='Over-refund was permitted' then raise;end if;end;
 perform public.finish_trip_wallet_refund((r->>'id')::uuid,'re_fixturesuccess','pending');
 perform public.finish_trip_wallet_refund((r->>'id')::uuid,'re_fixturesuccess','succeeded');
 perform public.finish_trip_wallet_refund((r->>'id')::uuid,'re_fixturesuccess','succeeded');
 select available_cents into n from public.trip_virtual_wallets where id=w.id;if n<>w.available_cents then raise exception 'Successful refund deducted twice';end if;
 select pending_refund_cents into n from public.trip_virtual_wallets where id=w.id;if n<>w.pending_refund_cents then raise exception 'Pending hold did not clear';end if;
 if not exists(select 1 from public.trip_wallet_contributions where id=cid and status='refunded' and refundable_cents=0) then raise exception 'Contribution not marked refunded';end if;
 perform public.complete_trip_wallet_contribution(cid,w.trip_id,1000,'pi_fixture');
 select available_cents into n from public.trip_virtual_wallets where id=w.id;if n<>w.available_cents then raise exception 'Delayed deposit event recredited refunded money';end if;
 if has_function_privilege('authenticated','public.begin_trip_wallet_refund(uuid,uuid,bigint,text,text)','EXECUTE') then raise exception 'Browser can reserve money directly';end if;
 if has_table_privilege('authenticated','public.trip_wallet_contributions','INSERT') then raise exception 'Browser can fabricate contributions';end if;
end;$$;
select 'PASS: reserve, retry, over-refund prevention, failure recovery, pending/success transitions, duplicate-event accounting and service-only access. All fixtures rolled back.' as verification;
rollback;
