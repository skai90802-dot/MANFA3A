-- MANFA3A database. Run once in Supabase: SQL Editor > New query > paste > Run.
-- Tables have row level security with no policies: all access goes through the functions below.
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('client','worker')),
  name text not null, phone text not null, wilaya text not null,
  lat double precision, lng double precision, seen_at timestamptz,
  photos text[] not null default '{}'
);
create table requests (
  id bigint generated always as identity primary key,
  client_id uuid not null references profiles on delete cascade,
  worker_id uuid references profiles on delete set null,
  service text not null, price int not null, area text not null, wilaya text not null,
  lat double precision, lng double precision,
  status text not null default 'open' check (status in ('open','agreed','done','cancelled')),
  agreed_price int, rating int check (rating between 1 and 5),
  created_at timestamptz not null default now()
);
create unique index one_active_request on requests (client_id) where status in ('open','agreed');
create table offers (
  id bigint generated always as identity primary key,
  request_id bigint not null references requests on delete cascade,
  worker_id uuid not null references profiles on delete cascade,
  price int not null, turn text not null check (turn in ('client','worker')),
  unique (request_id, worker_id)
);
alter table profiles enable row level security;
alter table requests enable row level security;
alter table offers enable row level security;

create function price_ok(s text, p int) returns boolean language sql immutable as $$
  select coalesce(p between 500 and case s when 'install' then 2000 when 'mixer' then 2500
    when 'leak' then 4000 when 'stop' then 1200 when 'flex' then 2500 end, false) $$;

create function my_profile() returns profiles language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  select * into p from profiles where id = auth.uid();
  if p.id is null then raise exception 'Complete your profile first'; end if;
  return p;
end $$;

-- Public card of a plumber: no phone, no email.
create function worker_card(w uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'photos', p.photos,
    'rating', (select round(avg(rating), 1) from requests where worker_id = p.id and rating is not null),
    'jobs', (select count(*) from requests where worker_id = p.id and status = 'done'))
  from profiles p where p.id = w $$;

create function save_profile(p_role text, p_name text, p_phone text, p_wilaya text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(p_name)) not between 1 and 40 then raise exception 'Enter your name'; end if;
  if p_phone !~ '^0[5-7][0-9]{8}$' then raise exception 'Invalid phone number (example: 0550123456)'; end if;
  if length(p_wilaya) not between 1 and 40 then raise exception 'Choose your wilaya'; end if;
  insert into profiles (id, role, name, phone, wilaya) values (auth.uid(), p_role, trim(p_name), p_phone, p_wilaya)
  on conflict (id) do update set name = excluded.name, phone = excluded.phone, wilaya = excluded.wilaya;
end $$;

create function home() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then return null; end if;
  return jsonb_build_object(
    'profile', jsonb_build_object('role', me.role, 'name', me.name, 'phone', me.phone, 'wilaya', me.wilaya,
      'photos', me.photos, 'sharing', coalesce(me.seen_at > now() - interval '12 hours', false)),
    'active', (select to_jsonb(r) || jsonb_build_object(
        'contact', (select jsonb_build_object('name', name, 'phone', phone) from profiles where id = r.worker_id),
        'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'price', o.price, 'turn', o.turn,
            'worker', worker_card(o.worker_id)) order by o.id) from offers o where o.request_id = r.id and r.status = 'open'), '[]'))
      from requests r where r.client_id = me.id and r.status in ('open','agreed')),
    'open', coalesce((select jsonb_agg(x.j) from (select jsonb_build_object('id', r.id, 'service', r.service, 'price', r.price,
          'area', r.area, 'lat', round(r.lat::numeric, 2), 'lng', round(r.lng::numeric, 2),
          'offer', (select jsonb_build_object('id', o.id, 'price', o.price, 'turn', o.turn) from offers o where o.request_id = r.id and o.worker_id = me.id)) j
        from requests r where me.role = 'worker' and r.wilaya = me.wilaya and r.status = 'open' and r.client_id <> me.id
        order by r.id desc limit 30) x), '[]'),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'service', r.service, 'area', r.area, 'price', r.agreed_price,
          'lat', r.lat, 'lng', r.lng, 'contact', jsonb_build_object('name', c.name, 'phone', c.phone)))
        from requests r join profiles c on c.id = r.client_id where r.worker_id = me.id and r.status = 'agreed'), '[]')
  );
end $$;

create function create_request(p_service text, p_price int, p_area text, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
declare me profiles := my_profile();
begin
  if me.role <> 'client' then raise exception 'Only customers can do this'; end if;
  if not price_ok(p_service, p_price) then raise exception 'Price is outside the allowed range'; end if;
  if length(trim(p_area)) not between 1 and 80 then raise exception 'Enter your neighbourhood or town'; end if;
  if exists (select 1 from requests where client_id = me.id and status in ('open','agreed')) then
    raise exception 'You already have an active request'; end if;
  insert into requests (client_id, service, price, area, wilaya, lat, lng)
  values (me.id, p_service, p_price, trim(p_area), me.wilaya, p_lat, p_lng);
end $$;

create function make_offer(p_request bigint, p_price int) returns void language plpgsql security definer set search_path = public as $$
declare me profiles := my_profile(); r requests;
begin
  if me.role <> 'worker' then raise exception 'Only plumbers can do this'; end if;
  select * into r from requests where id = p_request for update;
  if r.id is null or r.status <> 'open' or r.wilaya <> me.wilaya or r.client_id = me.id then
    raise exception 'This request is no longer available'; end if;
  if not price_ok(r.service, p_price) then raise exception 'Price is outside the allowed range'; end if;
  insert into offers (request_id, worker_id, price, turn) values (r.id, me.id, p_price, 'client')
  on conflict (request_id, worker_id) do update set price = excluded.price, turn = 'client';
end $$;

create function counter_offer(p_offer bigint, p_price int) returns void language plpgsql security definer set search_path = public as $$
declare o offers; r requests;
begin
  select * into o from offers where id = p_offer;
  select * into r from requests where id = o.request_id for update;
  select * into o from offers where id = p_offer;
  if o.id is null or r.client_id is distinct from auth.uid() or r.status <> 'open' or o.turn <> 'client' then
    raise exception 'This offer is no longer available'; end if;
  if not price_ok(r.service, p_price) then raise exception 'Price is outside the allowed range'; end if;
  update offers set price = p_price, turn = 'worker' where id = o.id;
end $$;

-- Only the side whose turn it is can accept, and only the price they saw.
create function accept_offer(p_offer bigint, p_price int) returns void language plpgsql security definer set search_path = public as $$
declare o offers; r requests;
begin
  select * into o from offers where id = p_offer;
  select * into r from requests where id = o.request_id for update;
  select * into o from offers where id = p_offer;
  if o.id is null or r.status <> 'open' then raise exception 'This offer is no longer available'; end if;
  if auth.uid() is distinct from (case o.turn when 'client' then r.client_id else o.worker_id end) then
    raise exception 'It is not your turn'; end if;
  if o.price <> p_price then raise exception 'The price changed, check it again'; end if;
  update requests set status = 'agreed', worker_id = o.worker_id, agreed_price = o.price where id = r.id;
end $$;

create function close_request(p_request bigint, p_done boolean, p_rating int default null) returns void
language plpgsql security definer set search_path = public as $$
declare r requests;
begin
  select * into r from requests where id = p_request for update;
  if r.id is null or r.status not in ('open','agreed') or auth.uid() is null
     or (auth.uid() is distinct from r.client_id and auth.uid() is distinct from r.worker_id) then
    raise exception 'This request is closed'; end if;
  if p_done then
    if auth.uid() <> r.client_id or r.status <> 'agreed' or p_rating is null or p_rating not between 1 and 5 then
      raise exception 'Only the customer can confirm, with a rating'; end if;
    update requests set status = 'done', rating = p_rating where id = r.id;
  else
    update requests set status = 'cancelled' where id = r.id;
  end if;
end $$;

create function share_location(p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare me profiles := my_profile(); show boolean := p_lat is not null and p_lng is not null;
begin
  if me.role <> 'worker' then raise exception 'Only plumbers can do this'; end if;
  update profiles set lat = case when show then round(p_lat::numeric, 2) end,
    lng = case when show then round(p_lng::numeric, 2) end, seen_at = case when show then now() end where id = me.id;
end $$;

create function plumbers() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := my_profile();
begin
  return coalesce((select jsonb_agg(x.j) from (select worker_card(p.id) || jsonb_build_object('lat', p.lat, 'lng', p.lng) j
    from profiles p where p.role = 'worker' and p.wilaya = me.wilaya and p.lat is not null
      and p.seen_at > now() - interval '12 hours' limit 30) x), '[]');
end $$;

create function set_photo(p_path text, p_add boolean) returns void language plpgsql security definer set search_path = public as $$
declare me profiles := my_profile();
begin
  if me.role <> 'worker' or p_path not like me.id || '/%' then raise exception 'Not allowed'; end if;
  if p_add and cardinality(me.photos) >= 6 then raise exception 'Up to 6 photos'; end if;
  update profiles set photos = case when p_add then array_append(photos, p_path) else array_remove(photos, p_path) end where id = me.id;
end $$;

create function delete_account() returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update requests set status = 'cancelled' where worker_id = auth.uid() and status = 'agreed';
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function home(), save_profile(text,text,text,text), create_request(text,int,text,double precision,double precision),
  make_offer(bigint,int), counter_offer(bigint,int), accept_offer(bigint,int), close_request(bigint,boolean,int),
  share_location(double precision,double precision), plumbers(), set_photo(text,boolean), delete_account() to authenticated;
revoke execute on function my_profile(), worker_card(uuid) from authenticated;

-- Work photos: public to view, each plumber writes only in their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work', 'work', true, 6000000, array['image/jpeg','image/png','image/webp']);
create policy "own photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'work' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos read" on storage.objects for select to authenticated
  using (bucket_id = 'work' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'work' and (storage.foldername(name))[1] = auth.uid()::text);
