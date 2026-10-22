-- P0 security hardening (2026-10-22 audit follow-up)
-- 1. Sellers must not be able to change their own role (privilege escalation).
-- 2. Sellers must not reassign listing ownership.
-- 3. Sellers may only insert their own, non-staff audit events.
-- Apply with: supabase db push  (or run in the Supabase SQL editor)

-- ============================================================
-- profiles: column-scoped updates + role-change guard
-- ============================================================
-- Replace the table-level UPDATE grant with column-scoped grants so the
-- role column cannot be written through PostgREST by end users.
revoke update on table public.profiles from anon, authenticated;
grant update (email, name, phone) on table public.profiles to authenticated;

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Belt and braces: even if grants drift, reject role changes that do not
-- come from the service role.
create or replace function public.prevent_role_self_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'profile role can only be changed by the service role';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_role_guard on public.profiles;
create trigger profiles_role_guard
  before update on public.profiles
  for each row execute function public.prevent_role_self_change();

-- ============================================================
-- listings: sellers keep ownership on update
-- ============================================================
drop policy if exists listings_seller_update on public.listings;
create policy listings_seller_update on public.listings
  for update
  using (seller_id = auth.uid() or public.is_staff())
  with check (seller_id = auth.uid() or public.is_staff());

-- ============================================================
-- listing_events: sellers insert only their own, non-staff event types
-- ============================================================
drop policy if exists events_insert on public.listing_events;
create policy events_insert on public.listing_events
  for insert with check (
    public.is_staff()
    or (
      exists (select 1 from public.listings l
              where l.id = listing_id and l.seller_id = auth.uid())
      and actor_id = auth.uid()
      and actor_role = 'seller'
      and event_type in (
        'listing_created', 'step_advanced', 'price_changed',
        'photo_uploaded', 'photo_removed'
      )
    )
  );
