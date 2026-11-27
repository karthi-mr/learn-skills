// Datasets for the SQL & PostgreSQL course. Every lesson block, challenge and module test uses `shop`:
// "ShopFlow", a small fictional online store — customers, a category tree, products, orders and their line items,
// reviews, clickstream events (JSONB), store-credit wallets and the company's employees (an org chart).
// Small enough to check answers by hand, rich enough for joins, NULLs, windows, recursion and JSONB.

export const SHOP_SQL = `
CREATE TABLE customers (
  id           integer PRIMARY KEY,
  name         text NOT NULL,
  email        text NOT NULL UNIQUE,
  city         text,                                   -- NULL = we never asked
  country      text NOT NULL,
  signup_date  date NOT NULL,
  referred_by  integer REFERENCES customers(id)        -- who invited them (self-reference)
);

CREATE TABLE categories (
  id         integer PRIMARY KEY,
  name       text NOT NULL,
  parent_id  integer REFERENCES categories(id)         -- NULL = top-level category
);

CREATE TABLE products (
  id           integer PRIMARY KEY,
  name         text NOT NULL,
  category_id  integer NOT NULL REFERENCES categories(id),
  price        numeric(10,2) NOT NULL CHECK (price >= 0),
  stock        integer NOT NULL DEFAULT 0,
  active       boolean NOT NULL DEFAULT true,
  tags         text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE orders (
  id           integer PRIMARY KEY,
  customer_id  integer NOT NULL REFERENCES customers(id),
  status       text NOT NULL CHECK (status IN ('pending','paid','shipped','delivered','cancelled')),
  ordered_at   timestamptz NOT NULL,
  shipped_at   timestamptz,
  coupon       text
);

CREATE TABLE order_items (
  order_id    integer REFERENCES orders(id),
  product_id  integer REFERENCES products(id),
  quantity    integer NOT NULL CHECK (quantity > 0),
  unit_price  numeric(10,2) NOT NULL,                  -- the price paid, which can differ from today's price
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE reviews (
  id           integer PRIMARY KEY,
  product_id   integer NOT NULL REFERENCES products(id),
  customer_id  integer NOT NULL REFERENCES customers(id),
  rating       integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body         text,
  created_at   date NOT NULL
);

CREATE TABLE events (
  id           integer PRIMARY KEY,
  customer_id  integer REFERENCES customers(id),
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  at           timestamptz NOT NULL
);

CREATE TABLE wallets (
  customer_id  integer PRIMARY KEY REFERENCES customers(id),
  balance      numeric(10,2) NOT NULL CHECK (balance >= 0)   -- store credit can never go negative
);

CREATE TABLE employees (
  id          integer PRIMARY KEY,
  name        text NOT NULL,
  title       text NOT NULL,
  manager_id  integer REFERENCES employees(id),
  department  text NOT NULL,
  salary      integer NOT NULL,
  hired_on    date NOT NULL
);

INSERT INTO customers VALUES
  (1,  'Aisha Khan',    'aisha@example.com',  'Mumbai',    'India',     '2024-01-15', NULL),
  (2,  'Ben Carter',    'ben@example.com',    'London',    'UK',        '2024-02-03', NULL),
  (3,  'Chloé Martin',  'chloe@example.com',  'Paris',     'France',    '2024-02-20', 2),
  (4,  'Diego Alvarez', 'diego@example.com',  'Madrid',    'Spain',     '2024-03-11', NULL),
  (5,  'Emma Schulz',   'emma@example.com',   'Berlin',    'Germany',   '2024-03-28', 3),
  (6,  'Farhan Ali',    'farhan@example.com', 'Bengaluru', 'India',     '2024-04-09', 1),
  (7,  'Grace Lee',     'grace@example.com',  'Toronto',   'Canada',    '2024-05-17', NULL),
  (8,  'Hiro Tanaka',   'hiro@example.com',   'Tokyo',     'Japan',     '2024-06-02', 7),
  (9,  'Isabel Rossi',  'isabel@example.com', 'Milan',     'Italy',     '2024-07-21', NULL),
  (10, 'Jonas Weber',   'jonas@example.com',  'Munich',    'Germany',   '2024-08-30', 5),
  (11, 'Kavya Nair',    'kavya@example.com',  'Chennai',   'India',     '2024-10-05', 6),
  (12, 'Liam O''Brien', 'liam@example.com',   'Dublin',    'Ireland',   '2024-11-12', NULL),
  (13, 'Mei Chen',      'mei@example.com',    'Singapore', 'Singapore', '2025-01-08', 8),
  (14, 'Noah Smith',    'noah@example.com',   NULL,        'USA',       '2025-02-14', NULL);

INSERT INTO categories VALUES
  (1, 'Electronics', NULL), (2, 'Laptops', 1), (3, 'Audio', 1), (4, 'Headphones', 3),
  (5, 'Home', NULL), (6, 'Kitchen', 5), (7, 'Books', NULL), (8, 'Programming', 7);

INSERT INTO products VALUES
  (1,  'ProBook 14',        2, 1199.00, 12, true,  '{laptop,work}'),
  (2,  'AirLite 13',        2,  899.00,  5, true,  '{laptop,travel}'),
  (3,  'StudioPods',        4,  149.00, 40, true,  '{wireless,bluetooth}'),
  (4,  'BassBeat Over-Ear', 4,   89.50,  0, true,  '{wired}'),
  (5,  'SoundBar Mini',     3,  129.00, 18, true,  '{bluetooth}'),
  (6,  'Smart Kettle',      6,   59.99, 25, true,  '{smart,wifi}'),
  (7,  'Chef Knife Pro',    6,   74.00, 30, true,  '{}'),
  (8,  'Espresso One',      6,  249.00,  7, true,  '{coffee}'),
  (9,  'SQL in Practice',   8,   39.00, 100, true, '{book,sql}'),
  (10, 'Postgres Internals', 8,  54.00, 60, true,  '{book,sql,postgres}'),
  (11, 'The Clean Kitchen', 7,   24.50, 45, true,  '{book,cooking}'),
  (12, 'USB-C Hub 7-in-1',  1,   45.00, 80, true,  '{usb-c,work}'),
  (13, 'Desk Lamp Arc',     5,   35.00, 22, true,  '{work}'),
  (14, 'Retro Phone',       1,  199.00,  0, false, '{discontinued}');

INSERT INTO orders VALUES
  (1,  1,  'delivered', '2025-01-05 10:12+00', '2025-01-06 09:00+00', NULL),
  (2,  2,  'delivered', '2025-01-09 14:30+00', '2025-01-10 09:00+00', 'WELCOME10'),
  (3,  3,  'delivered', '2025-01-18 09:05+00', '2025-01-20 09:00+00', NULL),
  (4,  1,  'delivered', '2025-01-27 19:45+00', '2025-01-28 09:00+00', NULL),
  (5,  5,  'delivered', '2025-02-02 11:00+00', '2025-02-04 09:00+00', 'WELCOME10'),
  (6,  4,  'cancelled', '2025-02-07 16:20+00', NULL,                  NULL),
  (7,  6,  'delivered', '2025-02-14 08:55+00', '2025-02-15 09:00+00', 'LOVE14'),
  (8,  2,  'delivered', '2025-02-20 21:10+00', '2025-02-22 09:00+00', NULL),
  (9,  7,  'delivered', '2025-03-01 13:40+00', '2025-03-03 09:00+00', NULL),
  (10, 8,  'delivered', '2025-03-08 07:25+00', '2025-03-10 09:00+00', NULL),
  (11, 1,  'delivered', '2025-03-15 18:00+00', '2025-03-16 09:00+00', 'SPRING5'),
  (12, 9,  'delivered', '2025-03-22 12:35+00', '2025-03-24 09:00+00', NULL),
  (13, 5,  'delivered', '2025-03-29 10:50+00', '2025-03-31 09:00+00', 'SPRING5'),
  (14, 10, 'delivered', '2025-04-04 15:15+00', '2025-04-07 09:00+00', NULL),
  (15, 3,  'delivered', '2025-04-11 17:05+00', '2025-04-12 09:00+00', NULL),
  (16, 11, 'delivered', '2025-04-18 09:30+00', '2025-04-19 09:00+00', 'WELCOME10'),
  (17, 6,  'cancelled', '2025-04-23 20:40+00', NULL,                  NULL),
  (18, 2,  'delivered', '2025-05-02 11:11+00', '2025-05-03 09:00+00', NULL),
  (19, 12, 'delivered', '2025-05-09 14:45+00', '2025-05-12 09:00+00', NULL),
  (20, 7,  'delivered', '2025-05-16 16:30+00', '2025-05-17 09:00+00', 'SPRING5'),
  (21, 13, 'shipped',   '2025-05-24 08:10+00', '2025-05-26 09:00+00', NULL),
  (22, 1,  'shipped',   '2025-05-30 19:20+00', '2025-06-01 09:00+00', NULL),
  (23, 4,  'delivered', '2025-06-03 10:05+00', '2025-06-04 09:00+00', NULL),
  (24, 8,  'shipped',   '2025-06-08 13:55+00', '2025-06-09 09:00+00', NULL),
  (25, 9,  'paid',      '2025-06-12 18:25+00', NULL,                  NULL),
  (26, 5,  'paid',      '2025-06-15 09:40+00', NULL,                  'SUMMER15'),
  (27, 10, 'pending',   '2025-06-18 21:05+00', NULL,                  NULL),
  (28, 3,  'pending',   '2025-06-20 12:00+00', NULL,                  'SUMMER15'),
  (29, 11, 'cancelled', '2025-06-22 15:35+00', NULL,                  NULL),
  (30, 6,  'paid',      '2025-06-25 11:45+00', NULL,                  NULL);

INSERT INTO order_items VALUES
  (1, 1, 1, 1199.00), (1, 3, 1, 149.00),
  (2, 9, 2, 39.00),   (2, 10, 1, 54.00),
  (3, 6, 1, 59.99),   (3, 7, 1, 74.00),
  (4, 12, 2, 45.00),
  (5, 2, 1, 899.00),  (5, 12, 1, 45.00),
  (6, 8, 1, 249.00),
  (7, 3, 2, 149.00),
  (8, 5, 1, 129.00),  (8, 13, 1, 35.00),
  (9, 1, 1, 1149.00),
  (10, 9, 1, 39.00),  (10, 11, 1, 24.50),
  (11, 4, 1, 89.50),  (11, 6, 1, 59.99),
  (12, 8, 1, 249.00), (12, 7, 1, 74.00),
  (13, 10, 2, 54.00),
  (14, 2, 1, 899.00),
  (15, 13, 2, 35.00), (15, 11, 1, 24.50),
  (16, 3, 1, 149.00), (16, 12, 1, 45.00),
  (17, 1, 1, 1199.00),
  (18, 9, 1, 39.00),
  (19, 6, 2, 59.99),
  (20, 5, 1, 129.00), (20, 4, 1, 89.50),
  (21, 1, 1, 1199.00), (21, 12, 1, 45.00),
  (22, 8, 1, 249.00),
  (23, 7, 2, 74.00),  (23, 13, 1, 35.00),
  (24, 10, 1, 54.00), (24, 9, 1, 39.00),
  (25, 3, 1, 149.00),
  (26, 2, 1, 899.00),
  (27, 11, 3, 24.50),
  (28, 5, 1, 129.00),
  (29, 6, 1, 59.99),
  (30, 12, 1, 45.00), (30, 13, 1, 35.00);

INSERT INTO reviews VALUES
  (1,  1,  1,  5, 'Fast and light, perfect for travel',          '2025-01-20'),
  (2,  3,  6,  4, 'Great sound, the case feels cheap',          '2025-02-25'),
  (3,  3,  11, 5, 'Best earbuds at this price',                  '2025-04-28'),
  (4,  9,  2,  5, 'Finally understood window functions',         '2025-01-22'),
  (5,  10, 5,  4, 'Deep but readable',                           '2025-04-10'),
  (6,  6,  3,  3, 'Boils fast, the lid is stiff',               '2025-02-01'),
  (7,  6,  12, 2, 'Stopped working after a month',               '2025-06-15'),
  (8,  2,  5,  5, 'Battery lasts all day',                       '2025-02-20'),
  (9,  2,  10, 4, 'Great screen, few ports',                     '2025-04-20'),
  (10, 8,  9,  5, 'Café-quality espresso at home',               '2025-04-02'),
  (11, 7,  4,  4, 'Very sharp — keep it out of the dishwasher',  '2025-06-10'),
  (12, 12, 11, 3, 'Gets warm with two monitors',                 '2025-05-01'),
  (13, 5,  2,  4, 'Big sound for its size',                      '2025-03-05'),
  (14, 11, 8,  5, 'Recipes that actually work',                  '2025-03-20'),
  (15, 1,  13, 4, 'Great laptop, the fans get loud',             '2025-06-02'),
  (16, 13, 3,  5, NULL,                                          '2025-04-20');

INSERT INTO events VALUES
  (1,  1,  'page_view',   '{"path": "/products/1", "device": "mobile", "utm": {"source": "newsletter"}}', '2025-05-29 18:50+00'),
  (2,  1,  'add_to_cart', '{"product_id": 1, "qty": 1, "device": "mobile"}',                              '2025-05-30 19:05+00'),
  (3,  2,  'search',      '{"query": "sql book", "device": "desktop", "results": 2}',                     '2025-05-01 10:40+00'),
  (4,  2,  'page_view',   '{"path": "/products/9", "device": "desktop"}',                                 '2025-05-01 10:42+00'),
  (5,  6,  'search',      '{"query": "earbuds", "device": "mobile", "results": 1}',                        '2025-06-24 21:00+00'),
  (6,  6,  'add_to_cart', '{"product_id": 3, "qty": 2, "device": "mobile"}',                              '2025-06-24 21:04+00'),
  (7,  7,  'page_view',   '{"path": "/products/5", "device": "tablet", "utm": {"source": "instagram", "campaign": "spring"}}', '2025-05-15 08:00+00'),
  (8,  9,  'search',      '{"query": "espresso", "device": "desktop", "results": 1}',                      '2025-06-12 18:00+00'),
  (9,  11, 'page_view',   '{"path": "/products/3", "device": "mobile", "utm": {"source": "instagram", "campaign": "spring"}}', '2025-04-17 22:10+00'),
  (10, 13, 'search',      '{"query": "laptop", "device": "mobile", "results": 2}',                         '2025-05-23 07:30+00'),
  (11, 14, 'page_view',   '{"path": "/", "device": "desktop", "utm": {"source": "google"}}',              '2025-06-28 12:00+00'),
  (12, 14, 'search',      '{"query": "retro phone", "device": "desktop", "results": 0}',                   '2025-06-28 12:02+00'),
  (13, 5,  'add_to_cart', '{"product_id": 2, "qty": 1, "device": "desktop", "tags": ["gift", "express"]}', '2025-06-15 09:30+00'),
  (14, 10, 'page_view',   '{"path": "/products/2", "device": "mobile"}',                                  '2025-06-18 20:55+00');

INSERT INTO wallets VALUES (1, 50.00), (2, 20.00), (3, 0.00), (5, 75.00), (6, 10.00);

INSERT INTO employees VALUES
  (1,  'Sara Ito',      'CEO',                 NULL, 'Executive',   250000, '2019-03-01'),
  (2,  'Tom Hughes',    'CTO',                 1,    'Engineering', 210000, '2019-06-15'),
  (3,  'Priya Shah',    'Head of Sales',       1,    'Sales',       160000, '2020-01-10'),
  (4,  'Omar Haddad',   'Engineering Manager', 2,    'Engineering', 150000, '2020-09-01'),
  (5,  'Lena Fischer',  'Senior Engineer',     4,    'Engineering', 135000, '2021-02-14'),
  (6,  'Raj Patel',     'Engineer',            4,    'Engineering', 110000, '2022-07-01'),
  (7,  'Zoe Kim',       'Engineer',            4,    'Engineering', 110000, '2023-03-20'),
  (8,  'Marco Bianchi', 'Data Engineer',       2,    'Engineering', 125000, '2022-11-05'),
  (9,  'Ana Souza',     'Account Executive',   3,    'Sales',        90000, '2021-05-03'),
  (10, 'Kenji Mori',    'Account Executive',   3,    'Sales',        85000, '2023-08-14'),
  (11, 'Fatima Noor',   'Support Lead',        1,    'Support',      80000, '2020-04-22'),
  (12, 'Leo Martins',   'Support Agent',       11,   'Support',      52000, '2024-01-08');

ANALYZE;
`

// Table → columns, for SQL autocomplete in lessons and challenges.
export const SHOP_SCHEMA = {
  customers: ['id', 'name', 'email', 'city', 'country', 'signup_date', 'referred_by'],
  categories: ['id', 'name', 'parent_id'],
  products: ['id', 'name', 'category_id', 'price', 'stock', 'active', 'tags'],
  orders: ['id', 'customer_id', 'status', 'ordered_at', 'shipped_at', 'coupon'],
  order_items: ['order_id', 'product_id', 'quantity', 'unit_price'],
  reviews: ['id', 'product_id', 'customer_id', 'rating', 'body', 'created_at'],
  events: ['id', 'customer_id', 'type', 'payload', 'at'],
  wallets: ['customer_id', 'balance'],
  employees: ['id', 'name', 'title', 'manager_id', 'department', 'salary', 'hired_on'],
}

export const DATASETS = {
  shop: { label: 'ShopFlow store', sql: SHOP_SQL },
  none: { label: 'Empty database', sql: '' },
}

// Runs before every fresh start: same clock and settings for everyone, so results never depend on the viewer.
export const SESSION_SQL = "SET TIME ZONE 'UTC'; SET datestyle = 'ISO, YMD'; SET intervalstyle = 'postgres';"
