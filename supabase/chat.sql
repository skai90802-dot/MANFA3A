-- Chat between a customer and a plumber who sent a price. Run after schema.sql.
create table messages (
  id bigint generated always as identity primary key,
  request_id bigint not null references requests on delete cascade,
  worker_id uuid not null references profiles on delete cascade,
  sender_id uuid not null references profiles on delete cascade,
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index messages_thread on messages (request_id, worker_id, id);
alter table messages enable row level security;

create function can_chat(p_request bigint, p_worker uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from requests r where r.id = p_request
    and (auth.uid() = r.client_id or auth.uid() = p_worker)
    and ((r.status = 'agreed' and r.worker_id = p_worker)
      or (r.status = 'open' and exists (select 1 from offers o where o.request_id = r.id and o.worker_id = p_worker)))) $$;

create function chat(p_request bigint, p_worker uuid) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not can_chat(p_request, p_worker) then raise exception 'This conversation is no longer available'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('mine', sender_id = auth.uid(), 'body', body) order by id)
    from messages where request_id = p_request and worker_id = p_worker), '[]');
end $$;

create function send_message(p_request bigint, p_worker uuid, p_body text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_chat(p_request, p_worker) then raise exception 'This conversation is no longer available'; end if;
  if coalesce(length(trim(p_body)), 0) not between 1 and 500 then raise exception 'Write a message'; end if;
  if (select count(*) from messages where request_id = p_request and worker_id = p_worker) >= 200 then
    raise exception 'This conversation is full'; end if;
  insert into messages (request_id, worker_id, sender_id, body) values (p_request, p_worker, auth.uid(), trim(p_body));
end $$;

-- Messages are deleted when the request closes.
create function wipe_chat() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from messages where request_id = new.id;
  return new;
end $$;
create trigger wipe_chat after update of status on requests for each row
  when (new.status in ('done','cancelled')) execute function wipe_chat();

revoke execute on function can_chat(bigint,uuid), chat(bigint,uuid), send_message(bigint,uuid,text), wipe_chat() from public, anon, authenticated;
grant execute on function chat(bigint,uuid), send_message(bigint,uuid,text) to authenticated;
