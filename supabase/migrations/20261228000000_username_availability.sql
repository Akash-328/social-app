-- Public, read-only availability check used during pre-authentication signup.
-- This function does not reserve a username. A username is claimed only when
-- create_identity() successfully creates the Personal identity after sign-in.
create or replace function public.is_personal_username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select
    coalesce(p_username, '') ~ '^[a-zA-Z0-9_]{3,20}$'
    and not exists (
      select 1
      from public.identities as identity_row
      where identity_row.space::text = 'personal'
        and lower(identity_row.username) = lower(trim(p_username))
    );
$function$;

revoke all on function public.is_personal_username_available(text) from public;
grant execute on function public.is_personal_username_available(text) to anon, authenticated;

comment on function public.is_personal_username_available(text) is
  'Returns whether a valid Personal username is currently unused; does not reserve it.';
