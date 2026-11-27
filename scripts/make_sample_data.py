"""Generate the Playground's sample files (deterministic — re-running gives the same files).

* backend/app/grader/sample_data/   CSVs available to the Python notebook playground (pd.read_csv("data/sales.csv"))
* backend/app/grader/practice_files/ a small file tree the Bash playground starts in (logs, CSVs, a project, notes)
"""
import csv
import random
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "backend" / "app" / "grader"
DATA = ROOT / "sample_data"
FILES = ROOT / "practice_files"


def write_csv(path: Path, header, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)


def sales(rng, n=500):
    products = [("Kettle", "Kitchen", 59.99), ("Toaster", "Kitchen", 34.5), ("Blender", "Kitchen", 79.0),
                ("Desk Lamp", "Home", 35.0), ("Cushion", "Home", 18.25), ("Rug", "Home", 120.0),
                ("USB Hub", "Electronics", 45.0), ("Headphones", "Electronics", 89.9), ("Webcam", "Electronics", 64.0),
                ("Notebook", "Stationery", 6.5), ("Pen Set", "Stationery", 12.0)]
    cities = ["Mumbai", "London", "Berlin", "Toronto", "Sydney", "Chennai"]
    rows, start = [], date(2025, 1, 1)
    for i in range(1, n + 1):
        d = start + timedelta(days=rng.randrange(365))
        name, cat, price = rng.choice(products)
        qty = rng.choices([1, 2, 3, 4, 5], [50, 25, 12, 8, 5])[0]
        discount = rng.choices([0, 0.05, 0.1, 0.2], [70, 12, 12, 6])[0]
        rows.append([1000 + i, d.isoformat(), rng.choice(cities), name, cat, qty, price, discount, f"C{rng.randrange(1, 151):03d}"])
    rows.sort(key=lambda r: (r[1], r[0]))
    return ["order_id", "date", "city", "product", "category", "qty", "unit_price", "discount", "customer_id"], rows


def weather(rng):
    import math
    climates = {"Mumbai": (27.5, 3.0, 6.0), "London": (11.5, 6.5, 1.8), "Toronto": (8.5, 12.5, 2.2)}
    rows = []
    for city, (mean, swing, rain) in climates.items():
        for k in range(365):
            d = date(2025, 1, 1) + timedelta(days=k)
            season = -math.cos(2 * math.pi * (k - 15) / 365)
            temp = mean + swing * season + rng.gauss(0, 1.8)
            monsoon = city == "Mumbai" and 150 <= k <= 270
            wet = rng.random() < (0.75 if monsoon else 0.12 if city == "Mumbai" else 0.4)
            rain_mm = round(rng.expovariate(1 / (rain * (4 if monsoon else 1))), 1) if wet else 0.0
            humidity = min(100, max(20, round((80 if city == "Mumbai" else 70) + 10 * (rain_mm > 0) + rng.gauss(0, 6))))
            rows.append([d.isoformat(), city, round(temp, 1), rain_mm, humidity])
    return ["date", "city", "temp_c", "rain_mm", "humidity"], rows


def bills(rng, n=240):
    rows = []
    for _ in range(n):
        day = rng.choices(["Thu", "Fri", "Sat", "Sun"], [25, 15, 35, 25])[0]
        time = "Lunch" if day == "Thu" and rng.random() < 0.8 else "Dinner"
        size = rng.choices([1, 2, 3, 4, 5, 6], [3, 60, 15, 15, 4, 3])[0]
        total = round(max(4, rng.gauss(8 + 6.5 * size, 4 + size)), 2)
        rate = max(0.0, rng.gauss(0.15 if time == "Dinner" else 0.14, 0.04))
        rows.append([total, round(total * rate, 2), day, time, size, rng.choice(["yes", "no", "no"])])
    return ["total_bill", "tip", "day", "time", "party_size", "smoker"], rows


def students(rng, n=150):
    rows = []
    for i in range(1, n + 1):
        hours = round(max(0, rng.gauss(6, 2.5)), 1)
        sleep = round(min(10, max(4, rng.gauss(7, 1.1))), 1)
        score = round(min(100, max(0, 32 + 5.5 * hours + 3 * (sleep - 7) + rng.gauss(0, 8))))
        rows.append([f"S{i:03d}", rng.choice(["A", "B", "C"]), hours, sleep, score, "pass" if score >= 60 else "fail"])
    return ["student", "group", "hours_studied", "sleep_hours", "score", "result"], rows


def practice_files(rng, sales_rows):
    def put(rel, text):
        p = FILES / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    # web server access log (common log format)
    ips = [f"192.168.1.{i}" for i in (10, 11, 12, 25, 40)] + ["10.0.0.7", "203.0.113.9", "198.51.100.23"]
    paths = ["/", "/login", "/api/orders", "/api/orders/42", "/api/users", "/static/app.js", "/static/style.css", "/admin", "/health"]
    lines, t = [], datetime(2025, 11, 3, 8, 0, 0)
    for _ in range(240):
        t += timedelta(seconds=rng.randrange(5, 180))
        path = rng.choices(paths, [12, 8, 20, 6, 8, 14, 14, 3, 10])[0]
        method = "POST" if path in ("/login", "/api/orders") and rng.random() < 0.4 else "GET"
        status = 200
        if path == "/admin":
            status = rng.choice([401, 403])
        elif rng.random() < 0.06:
            status = rng.choice([404, 500, 502])
        size = rng.randrange(200, 48000)
        ip = rng.choice(ips)
        lines.append(f'{ip} - - [{t.strftime("%d/%b/%Y:%H:%M:%S")} +0000] "{method} {path} HTTP/1.1" {status} {size}')
    put("logs/access.log", "\n".join(lines) + "\n")

    # application log
    msgs = {
        "INFO": ["User logged in user_id={u}", "Order created order_id={o}", "Cache warmed in {ms}ms", "Health check ok"],
        "WARN": ["Slow query took {ms}ms", "Retrying payment order_id={o} attempt=2", "Disk usage at {pct}%"],
        "ERROR": ["Payment failed order_id={o} reason=card_declined", "Database connection lost, reconnecting",
                  "Timeout calling inventory-service after 5000ms"],
    }
    lines, t = [], datetime(2025, 11, 3, 8, 0, 0)
    for _ in range(160):
        t += timedelta(seconds=rng.randrange(10, 400))
        level = rng.choices(["INFO", "WARN", "ERROR"], [75, 17, 8])[0]
        msg = rng.choice(msgs[level]).format(u=rng.randrange(1, 60), o=rng.randrange(1000, 1500), ms=rng.randrange(120, 4000), pct=rng.randrange(80, 97))
        svc = rng.choice(["api", "worker", "billing"])
        lines.append(f"{t.isoformat(sep=' ')} {level:<5} [{svc}] {msg}")
    put("logs/app.log", "\n".join(lines) + "\n")

    header = ["order_id", "date", "city", "product", "category", "qty", "unit_price", "discount", "customer_id"]
    put("data/sales.csv", ",".join(header) + "\n" + "\n".join(",".join(map(str, r)) for r in sales_rows[:60]) + "\n")
    put("data/users.csv", "id,name,email,country,plan\n" + "\n".join(
        f"{i},{n},{n.lower()}@example.com,{c},{p}" for i, (n, c, p) in enumerate([
            ("Asha", "IN", "pro"), ("Ben", "UK", "free"), ("Chloe", "FR", "pro"), ("Diego", "ES", "free"),
            ("Emeka", "NG", "team"), ("Fatima", "AE", "pro"), ("Gus", "US", "free"), ("Hana", "JP", "team"),
            ("Ivan", "UA", "free"), ("Jia", "CN", "pro"), ("Kofi", "GH", "free"), ("Lena", "DE", "pro")], start=1)) + "\n")
    put("data/servers.json", """[
  {"name": "web-1", "region": "eu-west", "cpu": 72, "memory_gb": 8, "status": "running"},
  {"name": "web-2", "region": "eu-west", "cpu": 35, "memory_gb": 8, "status": "running"},
  {"name": "db-1", "region": "us-east", "cpu": 88, "memory_gb": 32, "status": "running"},
  {"name": "worker-1", "region": "ap-south", "cpu": 12, "memory_gb": 4, "status": "stopped"},
  {"name": "cache-1", "region": "us-east", "cpu": 41, "memory_gb": 16, "status": "running"}
]
""")
    put("notes/todo.txt", """- [x] set up the repo
- [ ] write the backup script
- [ ] rotate the logs every week
- [x] add a health check endpoint
- [ ] TODO: document the deploy steps
- [ ] fix the slow orders query
""")
    put("notes/meeting.md", """# Weekly sync — 3 Nov

Attendees: Asha, Ben, Chloe

## Decisions
- Move the worker to the ap-south region
- Alert when disk usage goes above 90%

## Action items
- Asha: TODO investigate payment failures
- Ben: write the log rotation script
- Chloe: TODO update the on-call rota
""")
    put("project/README.md", "# shop-api\n\nA tiny orders API used in the shell exercises.\n\nRun it with `python src/app.py`.\n")
    put("project/config.ini", "[server]\nhost = 0.0.0.0\nport = 8080\ndebug = false\n\n[database]\nurl = postgres://localhost/shop\npool_size = 5\n")
    put("project/src/app.py", '''from utils import money


def total(orders):
    # TODO: skip cancelled orders
    return sum(o["qty"] * o["price"] for o in orders)


if __name__ == "__main__":
    print(money(total([{"qty": 2, "price": 9.5}])))
''')
    put("project/src/utils.py", '''def money(value):
    return f"${value:,.2f}"


def slug(text):
    # TODO: handle accents
    return text.lower().replace(" ", "-")
''')
    put("project/tests/test_utils.py", '''from src.utils import money, slug


def test_money():
    assert money(1234.5) == "$1,234.50"


def test_slug():
    assert slug("Hello World") == "hello-world"
''')
    put("scripts/backup.sh", '''#!/usr/bin/env bash
# Copy every .log file into a dated backup folder.
set -euo pipefail
dest="backup/$(date +%F)"
mkdir -p "$dest"
cp logs/*.log "$dest"/
count=$(ls "$dest" | wc -l | tr -d " ")
echo "Backed up $count files to $dest"
''')
    (FILES / "scripts/backup.sh").chmod(0o755)


def main():
    rng = random.Random(20251103)
    s_header, s_rows = sales(rng)
    write_csv(DATA / "sales.csv", s_header, s_rows)
    write_csv(DATA / "weather.csv", *weather(rng))
    write_csv(DATA / "bills.csv", *bills(rng))
    write_csv(DATA / "students.csv", *students(rng))
    practice_files(random.Random(7), s_rows)
    for p in sorted(list(DATA.rglob("*")) + list(FILES.rglob("*"))):
        if p.is_file():
            print(f"{p.relative_to(ROOT)}  {p.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
