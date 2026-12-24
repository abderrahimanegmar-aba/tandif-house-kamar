-- TANDIF HOUSE KAMAR: database for the shop and both dashboards.
-- Run once in Supabase > SQL Editor. The browser demo runs this same file.
--
-- Security model: no table is readable or writable from the browser.
-- Everything goes through the functions below, and each one checks the role.
--   visitors : shop_data, place_order
--   client   : products, stock, orders, returns, subscriptions
--   owner    : all of the above + ads, revenue, templates, settings

create table profiles (
  user_id uuid primary key,
  role text not null check (role in ('owner', 'client')),
  name text not null default ''
);

create table settings (
  id int primary key default 1 check (id = 1),
  delivery_fee numeric(10,2) check (delivery_fee >= 0),          -- null = confirmed on WhatsApp
  sub_discount numeric(5,2) not null default 0 check (sub_discount between 0 and 50),
  reminder_days int not null default 4 check (reminder_days between 0 and 20),
  meta_pixel_id text not null default '' check (meta_pixel_id ~ '^[0-9]*$'),
  demo boolean not null default false
);
insert into settings (id) values (1);

create table categories (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name_fr text not null,
  name_ar text not null,
  sort int not null default 0
);

create table products (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  kind text not null default 'product' check (kind in ('product', 'pack')),
  category_id text references categories (id),
  name_fr text not null check (length(name_fr) between 2 and 120),
  name_ar text not null check (length(name_ar) between 2 and 120),
  desc_fr text not null default '',
  desc_ar text not null default '',
  size text not null default '',
  image text not null default '',
  price numeric(10,2) not null check (price >= 0),
  cost numeric(10,2) not null default 0 check (cost >= 0),
  stock int not null default 0 check (stock >= 0),
  low_stock int not null default 5 check (low_stock >= 0),
  usage_key text not null default '',            -- which quiz need this covers
  uses_per_unit numeric(10,2) not null default 0 check (uses_per_unit >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table pack_items (
  pack_id bigint not null references products (id) on delete cascade,
  product_id bigint not null references products (id),
  qty int not null check (qty between 1 and 50),
  primary key (pack_id, product_id)
);

create table subscriptions (
  id bigint generated always as identity primary key,
  name text not null, phone text not null, city text not null, address text not null,
  lang text not null default 'ar',
  items jsonb not null,                          -- [{product_id, qty, every}]: every = sent every N months
  cycle int not null default 1,                  -- months since the first order (which was cycle 0)
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  next_date date not null,
  created_at timestamptz not null default now()
);

create table orders (
  id bigint generated always as identity (start with 1001) primary key,
  request_key uuid not null unique,              -- a double click cannot create two orders
  name text not null, phone text not null, city text not null, address text not null,
  note text not null default '',
  lang text not null default 'ar',
  subtotal numeric(10,2) not null,
  discount numeric(10,2) not null default 0,
  delivery_fee numeric(10,2),
  status text not null default 'new'
    check (status in ('new', 'confirmed', 'shipped', 'delivered', 'refused', 'cancelled')),
  subscription_id bigint references subscriptions (id),
  source text not null default '', campaign text not null default '',
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index on orders (created_at);
create index on orders (phone, created_at);

create table order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references orders (id) on delete cascade,
  product_id bigint not null references products (id),
  name text not null,
  qty int not null check (qty between 1 and 50),
  price numeric(10,2) not null,
  cost numeric(10,2) not null,
  components jsonb not null                      -- what leaves the shelf, frozen at order time
);
create index on order_items (order_id);

create table returns (
  id bigint generated always as identity primary key,
  order_item_id bigint not null references order_items (id),
  qty int not null check (qty > 0),
  restocked boolean not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table stock_moves (
  id bigint generated always as identity primary key,
  product_id bigint not null references products (id),
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('delivery', 'correction', 'loss', 'order', 'cancel', 'return')),
  note text not null default '',
  created_at timestamptz not null default now()
);

create table templates (
  id bigint generated always as identity primary key,
  name text not null unique,
  data jsonb not null
);

create table ad_spend (
  id bigint generated always as identity primary key,
  day date not null,
  platform text not null,
  campaign text not null default '',
  amount numeric(10,2) not null check (amount > 0),   -- in DH
  unique (day, platform, campaign)
);

-- ---------------------------------------------------------------- helpers

create function my_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where user_id = auth.uid() $$;

create function need_staff() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
end $$;

create function need_owner() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'owner' then raise exception 'not_allowed' using errcode = '42501'; end if;
end $$;

-- A pack is available as many times as its scarcest component allows.
create function available(p products) returns int language sql stable security definer set search_path = public as $$
  select case when p.kind = 'product' then p.stock
    else coalesce((select min(case when c.active then c.stock / i.qty else 0 end)
                   from pack_items i join products c on c.id = i.product_id
                   where i.pack_id = p.id), 0) end::int
$$;

create function move_stock(p_product bigint, p_delta int, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare left_now int; label text;
begin
  select stock, name_fr into left_now, label from products where id = p_product and kind = 'product' for update;
  if not found then raise exception 'product_not_found'; end if;
  if left_now + p_delta < 0 then raise exception 'not_enough_stock: %', label; end if;
  update products set stock = stock + p_delta where id = p_product;
  insert into stock_moves (product_id, delta, reason, note) values (p_product, p_delta, p_reason, coalesce(p_note, ''));
end $$;

-- Adds priced lines to an order. Prices always come from the products table.
create function add_items(p_order bigint, p_items jsonb) returns numeric
language plpgsql security definer set search_path = public as $$
declare line record; p products; comp jsonb; unit_cost numeric; total numeric := 0;
begin
  for line in
    select (x ->> 'product_id')::bigint as product_id, sum((x ->> 'qty')::int)::int as qty
    from jsonb_array_elements(p_items) x group by 1 order by 1
  loop
    if line.qty is null or line.qty not between 1 and 50 then raise exception 'bad_quantity'; end if;
    select * into p from products where id = line.product_id and active;
    if not found then raise exception 'product_not_found'; end if;
    if available(p) < line.qty then raise exception 'not_enough_stock: %', p.name_fr; end if;
    if p.kind = 'pack' then
      select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'qty', i.qty) order by i.product_id), sum(c.cost * i.qty)
        into comp, unit_cost
        from pack_items i join products c on c.id = i.product_id where i.pack_id = p.id;
    else
      comp := jsonb_build_array(jsonb_build_object('product_id', p.id, 'qty', 1));
      unit_cost := p.cost;
    end if;
    insert into order_items (order_id, product_id, name, qty, price, cost, components)
      values (p_order, p.id, p.name_fr, line.qty, p.price, unit_cost, comp);
    total := total + p.price * line.qty;
  end loop;
  return total;
end $$;

-- ---------------------------------------------------------------- visitors

create function shop_data() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' - 'reminder_days' from settings s),
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.sort, c.id), '[]') from categories c),
    'products', (select coalesce(jsonb_agg(
        (to_jsonb(p) - 'cost' - 'stock' - 'low_stock' - 'active' - 'created_at')
        || jsonb_build_object(
          'available', least(available(p), 50),
          'items', (select coalesce(jsonb_agg(jsonb_build_object('product_id', i.product_id, 'qty', i.qty)), '[]')
                    from pack_items i where i.pack_id = p.id))
        order by p.id), '[]') from products p where p.active))
$$;

create function place_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s settings; o orders; v_phone text; v_sub bigint; v_total numeric; v_items jsonb := p -> 'items'; v_plan jsonb;
  v_name text := trim(coalesce(p ->> 'name', '')); v_city text := trim(coalesce(p ->> 'city', ''));
  v_address text := trim(coalesce(p ->> 'address', '')); v_key uuid := (p ->> 'request_key')::uuid;
  v_lang text := case when p ->> 'lang' = 'fr' then 'fr' else 'ar' end;
begin
  select * into o from orders where request_key = v_key;
  if found then return jsonb_build_object('order_no', o.id, 'subtotal', o.subtotal, 'discount', o.discount, 'delivery_fee', o.delivery_fee); end if;

  v_phone := regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+]', '', 'g');
  v_phone := regexp_replace(v_phone, '^(\+212|00212|212)0?', '0');
  if v_phone !~ '^0[5-7][0-9]{8}$' then raise exception 'bad_phone'; end if;
  if length(v_name) not between 3 and 80 or length(v_city) not between 2 and 60
     or length(v_address) not between 5 and 300 or length(coalesce(p ->> 'note', '')) > 500 then
    raise exception 'bad_details'; end if;
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) not between 1 and 40 then
    raise exception 'empty_cart'; end if;
  -- One phone at a time, so parallel requests cannot slip past the limit.
  perform pg_advisory_xact_lock(hashtext(v_phone));
  if (select count(*) from orders where phone = v_phone and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too_many_orders'; end if;

  select * into s from settings;
  if coalesce((p ->> 'monthly')::boolean, false) then
    select jsonb_agg(jsonb_build_object('product_id', (x ->> 'product_id')::bigint, 'qty', (x ->> 'qty')::int,
        'every', least(12, greatest(1, coalesce((x ->> 'every')::int, 1))))) into v_plan from jsonb_array_elements(v_items) x;
    insert into subscriptions (name, phone, city, address, lang, items, next_date)
      values (v_name, v_phone, v_city, v_address, v_lang, v_plan, (current_date + interval '1 month')::date)
      returning id into v_sub;
  end if;
  insert into orders (request_key, name, phone, city, address, note, lang, subtotal, delivery_fee, subscription_id, source, campaign)
    values (v_key, v_name, v_phone, v_city, v_address, trim(coalesce(p ->> 'note', '')), v_lang, 0, s.delivery_fee, v_sub,
            left(coalesce(p ->> 'source', ''), 60), left(coalesce(p ->> 'campaign', ''), 120))
    returning * into o;
  v_total := add_items(o.id, v_items);
  update orders set subtotal = v_total,
      discount = case when v_sub is null then 0 else round(v_total * s.sub_discount / 100, 2) end
    where id = o.id returning * into o;
  return jsonb_build_object('order_no', o.id, 'subtotal', o.subtotal, 'discount', o.discount, 'delivery_fee', o.delivery_fee);
end $$;

-- ---------------------------------------------------------------- client + owner

create function admin_data() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform need_staff();
  return jsonb_build_object(
    'role', my_role(),
    'settings', (select to_jsonb(s) - 'id' from settings s),
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.sort, c.id), '[]') from categories c),
    'products', (select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('available', available(p),
        'items', (select coalesce(jsonb_agg(jsonb_build_object('product_id', i.product_id, 'qty', i.qty)), '[]') from pack_items i where i.pack_id = p.id))
        order by p.id), '[]') from products p),
    'orders', (select coalesce(jsonb_agg(to_jsonb(o) || jsonb_build_object('items',
        (select jsonb_agg(to_jsonb(i) - 'components' || jsonb_build_object('returned',
            (select coalesce(sum(r.qty), 0) from returns r where r.order_item_id = i.id)) order by i.id)
         from order_items i where i.order_id = o.id)) order by o.id desc), '[]')
      from (select * from orders order by id desc limit 500) o),
    'returns', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('name', i.name, 'order_id', i.order_id) order by r.id desc), '[]')
      from (select * from returns order by id desc limit 200) r join order_items i on i.id = r.order_item_id),
    'moves', (select coalesce(jsonb_agg(to_jsonb(m) order by m.id desc), '[]') from (select * from stock_moves order by id desc limit 200) m),
    'subscriptions', (select coalesce(jsonb_agg(to_jsonb(s) order by s.next_date, s.id), '[]') from subscriptions s where s.status <> 'cancelled'),
    'customers', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from (
        select phone, (array_agg(name order by id desc))[1] as name, (array_agg(city order by id desc))[1] as city,
          (array_agg(lang order by id desc))[1] as lang,
          count(*) filter (where status = 'delivered') as delivered, count(*) filter (where status = 'refused') as refused,
          max(created_at) as last_order
        from orders group by phone order by 5 desc, 7 desc limit 500) c),
    'templates', (select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]') from templates t));
end $$;

create function save_product(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint := (p ->> 'id')::bigint; v_kind text := coalesce(p ->> 'kind', 'product'); v_start int := coalesce((p ->> 'stock')::int, 0);
begin
  perform need_staff();
  if v_id is null then
    insert into products (slug, kind, category_id, name_fr, name_ar, price) values
      (p ->> 'slug', v_kind, nullif(p ->> 'category_id', ''), trim(p ->> 'name_fr'), trim(p ->> 'name_ar'), (p ->> 'price')::numeric)
      returning id into v_id;
    if v_kind = 'product' and v_start > 0 then perform move_stock(v_id, v_start, 'delivery', 'Stock initial'); end if;
  end if;
  -- Stock is never edited here: it only changes through move_stock, so the history stays complete.
  update products set category_id = nullif(p ->> 'category_id', ''), name_fr = trim(p ->> 'name_fr'), name_ar = trim(p ->> 'name_ar'),
      desc_fr = coalesce(p ->> 'desc_fr', ''), desc_ar = coalesce(p ->> 'desc_ar', ''), size = coalesce(p ->> 'size', ''),
      image = coalesce(p ->> 'image', ''), price = (p ->> 'price')::numeric, cost = coalesce((p ->> 'cost')::numeric, 0),
      low_stock = coalesce((p ->> 'low_stock')::int, 5), usage_key = coalesce(p ->> 'usage_key', ''),
      uses_per_unit = coalesce((p ->> 'uses_per_unit')::numeric, 0), active = coalesce((p ->> 'active')::boolean, true)
    where id = v_id returning kind into v_kind;
  if not found then raise exception 'product_not_found'; end if;
  if v_kind = 'pack' then
    if coalesce(jsonb_array_length(p -> 'items'), 0) = 0 then raise exception 'empty_pack'; end if;
    if exists (select 1 from jsonb_array_elements(p -> 'items') x join products c on c.id = (x ->> 'product_id')::bigint where c.kind = 'pack') then
      raise exception 'pack_in_pack'; end if;
    delete from pack_items where pack_id = v_id;
    insert into pack_items (pack_id, product_id, qty)
      select v_id, (x ->> 'product_id')::bigint, (x ->> 'qty')::int from jsonb_array_elements(p -> 'items') x;
  end if;
  return v_id;
end $$;

create function adjust_stock(p_product bigint, p_delta int, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_staff();
  if p_reason not in ('delivery', 'correction', 'loss') then raise exception 'bad_reason'; end if;
  perform move_stock(p_product, p_delta, p_reason, p_note);
end $$;

-- new > confirmed (stock leaves) > shipped > delivered or refused. Cancelling a confirmed order puts stock back.
create function set_order_status(p_order bigint, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare o orders; line record;
begin
  perform need_staff();
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'order_not_found'; end if;
  if not ((o.status = 'new' and p_status in ('confirmed', 'cancelled'))
       or (o.status = 'confirmed' and p_status in ('shipped', 'cancelled'))
       or (o.status = 'shipped' and p_status in ('delivered', 'refused'))) then
    raise exception 'bad_transition'; end if;
  if p_status = 'confirmed' or (p_status = 'cancelled' and o.status = 'confirmed') then
    for line in
      select (c ->> 'product_id')::bigint as product_id, sum((c ->> 'qty')::int * i.qty)::int as qty
      from order_items i, jsonb_array_elements(i.components) c where i.order_id = o.id group by 1 order by 1
    loop
      if p_status = 'confirmed' then perform move_stock(line.product_id, -line.qty, 'order', 'Commande ' || o.id);
      else perform move_stock(line.product_id, line.qty, 'cancel', 'Commande ' || o.id); end if;
    end loop;
  end if;
  update orders set status = p_status, delivered_at = case when p_status = 'delivered' then now() else delivered_at end where id = o.id;
end $$;

create function record_return(p_item bigint, p_qty int, p_restock boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare i order_items; v_status text; line record;
begin
  perform need_staff();
  select * into i from order_items where id = p_item for update;
  if not found then raise exception 'order_not_found'; end if;
  select status into v_status from orders where id = i.order_id;
  if v_status not in ('delivered', 'refused') then raise exception 'return_too_early'; end if;
  if p_qty < 1 or p_qty + (select coalesce(sum(qty), 0) from returns where order_item_id = i.id) > i.qty then
    raise exception 'return_too_many'; end if;
  insert into returns (order_item_id, qty, restocked, reason) values (i.id, p_qty, p_restock, coalesce(p_reason, ''));
  if p_restock then
    for line in select (c ->> 'product_id')::bigint as product_id, (c ->> 'qty')::int * p_qty as qty from jsonb_array_elements(i.components) c order by 1 loop
      perform move_stock(line.product_id, line.qty, 'return', 'Commande ' || i.order_id);
    end loop;
  end if;
end $$;

-- confirm: the customer said yes on WhatsApp, so create this month's order. skip: move one month on.
create function sub_action(p_sub bigint, p_action text) returns bigint language plpgsql security definer set search_path = public as $$
declare s subscriptions; st settings; v_order bigint; v_total numeric; v_next date; v_due jsonb;
begin
  perform need_staff();
  select * into s from subscriptions where id = p_sub for update;
  if not found or s.status = 'cancelled' then raise exception 'sub_not_found'; end if;
  v_next := (greatest(s.next_date, current_date) + interval '1 month')::date;
  if p_action = 'confirm' then
    if s.status <> 'active' then raise exception 'sub_paused'; end if;
    select jsonb_agg(x) into v_due from jsonb_array_elements(s.items) x where s.cycle % (x ->> 'every')::int = 0;
    if v_due is null then raise exception 'nothing_due'; end if;
    select * into st from settings;
    insert into orders (request_key, name, phone, city, address, lang, subtotal, delivery_fee, subscription_id, source)
      values (gen_random_uuid(), s.name, s.phone, s.city, s.address, s.lang, 0, st.delivery_fee, s.id, 'abonnement') returning id into v_order;
    v_total := add_items(v_order, v_due);
    update orders set subtotal = v_total, discount = round(v_total * st.sub_discount / 100, 2) where id = v_order;
    perform set_order_status(v_order, 'confirmed');
    update subscriptions set next_date = v_next, cycle = cycle + 1 where id = s.id;
  elsif p_action = 'skip' then update subscriptions set next_date = v_next, cycle = cycle + 1 where id = s.id;
  elsif p_action = 'pause' then update subscriptions set status = 'paused' where id = s.id;
  elsif p_action = 'resume' then update subscriptions set status = 'active', next_date = greatest(next_date, current_date) where id = s.id;
  elsif p_action = 'cancel' then update subscriptions set status = 'cancelled' where id = s.id;
  else raise exception 'bad_action'; end if;
  return v_order;
end $$;

-- ---------------------------------------------------------------- owner only

create function save_template(p_name text, p_data jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need_owner();
  if length(trim(p_name)) < 2 then raise exception 'bad_details'; end if;
  insert into templates (name, data) values (trim(p_name), p_data) on conflict (name) do update set data = excluded.data;
end $$;

create function save_ad_spend(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need_owner();
  insert into ad_spend (day, platform, campaign, amount)
    values ((p ->> 'day')::date, trim(p ->> 'platform'), trim(coalesce(p ->> 'campaign', '')), (p ->> 'amount')::numeric)
    on conflict (day, platform, campaign) do update set amount = excluded.amount;
end $$;

create function delete_ad_spend(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin perform need_owner(); delete from ad_spend where id = p_id; end $$;

create function save_settings(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need_owner();
  update settings set delivery_fee = (p ->> 'delivery_fee')::numeric, sub_discount = (p ->> 'sub_discount')::numeric,
    reminder_days = (p ->> 'reminder_days')::int, meta_pixel_id = coalesce(p ->> 'meta_pixel_id', '') where id = 1;
end $$;

-- Revenue counts delivered orders only, on their delivery day, minus returned goods. Delivery fees are left out.
create function owner_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform need_owner();
  with day_of as (
    select o.*, (o.created_at at time zone 'Africa/Casablanca')::date as d, (o.delivered_at at time zone 'Africa/Casablanca')::date as dd from orders o
  ), sold as (
    select o.id, o.dd, o.source, o.campaign,
      sum((i.qty - x.back) * i.price) * (1 - case when o.subtotal > 0 then o.discount / o.subtotal else 0 end) as revenue,
      sum((i.qty - x.kept) * i.cost) as cost
    from day_of o join order_items i on i.order_id = o.id
    cross join lateral (select coalesce(sum(qty), 0) as back, coalesce(sum(qty) filter (where restocked), 0) as kept from returns where order_item_id = i.id) x
    where o.status = 'delivered' and o.dd between p_from and p_to group by o.id, o.dd, o.source, o.campaign, o.discount, o.subtotal
  ), placed as (select * from day_of where d between p_from and p_to),
  spend as (select * from ad_spend where day between p_from and p_to)
  select jsonb_build_object(
    'revenue', (select coalesce(round(sum(revenue), 2), 0) from sold),
    'cost', (select coalesce(round(sum(cost), 2), 0) from sold),
    'delivered', (select count(*) from sold),
    'orders', (select count(*) from placed),
    'refused', (select count(*) from placed where status = 'refused'),
    'closed', (select count(*) from placed where status in ('delivered', 'refused')),
    'ads', (select coalesce(sum(amount), 0) from spend),
    'stock_value', (select coalesce(sum(stock * cost), 0) from products where kind = 'product'),
    'active_subs', (select count(*) from subscriptions where status = 'active'),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date,
        'revenue', (select coalesce(round(sum(revenue), 2), 0) from sold where dd = g::date),
        'ads', (select coalesce(sum(amount), 0) from spend where day = g::date)) order by g), '[]')
      from generate_series(p_from, p_to, interval '1 day') g),
    'sources', (select coalesce(jsonb_agg(to_jsonb(q) order by q.orders desc), '[]') from (
        select case when source = '' then 'direct' else source end as source, campaign, count(*) as orders,
          count(*) filter (where status = 'delivered') as delivered,
          count(*) filter (where status = 'refused') as refused
        from placed group by 1, 2) q),
    'top', (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
        select i.name, sum(i.qty) as qty from order_items i join sold s on s.id = i.order_id group by i.name order by 2 desc, 1 limit 8) q),
    'spend', (select coalesce(jsonb_agg(to_jsonb(a) order by a.day desc, a.id desc), '[]') from spend a)
  ) into r;
  return r;
end $$;

-- ---------------------------------------------------------------- permissions

do $$
declare t text; f regprocedure;
begin
  foreach t in array array['profiles','settings','categories','products','pack_items','subscriptions','orders','order_items','returns','stock_moves','templates','ad_spend'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('my_role','need_staff','need_owner','available','move_stock','add_items','shop_data','place_order','admin_data','save_product',
        'adjust_stock','set_order_status','record_return','sub_action','save_template','save_ad_spend','delete_ad_spend','save_settings','owner_report') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

grant execute on function shop_data(), place_order(jsonb) to anon, authenticated;
grant execute on function admin_data(), save_product(jsonb), adjust_stock(bigint, int, text, text), set_order_status(bigint, text),
  record_return(bigint, int, boolean, text), sub_action(bigint, text), save_template(text, jsonb), save_ad_spend(jsonb),
  delete_ad_spend(bigint), save_settings(jsonb), owner_report(date, date) to authenticated;
