begin;
-- Additive event registrations. Apply after the existing event-planning schema.
create table if not exists public.event_registrations (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 ticket_type text not null default 'general',
 ticket_code uuid not null default gen_random_uuid() unique,
 status text not null check(status in ('registered','waitlisted','checked_in','cancelled')),
 created_at timestamptz not null default now(),
 checked_in_at timestamptz,
 unique(event_id,user_id)
);
create index if not exists event_registrations_event_status on public.event_registrations(event_id,status);
alter table public.event_registrations enable row level security;
drop policy if exists "Own or organizer registration access" on public.event_registrations;
create policy "Own or organizer registration access" on public.event_registrations for select to authenticated using(user_id=auth.uid() or public.has_event_role(event_id,array['owner','host','organizer','event_admin']));
-- Writes run through server-validated, service-role-only actions.
create or replace function public.register_free_event(p_event uuid,p_user uuid,p_tier text)
returns public.event_registrations language plpgsql security definer set search_path=public as $$
declare e public.trips; current_row public.event_registrations; cfg jsonb; tier jsonb; cap integer; tier_cap integer; total_count integer; tier_count integer; registration_status text;
begin
 select * into e from public.trips where id=p_event for update;
 if not found or e.status not in ('active','published') then raise exception 'Registration is not open.'; end if;
 if not exists(select 1 from public.trip_members where trip_id=p_event and user_id=p_user and status='active') and not(e.privacy='public' and e.status='published' and e.organization_id is null and e.trip_type not in ('corporate_retreat','business_event')) then raise exception 'An invitation is required.'; end if;
 if e.ends_on<current_date then raise exception 'This event has ended.'; end if;
 if exists(select 1 from public.trip_members where trip_id=p_event and user_id=p_user and status='removed') then raise exception 'An invitation is required.'; end if;
 cfg=coalesce(e.settings->'eventStudio','{}'::jsonb);
 if nullif(cfg->>'rsvpDeadline','') is not null and (cfg->>'rsvpDeadline')::timestamptz<now() then raise exception 'RSVP has closed.'; end if;
 select value into tier from jsonb_array_elements(coalesce(cfg->'tickets','[]'::jsonb)) where value->>'id'=p_tier;
 if tier is null then raise exception 'Choose a ticket category.'; end if;
 if coalesce((tier->>'priceCents')::bigint,0)>0 then raise exception 'Paid tickets require payment-provider setup.'; end if;
 if nullif(tier->>'endsAt','') is not null and (tier->>'endsAt')::timestamptz<now() then raise exception 'This ticket category has closed.'; end if;
 select * into current_row from public.event_registrations where event_id=p_event and user_id=p_user;
 if found and current_row.status<>'cancelled' then return current_row; end if;
 cap=coalesce((cfg->>'capacity')::integer,0);tier_cap=coalesce((tier->>'capacity')::integer,0);
 select count(*) into total_count from public.event_registrations where event_id=p_event and status in ('registered','checked_in');
 select count(*) into tier_count from public.event_registrations where event_id=p_event and ticket_type=p_tier and status in ('registered','checked_in');
 registration_status=case when (cap>0 and total_count>=cap) or (tier_cap>0 and tier_count>=tier_cap) then 'waitlisted' else 'registered' end;
 insert into public.event_registrations(event_id,user_id,ticket_type,status) values(p_event,p_user,p_tier,registration_status)
 on conflict(event_id,user_id) do update set ticket_type=excluded.ticket_type,status=excluded.status,checked_in_at=null returning * into current_row;
 if registration_status='registered' then
 insert into public.trip_members(trip_id,user_id,role,status) values(p_event,p_user,'traveler','active') on conflict(trip_id,user_id) do nothing;
 insert into public.event_members(event_id,user_id,role,status) values(p_event,p_user,'attendee','active') on conflict(event_id,user_id) do nothing;
 end if;
 return current_row;
end $$;
revoke all on function public.register_free_event(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.register_free_event(uuid,uuid,text) to service_role;

-- Host budgets and internal tasks never enter guest-readable trip settings.
create table if not exists public.event_studio_private (
 event_id uuid primary key references public.events(id) on delete cascade,
 payload jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now()
);
alter table public.event_studio_private enable row level security;
drop policy if exists "Event hosts read internal plans" on public.event_studio_private;
create policy "Event hosts read internal plans" on public.event_studio_private for select to authenticated using(public.has_event_role(event_id,array['owner','host','organizer','event_admin']));
revoke insert,update,delete on public.event_studio_private from anon,authenticated;

-- Save the shared design and host-only plan together, with stale-edit protection.
create or replace function public.save_event_studio(p_event uuid,p_expected timestamptz,p_shared jsonb,p_private jsonb)
returns public.trips language plpgsql security definer set search_path=public as $$
declare e public.trips;
begin
 select * into e from public.trips where id=p_event for update;
 if not found or e.updated_at is distinct from p_expected then raise exception 'The event changed. Reload before saving.'; end if;
 insert into public.event_studio_private(event_id,payload,updated_at) values(p_event,p_private,now()) on conflict(event_id) do update set payload=excluded.payload,updated_at=excluded.updated_at;
 update public.trips set settings=coalesce(settings,'{}'::jsonb)||jsonb_build_object('eventStudio',p_shared),starts_on=coalesce(nullif(p_shared->>'startsAt','')::timestamptz::date,starts_on),ends_on=coalesce(nullif(p_shared->>'endsAt','')::timestamptz::date,nullif(p_shared->>'startsAt','')::timestamptz::date,ends_on),updated_at=now() where id=p_event returning * into e;
 update public.events set starts_on=e.starts_on,ends_on=e.ends_on,description=coalesce(p_shared->>'description',description),rsvp_deadline=nullif(p_shared->>'rsvpDeadline','')::timestamptz,updated_at=now() where id=p_event;
 return e;
end $$;
revoke all on function public.save_event_studio(uuid,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_event_studio(uuid,timestamptz,jsonb,jsonb) to service_role;

-- Batch public attendance totals; never return guest identities.
create or replace function public.event_registration_totals(p_events uuid[])
returns table(event_id uuid,registered_count bigint) language sql stable security definer set search_path=public as $$
 select r.event_id,count(*) from public.event_registrations r join public.trips t on t.id=r.event_id where r.event_id=any(p_events[1:60]) and r.status in ('registered','checked_in') and t.privacy='public' and t.status='published' and t.organization_id is null and t.trip_type not in ('corporate_retreat','business_event') group by r.event_id;
$$;
revoke all on function public.event_registration_totals(uuid[]) from public,anon,authenticated;
grant execute on function public.event_registration_totals(uuid[]) to service_role;

-- Event lifecycle values must also be accepted by the canonical trip record.
alter table public.trips drop constraint if exists trips_status_check;
alter table public.trips add constraint trips_status_check check(status in ('draft','active','published','archived','completed','cancelled'));

alter table public.trips drop constraint if exists trips_privacy_check;
alter table public.trips add constraint trips_privacy_check check(privacy in ('private','invite_only','approval_required','public_link','public'));

commit;
