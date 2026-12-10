-- Run after schema.sql: phone accounts always show the number they sign in with.
create or replace function save_profile(p_role text, p_name text, p_phone text, p_wilaya text) returns void
language plpgsql security definer set search_path = public as $$
declare account text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select substring(email from '^p(0[5-7][0-9]{8})@skai90802-dot\.github\.io$') into account from auth.users where id = auth.uid();
  p_phone := coalesce(account, p_phone);
  if length(trim(p_name)) not between 1 and 40 then raise exception 'Enter your name'; end if;
  if p_phone !~ '^0[5-7][0-9]{8}$' then raise exception 'Invalid phone number (example: 0550123456)'; end if;
  if length(p_wilaya) not between 1 and 40 then raise exception 'Choose your wilaya'; end if;
  insert into profiles (id, role, name, phone, wilaya) values (auth.uid(), p_role, trim(p_name), p_phone, p_wilaya)
  on conflict (id) do update set name = excluded.name, phone = excluded.phone, wilaya = excluded.wilaya;
end $$;
