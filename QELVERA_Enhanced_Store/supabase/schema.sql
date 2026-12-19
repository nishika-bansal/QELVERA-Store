-- QÉLVÉRA PostgreSQL schema for Supabase
-- Apply this file in Supabase SQL Editor.
-- The Express API will access these tables with the Supabase service role key.
-- RLS is enabled without public policies so browser clients cannot read/write store data directly.

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  name varchar(80) not null,
  email text not null unique,
  phone text,
  password_hash text not null,
  role text not null default 'customer' check (role in ('customer','admin')),
  addresses jsonb not null default '[]'::jsonb,
  email_verified boolean not null default false,
  reset_token_hash text,
  reset_token_expires timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists users_email_lower_idx on public.users (lower(email));

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  image_url text,
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  banner_url text,
  is_featured boolean not null default false,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name varchar(140) not null,
  slug text not null unique,
  description text not null default '',
  price numeric(12,2) not null check (price >= 0),
  compare_price numeric(12,2) check (compare_price is null or compare_price >= 0),
  category_id uuid not null references public.categories(id) on delete restrict,
  collection_id uuid references public.collections(id) on delete set null,
  images jsonb not null default '[]'::jsonb,
  sizes jsonb not null default '[]'::jsonb,
  colors jsonb not null default '[]'::jsonb,
  stock integer not null default 0 check (stock >= 0),
  tags jsonb not null default '[]'::jsonb,
  is_featured boolean not null default false,
  is_new_arrival boolean not null default false,
  is_best_seller boolean not null default false,
  is_published boolean not null default false,
  is_demo boolean not null default false,
  sold integer not null default 0,
  rating_avg numeric(3,2) not null default 0,
  rating_count integer not null default 0,
  seo jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_category_idx on public.products(category_id);
create index if not exists products_collection_idx on public.products(collection_id);
create index if not exists products_published_created_idx on public.products(is_published, created_at desc);
create index if not exists products_price_idx on public.products(price);
create index if not exists products_search_idx on public.products using gin (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(description,'')));

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  type text not null check (type in ('percent','fixed')),
  value numeric(12,2) not null check (value > 0),
  min_order numeric(12,2) not null default 0,
  expires_at timestamptz,
  usage_limit integer,
  used_count integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  size text,
  color text,
  qty integer not null default 1 check (qty between 1 and 20),
  unique(cart_id, product_id, size, color)
);

create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wishlist_items (
  wishlist_id uuid not null references public.wishlists(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (wishlist_id, product_id)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references public.users(id) on delete restrict,
  shipping_address jsonb not null default '{}'::jsonb,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  coupon_code text,
  shipping numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  payment_provider text not null default 'paytm' check (payment_provider in ('paytm','cod')),
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','failed','refunded')),
  paytm_order_id text,
  paytm_txn_id text,
  status text not null default 'pending_payment' check (status in ('pending_payment','confirmed','processing','shipped','delivered','cancelled')),
  tracking jsonb not null default '{}'::jsonb,
  status_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_created_idx on public.orders(user_id, created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_snapshot jsonb not null default '{}'::jsonb,
  name text not null,
  image text,
  price numeric(12,2) not null,
  qty integer not null check (qty > 0),
  size text,
  color text
);

create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  category text,
  details text not null,
  status text not null default 'new' check (status in ('new','contacted','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  reason text not null check (char_length(reason) <= 1000),
  type text not null default 'return' check (type in ('return','exchange')),
  status text not null default 'requested' check (status in ('requested','approved','rejected','picked_up','refunded','completed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists return_requests_user_idx on public.return_requests(user_id, created_at desc);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title varchar(100) not null default '',
  comment varchar(1500) not null default '',
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_id, user_id, order_id)
);
create index if not exists reviews_product_published_idx on public.reviews(product_id, is_published, created_at desc);

create table if not exists public.brand_settings (
  id uuid primary key default gen_random_uuid(),
  brand_name text not null default 'QÉLVÉRA',
  tagline text not null default 'THE ART OF BEING YOU',
  description text,
  logo_url text,
  monogram_url text,
  favicon_url text,
  colors jsonb not null default '{"primary":"#0B0B0B","ivory":"#FAF7F0","champagne":"#E8DCC4","nude":"#E6CFC0","gold":"#B8975A"}'::jsonb,
  contact jsonb not null default '{}'::jsonb,
  social jsonb not null default '{}'::jsonb,
  analytics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- All data access is intended to go through the authenticated Express API.
alter table public.users enable row level security;
alter table public.categories enable row level security;
alter table public.collections enable row level security;
alter table public.products enable row level security;
alter table public.coupons enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.wishlists enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.enquiries enable row level security;
alter table public.return_requests enable row level security;
alter table public.reviews enable row level security;
alter table public.brand_settings enable row level security;
