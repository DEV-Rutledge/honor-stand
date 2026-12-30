/**
 * Schema migrations, applied in order and recorded in schema_migrations.
 * Kept in TypeScript (not .sql files) so they ship inside the server bundle on Vercel.
 * Every table carries stand_id, and every query in src/services is scoped by it.
 */
export const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "001_init",
    sql: `
      create table stands (
        id uuid primary key,
        slug text not null unique,
        name text not null,
        time_zone text not null,
        owner_key_hash text not null,
        next_invoice_no integer not null default 1,
        payments jsonb not null default '{}'::jsonb,
        sign jsonb not null default '{}'::jsonb,
        logo bytea,
        logo_type text,
        created_at timestamptz not null default now()
      );

      create table products (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        name text not null,
        price_cents integer not null check (price_cents >= 0),
        note text not null default '',
        stock integer,
        sold_out boolean not null default false,
        active boolean not null default true,
        sort_order integer not null,
        created_at timestamptz not null default now()
      );
      create index products_stand on products (stand_id, sort_order);

      create table invoices (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        number integer not null,
        token text not null unique,
        status text not null check (status in ('open', 'buyer_paid', 'received', 'not_received', 'cancelled')),
        method text check (method in ('venmo', 'cashapp', 'paypal', 'square', 'cash')),
        total_cents integer not null check (total_cents >= 0),
        created_at timestamptz not null default now(),
        buyer_paid_at timestamptz,
        settled_at timestamptz,
        unique (stand_id, number)
      );
      create index invoices_stand_created on invoices (stand_id, created_at);

      create table invoice_lines (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        invoice_id uuid not null references invoices(id) on delete cascade,
        product_id uuid,
        name text not null,
        unit_cents integer not null check (unit_cents >= 0),
        qty integer not null check (qty between 1 and 50),
        line_no integer not null
      );
      create index invoice_lines_invoice on invoice_lines (invoice_id, line_no);

      create table rate_events (
        bucket text not null,
        at timestamptz not null default now()
      );
      create index rate_events_bucket on rate_events (bucket, at);

      -- Defense in depth: if a hosted data API is ever switched on, anonymous roles see nothing.
      -- The app connects as the table owner, which RLS does not restrict.
      alter table stands enable row level security;
      alter table products enable row level security;
      alter table invoices enable row level security;
      alter table invoice_lines enable row level security;
      alter table rate_events enable row level security;
    `,
  },
  {
    name: "002_pay_at_stand",
    sql: `
      create table stand_stripe (
        stand_id uuid primary key references stands(id) on delete cascade,
        account_id text not null unique,
        charges_enabled boolean not null default false,
        details_submitted boolean not null default false,
        card_offered boolean not null default true,
        disconnected_at timestamptz,
        updated_at timestamptz not null default now()
      );

      create table stripe_checkouts (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        invoice_id uuid not null references invoices(id) on delete cascade,
        account_id text not null,
        session_id text not null unique,
        payment_intent_id text,
        amount_cents integer not null,
        status text not null check (status in ('created','paid','expired','amount_mismatch','paid_after_cancel')),
        created_at timestamptz not null default now(),
        paid_at timestamptz
      );
      create index stripe_checkouts_invoice on stripe_checkouts (invoice_id, created_at);

      create table stripe_events (
        event_id text primary key,
        type text not null,
        received_at timestamptz not null default now()
      );

      create table buyer_customers (
        stand_id uuid not null references stands(id) on delete cascade,
        buyer_key_hash text not null,
        account_id text not null,
        customer_id text not null,
        created_at timestamptz not null default now(),
        primary key (stand_id, buyer_key_hash)
      );

      create table stock_counts (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        product_id uuid not null,
        day date not null,
        counted integer not null,
        expected integer not null,
        created_at timestamptz not null default now()
      );
      create index stock_counts_stand_day on stock_counts (stand_id, day);

      alter table invoices add column confirmed_by text check (confirmed_by in ('stripe','owner'));
      alter table invoices add column paid_cents integer;
      alter table invoices drop constraint if exists invoices_method_check;
      alter table invoices add constraint invoices_method_check
        check (method in ('venmo', 'cashapp', 'paypal', 'square', 'cash', 'card'));

      alter table stand_stripe enable row level security;
      alter table stripe_checkouts enable row level security;
      alter table stripe_events enable row level security;
      alter table buyer_customers enable row level security;
      alter table stock_counts enable row level security;
    `,
  },
  {
    name: "003_stand_branding",
    sql: `
      alter table stands add column branding jsonb not null default '{}'::jsonb;
      alter table stands add column sign_photo bytea;
      alter table stands add column sign_photo_type text;
      alter table stands add column sign_photo_updated_at timestamptz;

      -- Existing signs that already picked non-default colors keep those colors.
      update stands
         set sign = coalesce(sign, '{}'::jsonb) || '{"useOwnColors": true}'::jsonb
       where lower(coalesce(sign->>'bg', '#ffffff')) <> '#ffffff'
          or lower(coalesce(sign->>'fg', '#111111')) <> '#111111';
    `,
  },
  {
    name: "004_ux_pass",
    sql: `
      alter table stands add column is_demo boolean not null default false;
      alter table stands add column setup jsonb not null default '{}'::jsonb;
    `,
  },
  {
    name: "005_demo_stand_branding",
    sql: `
      -- Production already had the sunny-acres demo row from the first seed, which
      -- inserted the stand and then skipped later branding updates. Safe to re-run:
      -- only the demo slug is touched, and is_demo stays true.
      update stands
         set branding = '{"preset":"stand-green","primary":"#2f5d3a","accent":"#b23a2a","surface":"#f6f0e1","saved":true}'::jsonb,
             sign = (
               case jsonb_typeof(sign)
                 when 'string' then coalesce((sign #>> '{}')::jsonb, '{}'::jsonb)
                 when 'object' then sign
                 else '{}'::jsonb
               end
             ) || '{"tagline":"Fresh from our farm"}'::jsonb
       where slug = 'sunny-acres'
         and is_demo = true;
    `,
  },
  {
    name: "006_feedback_mascot",
    sql: `
      create table feedback (
        id uuid primary key,
        stand_id uuid references stands(id) on delete set null,
        stand_name text,
        source text not null default 'owner' check (source in ('owner', 'buyer')),
        kind text not null check (kind in ('idea', 'problem', 'praise')),
        tier_pref text not null default 'unsure' check (tier_pref in ('free', 'pro', 'unsure')),
        message text not null check (char_length(message) between 3 and 2000),
        page_path text check (page_path is null or char_length(page_path) <= 100),
        contact_ok boolean not null default false,
        contact text check (contact is null or char_length(contact) <= 120),
        status text not null default 'new'
          check (status in ('new', 'reviewing', 'planned_free', 'planned_pro', 'declined', 'shipped')),
        admin_note text not null default '' check (char_length(admin_note) <= 2000),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        check (contact_ok or contact is null)
      );
      create index feedback_status_created on feedback (status, created_at desc);
      create index feedback_stand on feedback (stand_id);
      alter table feedback enable row level security;
    `,
  },
  {
    name: "007_live_today",
    sql: `
      alter table stands add column live_version integer not null default 0;
      alter table stands add column live_changed_at timestamptz not null default now();
      alter table stands add column live jsonb not null default '{}'::jsonb;

      create table product_photos (
        product_id uuid primary key references products(id) on delete cascade,
        stand_id uuid not null references stands(id) on delete cascade,
        bytes bytea not null,
        type text not null,
        updated_at timestamptz not null default now()
      );
      create index product_photos_stand on product_photos (stand_id);

      alter table product_photos enable row level security;
    `,
  },
  {
    // 008 is a spare. Main's migrations stay numbered as they landed.
    name: "009_preorders",
    sql: `
      alter table stands add column preorders_enabled boolean not null default false;
      alter table stands add column preorder_cancel_note text not null default '';
      alter table stands add column next_preorder_no integer not null default 1;

      create table preorder_items (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        product_id uuid,
        name text not null,
        note text not null default '',
        category text not null default 'other'
          check (category in ('produce','eggs','baked','meat','poultry','dairy','other')),
        price_type text not null check (price_type in ('fixed','deposit')),
        price_cents integer not null check (price_cents >= 0),
        final_price_cents integer,
        price_per_lb_cents integer,
        qty_offered integer not null check (qty_offered >= 0),
        per_order_limit integer not null default 10,
        cutoff_at timestamptz,
        compliance_ack_at timestamptz,
        compliance_ack_version text,
        open boolean not null default true,
        created_at timestamptz not null default now()
      );
      create index preorder_items_stand on preorder_items (stand_id, created_at);

      create table pickup_windows (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        starts_at timestamptz not null,
        ends_at timestamptz not null,
        place text not null default 'At the stand',
        capacity integer not null check (capacity >= 0),
        cancelled_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index pickup_windows_stand on pickup_windows (stand_id, starts_at);

      create table preorder_item_windows (
        stand_id uuid not null references stands(id) on delete cascade,
        item_id uuid not null references preorder_items(id) on delete cascade,
        window_id uuid not null references pickup_windows(id) on delete cascade,
        primary key (item_id, window_id)
      );

      create table preorder_orders (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        number integer not null,
        token text not null unique,
        pickup_code text not null,
        window_id uuid not null references pickup_windows(id),
        buyer_name text not null,
        buyer_email text,
        buyer_phone text,
        buyer_note text not null default '',
        status text not null check (status in
          ('held','reserved','picked_up','no_show','cancelled','expired','refunded','paid_after_release')),
        due_now_cents integer not null,
        paid_cents integer not null default 0,
        deposit boolean not null default false,
        final_weight_lb numeric(7,1),
        final_price_cents integer,
        balance_cents integer,
        balance_status text not null default 'not_due'
          check (balance_status in ('not_due','due','paid_card','paid_other','waived')),
        source text not null default 'buyer' check (source in ('buyer','farmer')),
        confirmed_by text check (confirmed_by in ('stripe','owner')),
        hold_expires_at timestamptz,
        cancel_requested_at timestamptz,
        cancel_reason text,
        cancel_declined_at timestamptz,
        cancel_decline_note text,
        picked_up_at timestamptz,
        stock_returned boolean not null default false,
        created_at timestamptz not null default now(),
        unique (stand_id, number),
        unique (stand_id, pickup_code)
      );
      create index preorder_orders_stand_created on preorder_orders (stand_id, created_at);
      create index preorder_orders_window on preorder_orders (window_id, status);

      create table preorder_order_lines (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        order_id uuid not null references preorder_orders(id) on delete cascade,
        item_id uuid not null references preorder_items(id),
        name text not null,
        qty integer not null check (qty between 1 and 100),
        unit_cents integer not null
      );
      create index preorder_order_lines_order on preorder_order_lines (order_id);

      create table preorder_checkouts (
        id uuid primary key,
        stand_id uuid not null references stands(id) on delete cascade,
        order_id uuid not null references preorder_orders(id) on delete cascade,
        account_id text not null,
        session_id text not null unique,
        payment_intent_id text,
        payment_kind text not null check (payment_kind in ('full','deposit','balance')),
        amount_cents integer not null,
        status text not null check (status in
          ('created','paid','expired','amount_mismatch','paid_after_release','refunded')),
        refunded_cents integer not null default 0,
        created_at timestamptz not null default now(),
        paid_at timestamptz
      );
      create index preorder_checkouts_order on preorder_checkouts (order_id, created_at);
      create index preorder_checkouts_intent on preorder_checkouts (payment_intent_id);

      alter table preorder_items enable row level security;
      alter table pickup_windows enable row level security;
      alter table preorder_item_windows enable row level security;
      alter table preorder_orders enable row level security;
      alter table preorder_order_lines enable row level security;
      alter table preorder_checkouts enable row level security;
    `,
  },
  {
    name: "010_product_categories",
    sql: `
      alter table products add column if not exists category text;
      alter table products add column if not exists category_label text;
      alter table products drop constraint if exists products_category_check;
      alter table products add constraint products_category_check
        check (
          category is null
          or category in ('meats','dairy','eggs','produce','baked','plants','other','custom')
        );
    `,
  },
  {
    name: "011_demo_stand_cleanup",
    sql: `
      -- Idempotent: drop leftover demo invoices, sales, checkouts and holds.
      -- Only rows whose stand is_demo are touched.
      delete from invoice_lines
       where stand_id in (select id from stands where is_demo = true);
      delete from stripe_checkouts
       where stand_id in (select id from stands where is_demo = true);
      delete from invoices
       where stand_id in (select id from stands where is_demo = true);
      delete from preorder_checkouts
       where stand_id in (select id from stands where is_demo = true);
      delete from preorder_order_lines
       where stand_id in (select id from stands where is_demo = true);
      delete from preorder_orders
       where stand_id in (select id from stands where is_demo = true);
      delete from stock_counts
       where stand_id in (select id from stands where is_demo = true);
      delete from buyer_customers
       where stand_id in (select id from stands where is_demo = true);
    `,
  },
];
