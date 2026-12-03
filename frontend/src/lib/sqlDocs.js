// PostgreSQL docs for the editor: hover cards, parameter hints and suggestion details for built-in functions,
// keywords and types — plus your own tables and columns (from the schema). Each function: [signature, what it does,
// example]. Signatures use the editor's format: name(param: type = default, ...) -> result.

const F = {
  // aggregates
  count: ['count(expression: any) -> bigint', 'Counts the rows where `expression` is not NULL. `count(*)` counts every row; `count(DISTINCT x)` counts the different values.', 'SELECT count(*) FROM orders;\nSELECT count(DISTINCT customer_id) FROM orders;'],
  sum: ['sum(expression: numeric) -> numeric', 'Adds up the non-NULL values. NULL when there are no rows.', 'SELECT sum(total) FROM orders;'],
  avg: ['avg(expression: numeric) -> numeric', 'The average (arithmetic mean) of the non-NULL values.', 'SELECT round(avg(price), 2) FROM products;'],
  min: ['min(expression: any) -> same type', 'The smallest non-NULL value (numbers, text, dates…).', 'SELECT min(created_at) FROM orders;'],
  max: ['max(expression: any) -> same type', 'The largest non-NULL value (numbers, text, dates…).', 'SELECT max(price) FROM products;'],
  string_agg: ['string_agg(value: text, delimiter: text) -> text', 'Joins the values of a group into one string, with `delimiter` between them. Add `ORDER BY` inside to choose the order.', "SELECT string_agg(name, ', ' ORDER BY name) FROM customers;"],
  array_agg: ['array_agg(value: any) -> array', 'Collects the values of a group into an array.', 'SELECT customer_id, array_agg(id) FROM orders GROUP BY customer_id;'],
  json_agg: ['json_agg(value: any) -> json', 'Collects the values (or whole rows) of a group into a JSON array.', 'SELECT json_agg(c) FROM customers c;'],
  jsonb_agg: ['jsonb_agg(value: any) -> jsonb', 'Collects the values (or whole rows) of a group into a JSONB array.', 'SELECT jsonb_agg(name) FROM customers;'],
  bool_and: ['bool_and(value: boolean) -> boolean', 'True when every non-NULL value is true.', 'SELECT bool_and(paid) FROM orders;'],
  bool_or: ['bool_or(value: boolean) -> boolean', 'True when at least one non-NULL value is true.', 'SELECT bool_or(paid) FROM orders;'],
  percentile_cont: ['percentile_cont(fraction: double precision) -> double precision', 'The value at `fraction` (0–1) of the sorted group, interpolated. Used with `WITHIN GROUP (ORDER BY …)`; 0.5 is the median.', 'SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price) FROM products;'],
  mode: ['mode() -> same type', 'The most frequent value of the group. Used with `WITHIN GROUP (ORDER BY …)`.', 'SELECT mode() WITHIN GROUP (ORDER BY city) FROM customers;'],
  // conditional
  coalesce: ['coalesce(*values: any) -> same type', 'The first argument that is not NULL — a default for missing values.', "SELECT coalesce(phone, 'no phone') FROM customers;"],
  nullif: ['nullif(value1: any, value2: any) -> same type', 'NULL when the two values are equal, otherwise `value1`. Handy to avoid division by zero.', 'SELECT total / nullif(items, 0) FROM orders;'],
  greatest: ['greatest(*values: any) -> same type', 'The largest of the arguments (NULLs ignored).', 'SELECT greatest(price, 10) FROM products;'],
  least: ['least(*values: any) -> same type', 'The smallest of the arguments (NULLs ignored).', 'SELECT least(stock, 100) FROM products;'],
  // text
  upper: ['upper(string: text) -> text', 'Converts the string to upper case.', "SELECT upper('tom');  -- TOM"],
  lower: ['lower(string: text) -> text', 'Converts the string to lower case.', "SELECT lower('TOM');  -- tom"],
  initcap: ['initcap(string: text) -> text', 'Capitalises the first letter of each word, the rest lower case.', "SELECT initcap('hi THOMAS');  -- Hi Thomas"],
  length: ['length(string: text) -> integer', 'The number of characters in the string.', "SELECT length('jose');  -- 4"],
  char_length: ['char_length(string: text) -> integer', 'The number of characters in the string (same as `length`).', "SELECT char_length('jose');  -- 4"],
  substring: ['substring(string: text, start: integer, count: integer = rest) -> text', 'Part of the string: `count` characters from position `start` (1 is the first). Also written `substring(s FROM start FOR count)`.', "SELECT substring('Thomas', 2, 3);  -- hom"],
  substr: ['substr(string: text, start: integer, count: integer = rest) -> text', 'Part of the string: `count` characters from position `start` (1 is the first).', "SELECT substr('alphabet', 3, 2);  -- ph"],
  trim: ['trim(string: text) -> text', 'Removes spaces from both ends. `trim(BOTH \'x\' FROM s)`, `LEADING` and `TRAILING` remove other characters.', "SELECT trim('  hi  ');  -- 'hi'"],
  ltrim: ['ltrim(string: text, characters: text = \' \') -> text', 'Removes the characters (spaces by default) from the start.', "SELECT ltrim('zzzytest', 'xyz');  -- test"],
  rtrim: ['rtrim(string: text, characters: text = \' \') -> text', 'Removes the characters (spaces by default) from the end.', "SELECT rtrim('testxxzx', 'xyz');  -- test"],
  btrim: ['btrim(string: text, characters: text = \' \') -> text', 'Removes the characters (spaces by default) from both ends.', "SELECT btrim('xyxtrimyyx', 'xyz');  -- trim"],
  replace: ['replace(string: text, from: text, to: text) -> text', 'Replaces every occurrence of `from` with `to`.', "SELECT replace('abcdefabcdef', 'cd', 'XX');  -- abXXefabXXef"],
  concat: ['concat(*values: any) -> text', 'Joins the values into one string. NULLs are skipped (unlike `||`, which gives NULL).', "SELECT concat(first_name, ' ', last_name) FROM customers;"],
  concat_ws: ['concat_ws(separator: text, *values: any) -> text', 'Joins the values with `separator` between them; NULLs are skipped.', "SELECT concat_ws(', ', city, country) FROM customers;"],
  position: ['position(substring: text IN string: text) -> integer', 'Where `substring` first starts in `string` (1-based), 0 when it isn\'t there.', "SELECT position('om' IN 'Thomas');  -- 3"],
  strpos: ['strpos(string: text, substring: text) -> integer', 'Where `substring` first starts in `string` (1-based), 0 when it isn\'t there.', "SELECT strpos('high', 'ig');  -- 2"],
  left: ['left(string: text, n: integer) -> text', 'The first `n` characters (all but the last |n| when `n` is negative).', "SELECT left('abcde', 2);  -- ab"],
  right: ['right(string: text, n: integer) -> text', 'The last `n` characters (all but the first |n| when `n` is negative).', "SELECT right('abcde', 2);  -- de"],
  lpad: ['lpad(string: text, length: integer, fill: text = \' \') -> text', 'Pads the start with `fill` up to `length` characters (cuts it when longer).', "SELECT lpad('42', 5, '0');  -- 00042"],
  rpad: ['rpad(string: text, length: integer, fill: text = \' \') -> text', 'Pads the end with `fill` up to `length` characters (cuts it when longer).', "SELECT rpad('hi', 5, '.');  -- hi..."],
  split_part: ['split_part(string: text, delimiter: text, n: integer) -> text', 'Splits the string at `delimiter` and returns the `n`th piece (1-based; negative counts from the end).', "SELECT split_part('a@b.com', '@', 2);  -- b.com"],
  reverse: ['reverse(string: text) -> text', 'The string backwards.', "SELECT reverse('abc');  -- cba"],
  repeat: ['repeat(string: text, n: integer) -> text', 'The string repeated `n` times.', "SELECT repeat('Pg', 3);  -- PgPgPg"],
  starts_with: ['starts_with(string: text, prefix: text) -> boolean', 'True when the string starts with `prefix`.', "SELECT starts_with('alphabet', 'alph');  -- true"],
  translate: ['translate(string: text, from: text, to: text) -> text', 'Replaces each character in `from` with the character at the same place in `to` (removed when `to` is shorter).', "SELECT translate('12345', '143', 'ax');  -- a2x5"],
  regexp_replace: ['regexp_replace(string: text, pattern: text, replacement: text, flags: text = \'\') -> text', 'Replaces what the regular expression matches. Flag `g` replaces every match, `i` ignores case.', "SELECT regexp_replace('a1b22', '[0-9]+', '#', 'g');  -- a#b#"],
  regexp_match: ['regexp_match(string: text, pattern: text, flags: text = \'\') -> text[]', 'The first match of the regular expression (its groups, as an array), or NULL.', "SELECT regexp_match('foobarbequebaz', '(bar)(beque)');  -- {bar,beque}"],
  string_to_array: ['string_to_array(string: text, delimiter: text) -> text[]', 'Splits the string into an array at `delimiter`.', "SELECT string_to_array('a,b,c', ',');  -- {a,b,c}"],
  array_to_string: ['array_to_string(array: anyarray, delimiter: text, null_text: text = skipped) -> text', 'Joins the array\'s elements into a string with `delimiter` between them.', "SELECT array_to_string(ARRAY[1, 2, 3], '-');  -- 1-2-3"],
  format: ['format(template: text, *values: any) -> text', 'Fills `%s` (text), `%I` (identifier) and `%L` (literal) placeholders in the template, like printf.', "SELECT format('Hello %s, you have %s orders', name, 3) FROM customers;"],
  md5: ['md5(string: text) -> text', 'The MD5 hash of the string, in hex.', "SELECT md5('abc');"],
  to_char: ['to_char(value: timestamp | numeric, format: text) -> text', 'Formats a date/time or number as text. Date patterns: `YYYY`, `MM`, `DD`, `Mon`, `Day`, `HH24`, `MI`; numbers: `9`, `0`, `.`, `,`, `FM`.', "SELECT to_char(now(), 'YYYY-MM-DD');\nSELECT to_char(1234.5, 'FM9,999.00');  -- 1,234.50"],
  // numbers
  round: ['round(value: numeric, digits: integer = 0) -> numeric', 'Rounds to `digits` decimal places (half away from zero).', 'SELECT round(42.4382, 2);  -- 42.44'],
  trunc: ['trunc(value: numeric, digits: integer = 0) -> numeric', 'Cuts off the decimals after `digits` places (towards zero), without rounding.', 'SELECT trunc(42.4382, 2);  -- 42.43'],
  ceil: ['ceil(value: numeric) -> numeric', 'The nearest whole number greater than or equal to the value.', 'SELECT ceil(-42.8);  -- -42'],
  ceiling: ['ceiling(value: numeric) -> numeric', 'The nearest whole number greater than or equal to the value (same as `ceil`).', 'SELECT ceiling(95.3);  -- 96'],
  floor: ['floor(value: numeric) -> numeric', 'The nearest whole number less than or equal to the value.', 'SELECT floor(-42.8);  -- -43'],
  abs: ['abs(value: numeric) -> numeric', 'The absolute value.', 'SELECT abs(-17.4);  -- 17.4'],
  sign: ['sign(value: numeric) -> numeric', '-1, 0 or 1: the sign of the value.', 'SELECT sign(-8.4);  -- -1'],
  power: ['power(base: numeric, exponent: numeric) -> numeric', '`base` raised to the power `exponent`.', 'SELECT power(9, 3);  -- 729'],
  sqrt: ['sqrt(value: numeric) -> numeric', 'The square root.', 'SELECT sqrt(2);  -- 1.414…'],
  exp: ['exp(value: numeric) -> numeric', 'e raised to the power of the value.', 'SELECT exp(1.0);  -- 2.718…'],
  ln: ['ln(value: numeric) -> numeric', 'The natural logarithm.', 'SELECT ln(2.0);'],
  log: ['log(base: numeric = 10, value: numeric) -> numeric', 'The logarithm: base 10 with one argument, or in `base`.', 'SELECT log(100);  -- 2\nSELECT log(2, 64);  -- 6'],
  mod: ['mod(y: numeric, x: numeric) -> numeric', 'The remainder of y / x (also written `y % x`).', 'SELECT mod(9, 4);  -- 1'],
  div: ['div(y: numeric, x: numeric) -> numeric', 'Whole-number division: y / x truncated towards zero.', 'SELECT div(9, 4);  -- 2'],
  pi: ['pi() -> double precision', 'π, approximately 3.14159.', 'SELECT pi();'],
  random: ['random() -> double precision', 'A random number from 0 (inclusive) to 1 (exclusive). `ORDER BY random()` shuffles rows.', 'SELECT * FROM products ORDER BY random() LIMIT 3;'],
  width_bucket: ['width_bucket(value: numeric, low: numeric, high: numeric, count: integer) -> integer', 'Which of `count` equal-width buckets between `low` and `high` the value falls into — for histograms.', 'SELECT width_bucket(price, 0, 100, 4) FROM products;'],
  // date and time
  now: ['now() -> timestamp with time zone', 'The current date and time (the start of the transaction).', 'SELECT now();'],
  clock_timestamp: ['clock_timestamp() -> timestamp with time zone', 'The current date and time — changes even within one statement.', 'SELECT clock_timestamp();'],
  date_trunc: ['date_trunc(field: text, source: timestamp) -> timestamp', 'Cuts a timestamp down to the start of the `field`: \'year\', \'month\', \'week\', \'day\', \'hour\'… Great for grouping by month.', "SELECT date_trunc('month', created_at) AS month, count(*) FROM orders GROUP BY 1;"],
  date_part: ['date_part(field: text, source: timestamp) -> double precision', 'One part of a date/time: \'year\', \'month\', \'day\', \'dow\' (0 = Sunday), \'hour\', \'epoch\'…', "SELECT date_part('year', created_at) FROM orders;"],
  extract: ['extract(field FROM source: timestamp) -> numeric', 'One part of a date/time: YEAR, MONTH, DAY, DOW (0 = Sunday), HOUR, EPOCH…', 'SELECT extract(YEAR FROM created_at) FROM orders;'],
  age: ['age(end: timestamp, start: timestamp = current_date) -> interval', 'The time between two dates as years, months and days (from today with one argument).', "SELECT age(timestamp '2001-04-10', timestamp '1957-06-13');  -- 43 years 9 mons 27 days"],
  to_date: ['to_date(text: text, format: text) -> date', 'Reads a date from text in the given format.', "SELECT to_date('05 Dec 2000', 'DD Mon YYYY');"],
  to_timestamp: ['to_timestamp(text: text, format: text) -> timestamp with time zone', 'Reads a timestamp from text in the given format (or from Unix epoch seconds with one number).', "SELECT to_timestamp('2024-01-31 14:30', 'YYYY-MM-DD HH24:MI');"],
  make_date: ['make_date(year: integer, month: integer, day: integer) -> date', 'A date from its parts.', 'SELECT make_date(2024, 7, 15);'],
  // window functions
  row_number: ['row_number() -> bigint', 'The row\'s number within its window partition, from 1. Needs `OVER (…)`.', 'SELECT name, row_number() OVER (ORDER BY created_at) FROM customers;'],
  rank: ['rank() -> bigint', 'The rank with gaps: ties share a rank and the next rank is skipped (1, 1, 3). Needs `OVER (ORDER BY …)`.', 'SELECT name, price, rank() OVER (ORDER BY price DESC) FROM products;'],
  dense_rank: ['dense_rank() -> bigint', 'The rank without gaps: ties share a rank (1, 1, 2). Needs `OVER (ORDER BY …)`.', 'SELECT name, dense_rank() OVER (ORDER BY price DESC) FROM products;'],
  percent_rank: ['percent_rank() -> double precision', 'The relative rank, from 0 to 1. Needs `OVER (ORDER BY …)`.', 'SELECT name, percent_rank() OVER (ORDER BY price) FROM products;'],
  cume_dist: ['cume_dist() -> double precision', 'The fraction of rows up to and including this one. Needs `OVER (ORDER BY …)`.', 'SELECT name, cume_dist() OVER (ORDER BY price) FROM products;'],
  ntile: ['ntile(buckets: integer) -> integer', 'Splits the partition into `buckets` groups as equal as possible and numbers them from 1.', 'SELECT name, ntile(4) OVER (ORDER BY price) AS quartile FROM products;'],
  lag: ['lag(value: any, offset: integer = 1, default: any = NULL) -> same type', 'The value from `offset` rows before this one in the window (the previous row by default).', 'SELECT created_at, total - lag(total) OVER (ORDER BY created_at) FROM orders;'],
  lead: ['lead(value: any, offset: integer = 1, default: any = NULL) -> same type', 'The value from `offset` rows after this one in the window (the next row by default).', 'SELECT created_at, lead(created_at) OVER (ORDER BY created_at) FROM orders;'],
  first_value: ['first_value(value: any) -> same type', 'The value from the first row of the window frame.', 'SELECT name, first_value(name) OVER (ORDER BY price) FROM products;'],
  last_value: ['last_value(value: any) -> same type', 'The value from the last row of the window frame (add `ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING` for the whole partition).', 'SELECT last_value(name) OVER (ORDER BY price ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) FROM products;'],
  nth_value: ['nth_value(value: any, n: integer) -> same type', 'The value from the `n`th row of the window frame (1-based).', 'SELECT nth_value(name, 2) OVER (ORDER BY price DESC) FROM products;'],
  // JSON
  json_build_object: ['json_build_object(*keys_and_values: any) -> json', 'Builds a JSON object from alternating keys and values.', "SELECT json_build_object('id', id, 'name', name) FROM customers;"],
  jsonb_build_object: ['jsonb_build_object(*keys_and_values: any) -> jsonb', 'Builds a JSONB object from alternating keys and values.', "SELECT jsonb_build_object('id', id, 'name', name) FROM customers;"],
  to_json: ['to_json(value: any) -> json', 'Converts any value (a row too) to JSON.', 'SELECT to_json(c) FROM customers c LIMIT 1;'],
  to_jsonb: ['to_jsonb(value: any) -> jsonb', 'Converts any value (a row too) to JSONB.', 'SELECT to_jsonb(c) FROM customers c LIMIT 1;'],
  jsonb_array_elements: ['jsonb_array_elements(array: jsonb) -> setof jsonb', 'One row per element of a JSONB array.', "SELECT * FROM jsonb_array_elements('[1, 2, 3]');"],
  jsonb_each: ['jsonb_each(object: jsonb) -> setof (key text, value jsonb)', 'One row per key/value pair of a JSONB object.', "SELECT * FROM jsonb_each('{\"a\": 1, \"b\": 2}');"],
  jsonb_set: ['jsonb_set(target: jsonb, path: text[], value: jsonb, create_missing: boolean = true) -> jsonb', 'A copy of `target` with the item at `path` replaced by `value`.', "SELECT jsonb_set('{\"a\": 1}', '{a}', '2');"],
  jsonb_array_length: ['jsonb_array_length(array: jsonb) -> integer', 'The number of elements in a JSONB array.', "SELECT jsonb_array_length('[1, 2, 3]');  -- 3"],
  jsonb_typeof: ['jsonb_typeof(value: jsonb) -> text', 'The JSON type: object, array, string, number, boolean or null.', "SELECT jsonb_typeof('[1]');  -- array"],
  // arrays and sets
  array_length: ['array_length(array: anyarray, dimension: integer) -> integer', 'The length of the array in `dimension` (1 for a plain array).', 'SELECT array_length(ARRAY[1, 2, 3], 1);  -- 3'],
  cardinality: ['cardinality(array: anyarray) -> integer', 'The total number of elements in the array.', 'SELECT cardinality(ARRAY[1, 2, 3]);  -- 3'],
  array_append: ['array_append(array: anyarray, element: any) -> anyarray', 'The array with `element` added at the end.', 'SELECT array_append(ARRAY[1, 2], 3);  -- {1,2,3}'],
  array_remove: ['array_remove(array: anyarray, element: any) -> anyarray', 'The array without any elements equal to `element`.', 'SELECT array_remove(ARRAY[1, 2, 3, 2], 2);  -- {1,3}'],
  array_position: ['array_position(array: anyarray, element: any) -> integer', 'Where `element` first appears in the array (1-based), or NULL.', "SELECT array_position(ARRAY['a', 'b'], 'b');  -- 2"],
  unnest: ['unnest(array: anyarray) -> setof any', 'One row per element of the array.', "SELECT unnest(ARRAY['a', 'b', 'c']);"],
  generate_series: ['generate_series(start: integer, stop: integer, step: integer = 1) -> setof integer', 'A row for every value from `start` to `stop`. Works with timestamps and an interval step too.', "SELECT generate_series(1, 5);\nSELECT generate_series('2024-01-01'::date, '2024-01-07', '1 day');"],
  // other
  gen_random_uuid: ['gen_random_uuid() -> uuid', 'A random (version 4) UUID — a common default for id columns.', 'CREATE TABLE t (id uuid PRIMARY KEY DEFAULT gen_random_uuid());'],
  pg_typeof: ['pg_typeof(value: any) -> regtype', 'The data type of the value — handy when a cast doesn\'t do what you expect.', "SELECT pg_typeof(1.5);  -- numeric"],
  cast: ['cast(value AS type) -> type', 'Converts a value to another type. `value::type` is the PostgreSQL shorthand.', "SELECT cast('42' AS integer);\nSELECT '2024-01-31'::date;"],
}

/** A function's docs: { code, doc } — or null. */
export function sqlFunctionDoc(name) {
  const f = F[String(name || '').toLowerCase()]
  return f ? { code: f[0], doc: `${f[1]}\n\n\`\`\`sql\n${f[2]}\n\`\`\`` } : null
}
export const sqlFunctionNames = () => Object.keys(F)

// keywords and types: [what it is, what it does, example]
const K = {
  SELECT: ['SELECT expressions FROM table', 'Reads rows: the columns or expressions to return.', 'SELECT name, price * 2 AS double_price FROM products;'],
  FROM: ['FROM table [AS alias]', 'The table (or join, or subquery) the rows come from.', 'SELECT * FROM customers AS c;'],
  WHERE: ['WHERE condition', 'Keeps only the rows where the condition is true (filters before grouping).', "SELECT * FROM orders WHERE total > 100 AND status = 'paid';"],
  JOIN: ['JOIN table ON condition', 'Combines rows of two tables where the condition matches (same as INNER JOIN).', 'SELECT o.id, c.name FROM orders o JOIN customers c ON c.id = o.customer_id;'],
  INNER: ['INNER JOIN table ON condition', 'Only the pairs of rows that match in both tables.', 'SELECT * FROM orders o INNER JOIN customers c ON c.id = o.customer_id;'],
  LEFT: ['LEFT JOIN table ON condition', 'Every row of the left table, with the matching right rows — NULLs where nothing matches.', 'SELECT c.name, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id;'],
  RIGHT: ['RIGHT JOIN table ON condition', 'Every row of the right table, with the matching left rows — NULLs where nothing matches.', 'SELECT * FROM orders o RIGHT JOIN customers c ON c.id = o.customer_id;'],
  FULL: ['FULL JOIN table ON condition', 'Every row of both tables, matched where possible, NULLs elsewhere.', 'SELECT * FROM a FULL JOIN b ON a.id = b.id;'],
  CROSS: ['CROSS JOIN table', 'Every row of one table paired with every row of the other.', 'SELECT * FROM sizes CROSS JOIN colors;'],
  ON: ['ON condition', 'The condition that pairs rows in a JOIN.', 'JOIN customers c ON c.id = o.customer_id'],
  USING: ['USING (column, ...)', 'Joins on columns with the same name in both tables.', 'SELECT * FROM orders JOIN order_items USING (order_id);'],
  GROUP: ['GROUP BY expressions', 'One row per group of equal values; aggregates (count, sum…) work per group.', 'SELECT customer_id, count(*) FROM orders GROUP BY customer_id;'],
  HAVING: ['HAVING condition', 'Filters groups after GROUP BY (WHERE filters rows before).', 'SELECT customer_id FROM orders GROUP BY customer_id HAVING count(*) > 2;'],
  ORDER: ['ORDER BY expression [ASC | DESC] [NULLS FIRST | LAST]', 'Sorts the result. Without it, the row order is not guaranteed.', 'SELECT * FROM products ORDER BY price DESC, name;'],
  BY: ['GROUP BY / ORDER BY / PARTITION BY', 'Part of GROUP BY, ORDER BY and PARTITION BY.', 'SELECT * FROM products ORDER BY price;'],
  LIMIT: ['LIMIT count', 'Returns at most `count` rows.', 'SELECT * FROM products ORDER BY price DESC LIMIT 5;'],
  OFFSET: ['OFFSET count', 'Skips the first `count` rows (paging, with LIMIT).', 'SELECT * FROM products ORDER BY id LIMIT 10 OFFSET 20;'],
  DISTINCT: ['SELECT DISTINCT expressions', 'Removes duplicate rows. `DISTINCT ON (x)` keeps the first row for each x.', 'SELECT DISTINCT city FROM customers;'],
  UNION: ['query UNION [ALL] query', 'The rows of both queries; UNION removes duplicates, UNION ALL keeps them.', 'SELECT city FROM customers UNION SELECT city FROM suppliers;'],
  INTERSECT: ['query INTERSECT query', 'Only the rows that both queries return.', 'SELECT id FROM a INTERSECT SELECT id FROM b;'],
  EXCEPT: ['query EXCEPT query', 'The rows of the first query that the second doesn\'t return.', 'SELECT id FROM a EXCEPT SELECT id FROM b;'],
  INSERT: ['INSERT INTO table (columns) VALUES (values)', 'Adds rows to a table.', "INSERT INTO customers (name, city) VALUES ('Ann', 'Oslo');"],
  INTO: ['INSERT INTO table', 'The table that INSERT adds rows to.', "INSERT INTO customers (name) VALUES ('Ann');"],
  VALUES: ['VALUES (value, ...), ...', 'A list of rows written out — for INSERT, or as a small table.', "INSERT INTO t (a, b) VALUES (1, 'x'), (2, 'y');"],
  UPDATE: ['UPDATE table SET column = value WHERE condition', 'Changes values in existing rows. Without WHERE it changes every row!', 'UPDATE products SET price = price * 1.1 WHERE category = \'books\';'],
  SET: ['SET column = value, ...', 'The new values in an UPDATE.', "UPDATE customers SET city = 'Oslo' WHERE id = 1;"],
  DELETE: ['DELETE FROM table WHERE condition', 'Removes rows. Without WHERE it removes every row!', 'DELETE FROM orders WHERE status = \'cancelled\';'],
  RETURNING: ['RETURNING expressions', 'After INSERT, UPDATE or DELETE: return the rows that changed.', "INSERT INTO customers (name) VALUES ('Ann') RETURNING id;"],
  CREATE: ['CREATE TABLE | VIEW | INDEX …', 'Makes a new table, view, index, function…', 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL);'],
  TABLE: ['CREATE TABLE name (column type constraints, ...)', 'A table: named columns with a type each.', 'CREATE TABLE notes (id serial PRIMARY KEY, body text);'],
  VIEW: ['CREATE VIEW name AS query', 'A saved query you can select from like a table.', 'CREATE VIEW big_orders AS SELECT * FROM orders WHERE total > 100;'],
  INDEX: ['CREATE INDEX name ON table (columns)', 'Speeds up lookups and sorting on the columns (slower writes).', 'CREATE INDEX orders_customer_idx ON orders (customer_id);'],
  ALTER: ['ALTER TABLE name ADD | DROP | ALTER COLUMN …', 'Changes a table\'s structure.', 'ALTER TABLE customers ADD COLUMN phone text;'],
  DROP: ['DROP TABLE [IF EXISTS] name', 'Deletes a table (or view, index…) and all its data.', 'DROP TABLE IF EXISTS notes;'],
  TRUNCATE: ['TRUNCATE table', 'Removes every row of the table, quickly.', 'TRUNCATE notes;'],
  WITH: ['WITH name AS (query) main_query', 'A common table expression: a named subquery the main query can use (WITH RECURSIVE for trees).', 'WITH big AS (SELECT * FROM orders WHERE total > 100)\nSELECT count(*) FROM big;'],
  AS: ['expression AS alias', 'Gives a column or table another name.', 'SELECT price * 2 AS double_price FROM products p;'],
  CASE: ['CASE WHEN condition THEN result [ELSE result] END', 'If/else in SQL: the result of the first condition that is true.', "SELECT name, CASE WHEN price > 100 THEN 'expensive' ELSE 'cheap' END FROM products;"],
  WHEN: ['WHEN condition THEN result', 'One branch of a CASE expression.', "CASE WHEN total > 100 THEN 'big' END"],
  BETWEEN: ['x BETWEEN low AND high', 'True when low <= x <= high (both ends included).', 'SELECT * FROM products WHERE price BETWEEN 10 AND 20;'],
  LIKE: ['text LIKE pattern', 'Pattern match: `%` is any text, `_` any one character. Case-sensitive.', "SELECT * FROM customers WHERE name LIKE 'A%';"],
  ILIKE: ['text ILIKE pattern', 'Like LIKE, but ignores upper/lower case (PostgreSQL).', "SELECT * FROM customers WHERE name ILIKE '%ann%';"],
  IN: ['x IN (value, ...) | x IN (subquery)', 'True when x equals one of the values.', "SELECT * FROM orders WHERE status IN ('paid', 'shipped');"],
  EXISTS: ['EXISTS (subquery)', 'True when the subquery returns at least one row.', 'SELECT * FROM customers c WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);'],
  NULL: ['NULL', 'No value / unknown. Compare with `IS NULL` — `= NULL` is never true.', 'SELECT * FROM customers WHERE phone IS NULL;'],
  IS: ['x IS [NOT] NULL', 'Checks for NULL (also IS [NOT] TRUE, IS DISTINCT FROM).', 'SELECT * FROM customers WHERE phone IS NOT NULL;'],
  NOT: ['NOT condition', 'Negates a condition.', "SELECT * FROM orders WHERE NOT status = 'paid';"],
  AND: ['condition AND condition', 'True when both conditions are true.', 'SELECT * FROM products WHERE price > 10 AND stock > 0;'],
  OR: ['condition OR condition', 'True when either condition is true.', "SELECT * FROM orders WHERE status = 'paid' OR total = 0;"],
  PRIMARY: ['PRIMARY KEY', 'The column(s) that identify each row: unique and NOT NULL.', 'CREATE TABLE t (id serial PRIMARY KEY);'],
  KEY: ['PRIMARY KEY / FOREIGN KEY', 'Part of a PRIMARY KEY or FOREIGN KEY constraint.', 'CREATE TABLE t (id serial PRIMARY KEY);'],
  FOREIGN: ['FOREIGN KEY (column) REFERENCES table (column)', 'The values must exist in the other table.', 'CREATE TABLE orders (id serial, customer_id int, FOREIGN KEY (customer_id) REFERENCES customers (id));'],
  REFERENCES: ['column type REFERENCES table (column)', 'A foreign key: the value must exist in the other table. ON DELETE CASCADE deletes along.', 'customer_id int REFERENCES customers (id) ON DELETE CASCADE'],
  UNIQUE: ['UNIQUE', 'No two rows may have the same value(s).', 'email text UNIQUE NOT NULL'],
  CHECK: ['CHECK (condition)', 'Every row must satisfy the condition.', 'price numeric CHECK (price >= 0)'],
  DEFAULT: ['DEFAULT value', 'The value used when an INSERT doesn\'t give one.', 'created_at timestamptz DEFAULT now()'],
  OVER: ['function() OVER (PARTITION BY … ORDER BY …)', 'Makes an aggregate or ranking a window function: computed over related rows without grouping them.', 'SELECT name, sum(total) OVER (PARTITION BY customer_id) FROM orders;'],
  PARTITION: ['PARTITION BY expressions', 'Splits the rows of a window into groups.', 'rank() OVER (PARTITION BY category ORDER BY price DESC)'],
  BEGIN: ['BEGIN', 'Starts a transaction: the changes after it count only at COMMIT.', 'BEGIN;\nUPDATE accounts SET balance = balance - 10 WHERE id = 1;\nCOMMIT;'],
  COMMIT: ['COMMIT', 'Saves the transaction\'s changes.', 'COMMIT;'],
  ROLLBACK: ['ROLLBACK', 'Undoes the transaction\'s changes.', 'ROLLBACK;'],
  EXPLAIN: ['EXPLAIN [ANALYZE] query', 'Shows how PostgreSQL will run the query (ANALYZE runs it and shows the real times).', 'EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 3;'],
  CURRENT_DATE: ['CURRENT_DATE -> date', 'Today\'s date.', 'SELECT * FROM orders WHERE created_at::date = CURRENT_DATE;'],
  CURRENT_TIMESTAMP: ['CURRENT_TIMESTAMP -> timestamptz', 'The current date and time (like now()).', 'SELECT CURRENT_TIMESTAMP;'],
  INTERVAL: ['INTERVAL \'quantity unit\'', 'A span of time: \'1 day\', \'3 hours\', \'2 weeks\'. Add it to dates and timestamps.', "SELECT now() - INTERVAL '7 days';"],
  // types
  INTEGER: ['integer (int, int4)', 'A whole number from -2,147,483,648 to 2,147,483,647.', 'quantity integer NOT NULL'],
  INT: ['int (integer)', 'A whole number from -2,147,483,648 to 2,147,483,647.', 'quantity int'],
  BIGINT: ['bigint (int8)', 'A large whole number (±9.2 quintillion).', 'views bigint DEFAULT 0'],
  SMALLINT: ['smallint (int2)', 'A small whole number from -32,768 to 32,767.', 'rating smallint'],
  SERIAL: ['serial', 'An integer that numbers itself (1, 2, 3…) — the classic id column.', 'id serial PRIMARY KEY'],
  NUMERIC: ['numeric(precision, scale)', 'An exact decimal number — use it for money.', 'price numeric(10, 2)'],
  DECIMAL: ['decimal(precision, scale)', 'An exact decimal number (same as numeric).', 'price decimal(10, 2)'],
  REAL: ['real (float4)', 'A floating-point number with about 6 digits of precision.', 'ratio real'],
  TEXT: ['text', 'A string of any length.', 'body text NOT NULL'],
  VARCHAR: ['varchar(n)', 'A string of at most n characters.', 'code varchar(10)'],
  CHAR: ['char(n)', 'A string of exactly n characters, padded with spaces.', 'country char(2)'],
  BOOLEAN: ['boolean', 'true, false or NULL.', 'paid boolean DEFAULT false'],
  DATE: ['date', 'A calendar date (no time).', "birthday date\n-- '2024-01-31'::date"],
  TIMESTAMP: ['timestamp', 'A date and time, without a time zone.', 'created_at timestamp DEFAULT now()'],
  TIMESTAMPTZ: ['timestamptz (timestamp with time zone)', 'A moment in time, stored in UTC and shown in your time zone.', 'created_at timestamptz DEFAULT now()'],
  JSON: ['json', 'JSON text, stored as written.', 'payload json'],
  JSONB: ['jsonb', 'JSON in a binary form: faster to query, can be indexed. Read with ->, ->> and @>.', "SELECT data->>'name' FROM events WHERE data @> '{\"type\": \"click\"}';"],
  UUID: ['uuid', 'A 128-bit unique id, e.g. from gen_random_uuid().', 'id uuid PRIMARY KEY DEFAULT gen_random_uuid()'],
}

/** A keyword's or type's docs: { code, doc } — or null. */
export function sqlKeywordDoc(word) {
  const k = K[String(word || '').toUpperCase()]
  return k ? { code: k[0], doc: `${k[1]}\n\n\`\`\`sql\n${k[2]}\n\`\`\`` } : null
}

const wordAround = (code, pos) => {
  let a = pos
  let b = pos
  while (a > 0 && /[\w$]/.test(code[a - 1])) a--
  while (b < code.length && /[\w$]/.test(code[b])) b++
  return a < b ? { from: a, to: b, name: code.slice(a, b) } : null
}

/**
 * Hover docs for the word at `pos`: a built-in function (when a `(` follows), a table or column of `schema`
 * ({ table: [columns] } or { table: [{ name, type }] }), or a keyword / type. → { code, doc, from, to } or null.
 */
export function sqlHover(code, pos, schema = null) {
  const w = wordAround(code, pos)
  if (!w || /^\d/.test(w.name)) return null
  const call = /^\s*\(/.test(code.slice(w.to))
  const lower = w.name.toLowerCase()
  const before = code.slice(0, w.from)
  const qualifier = /([\w$]+)\.$/.exec(before)?.[1]?.toLowerCase()
  if (call && F[lower]) return { ...sqlFunctionDoc(lower), from: w.from, to: w.to }
  if (schema && !call) {
    const tables = Object.keys(schema)
    const table = tables.find((t) => t.toLowerCase() === lower)
    const colsOf = (t) => (schema[t] || []).map((c) => (typeof c === 'string' ? { name: c } : { name: c.name || c.label, type: c.type && c.type !== 'property' ? c.type : c.detail }))
    const show = (c) => (c.type ? `${c.name} ${c.type}` : c.name)
    if (table && !qualifier) {
      const cols = colsOf(table)
      return { code: `TABLE ${table}`, doc: `Your table — ${cols.length} column${cols.length === 1 ? '' : 's'}:\n\n${cols.map((c) => `- \`${show(c)}\``).join('\n')}`, from: w.from, to: w.to }
    }
    const owners = tables.filter((t) => colsOf(t).some((c) => c.name.toLowerCase() === lower))
    if (owners.length && !K[w.name.toUpperCase()]) {
      // t.col / alias.col: the table it belongs to, when the alias is known (FROM orders o) — else every table that has it
      const alias = qualifier && new RegExp(`\\b([\\w$]+)\\s+(?:AS\\s+)?${qualifier}\\b`, 'i').exec(code)?.[1]?.toLowerCase()
      const pick = owners.filter((t) => !qualifier || t.toLowerCase() === qualifier || t.toLowerCase() === alias)
      const list = pick.length ? pick : owners
      const lines = list.map((t) => { const c = colsOf(t).find((x) => x.name.toLowerCase() === lower); return `${t}.${show(c)}` })
      return { code: `COLUMN ${lines[0]}`, doc: list.length > 1 ? `In ${list.length} tables:\n\n${lines.map((l) => `- \`${l}\``).join('\n')}` : 'A column of your table.', from: w.from, to: w.to }
    }
  }
  if (F[lower] && !K[w.name.toUpperCase()]) return { ...sqlFunctionDoc(lower), from: w.from, to: w.to }
  const k = sqlKeywordDoc(w.name)
  if (k) {
    // GROUP BY / ORDER BY / LEFT JOIN: the pair reads better than the single word
    return { ...k, from: w.from, to: w.to }
  }
  return null
}
