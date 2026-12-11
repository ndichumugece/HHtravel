begin;

create schema if not exists private;

create table if not exists private.booking_client_identities (
    id uuid primary key default gen_random_uuid(),
    identity_key text not null unique
);

alter table private.booking_client_identities enable row level security;
revoke all on table private.booking_client_identities from public, anon, authenticated;

alter table public.booking_vouchers
    add column if not exists client_id uuid references private.booking_client_identities (id);

create or replace function private.booking_client_identity(guest_name text, guest_contact text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
    normalized_name text := lower(btrim(regexp_replace(normalize(guest_name, NFKC), '[[:space:]]+', ' ', 'g')));
    contact text := btrim(guest_contact);
    email text;
    digits text;
begin
    if normalized_name is null or normalized_name = '' or contact is null or contact = '' then
        return null;
    end if;

    email := substring(contact from '(?i)[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+');
    if email is not null then
        return jsonb_build_array('email', lower(email), normalized_name)::text;
    end if;

    if contact !~ '^\+?[0-9[:space:]().-]+$' then
        return null;
    end if;

    digits := regexp_replace(contact, '[^0-9]', '', 'g');
    if digits like '00%' then
        digits := substring(digits from 3);
    end if;
    if digits ~ '^0[17][0-9]{8}$' then
        digits := '254' || substring(digits from 2);
    elsif digits ~ '^[17][0-9]{8}$' then
        digits := '254' || digits;
    end if;

    if length(digits) between 7 and 15 then
        return jsonb_build_array('phone', digits, normalized_name)::text;
    end if;
    return null;
end;
$$;

create or replace function private.link_booking_client()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    identity text;
begin
    if tg_op = 'UPDATE' then
        if old.client_id is not null
            and new.client_id is not distinct from old.client_id
            and new.guest_name is not distinct from old.guest_name
            and new.guest_contact is not distinct from old.guest_contact then
            return new;
        end if;
    end if;

    identity := private.booking_client_identity(new.guest_name, new.guest_contact);
    new.client_id := null;

    if identity is not null then
        insert into private.booking_client_identities (identity_key)
        values (identity)
        on conflict (identity_key) do update set identity_key = excluded.identity_key
        returning id into new.client_id;
    end if;
    return new;
end;
$$;

revoke all on function private.booking_client_identity(text, text) from public, anon, authenticated;
revoke all on function private.link_booking_client() from public, anon, authenticated;

drop trigger if exists link_booking_client on public.booking_vouchers;
create trigger link_booking_client
    before insert or update of guest_name, guest_contact, client_id on public.booking_vouchers
    for each row execute function private.link_booking_client();

-- Link eligible existing vouchers without editing their guest or booking details.
update public.booking_vouchers
set client_id = null
where client_id is null
  and private.booking_client_identity(guest_name, guest_contact) is not null;

create index if not exists booking_vouchers_client_check_in_idx
    on public.booking_vouchers (client_id, check_in_date desc, id);

-- The caller must be able to read the anchor, and every history row is still
-- subject to the caller's existing booking_vouchers SELECT policies.
create or replace function public.get_client_booking_history(anchor_id uuid)
returns setof public.booking_vouchers
language sql
stable
security invoker
set search_path = ''
as $$
    with anchor as (
        select id, client_id
        from public.booking_vouchers
        where id = anchor_id and auth.uid() is not null
    )
    select booking.*
    from anchor
    join public.booking_vouchers as booking
        on booking.client_id = anchor.client_id
        or (anchor.client_id is null and booking.id = anchor.id);
$$;

revoke all on function public.get_client_booking_history(uuid) from public, anon, authenticated;
grant execute on function public.get_client_booking_history(uuid) to authenticated;

-- Keep the internal client identifier out of guest-facing voucher responses.
create or replace function public.get_public_booking(booking_id uuid)
returns setof public.booking_vouchers
language sql
security definer
set search_path = ''
as $$
    select (jsonb_populate_record(
        null::public.booking_vouchers,
        to_jsonb(booking) - 'itinerary_details' - 'client_id'
    )).*
    from public.booking_vouchers as booking
    where booking.id = booking_id;
$$;
grant execute on function public.get_public_booking(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
