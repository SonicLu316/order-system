-- 小森食堂 點餐系統：建表語法
-- 用法：在 Supabase 的 SQL Editor 貼上全部內容，按 Run。所有資料都是虛構的。

-- ── 菜單餐點 ──
create table if not exists public.menu_items (
  id          integer primary key,
  name        text    not null,
  price       integer not null check (price > 0),
  sort_order  integer not null,
  sold_out    boolean not null default false   -- 已售完：店家在資料表畫面打勾
);

-- ── 訂單 ──
create table if not exists public.orders (
  id            bigint generated always as identity (start with 1) primary key,
  table_no      integer not null check (table_no between 1 and 10),
  status        text    not null default 'pending'
                check (status in ('pending', 'preparing', 'completed')),
  total         integer not null check (total >= 0),
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  completed_at  timestamptz
);

create index if not exists orders_status_created_idx on public.orders (status, created_at);

-- ── 訂單品項：名稱與單價在送出時抄一份 ──
create table if not exists public.order_items (
  id            bigint generated always as identity primary key,
  order_id      bigint  not null references public.orders (id) on delete cascade,
  menu_item_id  integer not null references public.menu_items (id),
  name          text    not null,
  price         integer not null check (price > 0),
  qty           integer not null check (qty between 1 and 20)
);

create index if not exists order_items_order_idx on public.order_items (order_id);

-- ── 菜單的五筆示範資料 ──
insert into public.menu_items (id, name, price, sort_order) values
  (1, '牛肉麵', 180, 1),
  (2, '餛飩湯',  90, 2),
  (3, '滷肉飯',  60, 3),
  (4, '燙青菜',  50, 4),
  (5, '紅茶',    30, 5)
on conflict (id) do nothing;

-- ── 開啟 Row Level Security，不建立任何 policy：只有後端用 secret key 能存取 ──
alter table public.menu_items  enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

-- ── 建立訂單：訂單與品項在同一個交易裡寫入，要嘛全部成功，要嘛都不算 ──
create or replace function public.create_order(p_table_no integer, p_items jsonb, p_total integer)
returns bigint
language plpgsql
set search_path = public
as $$
declare
  v_id bigint;
begin
  insert into orders (table_no, total) values (p_table_no, p_total) returning id into v_id;

  insert into order_items (order_id, menu_item_id, name, price, qty)
  select v_id,
         (e ->> 'menu_item_id')::integer,
         e ->> 'name',
         (e ->> 'price')::integer,
         (e ->> 'qty')::integer
  from jsonb_array_elements(p_items) as e;

  return v_id;
end;
$$;

-- 只讓後端（service_role）呼叫這個函數
revoke all on function public.create_order(integer, jsonb, integer) from public, anon, authenticated;
grant execute on function public.create_order(integer, jsonb, integer) to service_role;
