import json, math, os
import urllib.request, urllib.error
from datetime import datetime, timezone, timedelta
import psycopg
from flask import Flask, request, session, jsonify, send_from_directory

BASE = os.path.dirname(os.path.abspath(__file__))
DB_URL = os.environ["DATABASE_URL"]  # from Neon

app = Flask(__name__, static_folder=None)
app.secret_key = os.environ["SECRET_KEY"]
app.config.update(SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=True, SESSION_COOKIE_HTTPONLY=True)
EMPTY = {"biz": None, "products": [], "customers": [], "sales": [], "expenses": [], "payments": []}

def db():
    return psycopg.connect(DB_URL, autocommit=True)

with db() as c:
    c.execute("CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, email TEXT UNIQUE, password TEXT, data TEXT)")

def fail(msg, code=400):
    return jsonify(error=msg), code

def num(v):
    n = float(v)
    if not math.isfinite(n) or n < 0:
        raise ValueError("Enter a number of 0 or more.")
    return n

def pick(items, i):
    i = int(i)
    if not 0 <= i < len(items):
        raise ValueError("Choose an item from the list.")
    return items[i]

def text(v):
    v = str(v).strip()[:80]
    if not v:
        raise ValueError("Fill in the name.")
    return v

def apply(s, kind, d):
    today = datetime.now(timezone(timedelta(hours=1))).date().isoformat()  # Nigeria time
    if kind == "biz":
        s["biz"] = {"name": text(d["name"]), "owner": text(d["owner"]), **{k: str(d.get(k, ""))[:80] for k in ("cat", "phone", "state", "city", "role", "size", "challenge")}}
    elif kind in ("product", "customer"):
        items = s[kind + "s"]
        if len(items) >= 50:
            raise ValueError(f"The Free plan holds 50 {kind}s.")
        if kind == "product":
            items.append({"name": text(d["name"]), **{k: num(d[k]) for k in ("cost", "price", "qty", "low")}})
        else:
            items.append({"name": text(d["name"]), "phone": str(d.get("phone", ""))[:20], "owes": 0})
    elif kind == "restock":
        pick(s["products"], d["p"])["qty"] += num(d["qty"])
    elif kind == "sale":
        p, q = pick(s["products"], d["p"]), num(d["qty"])
        if not 0 < q <= p["qty"]:
            raise ValueError(f"Enter a quantity from your stock ({p['qty']:g} left).")
        if d["pay"] == "Credit":
            if d.get("c", "") == "":
                raise ValueError("Choose a customer for a credit sale.")
            pick(s["customers"], d["c"])["owes"] += q * p["price"]
        p["qty"] -= q
        s["sales"].append({"name": p["name"], "qty": q, "total": q * p["price"], "cost": q * p["cost"], "pay": d["pay"], "day": today})
    elif kind == "payment":
        c, a = pick(s["customers"], d["c"]), num(d["amount"])
        if not 0 < a <= c["owes"]:
            raise ValueError(f"Enter an amount up to {c['owes']:,.0f}.")
        c["owes"] -= a
        s["payments"].append({"name": c["name"], "amount": a, "pay": d["pay"], "day": today})
    elif kind == "expense":
        s["expenses"].append({"amount": num(d["amount"]), "cat": d["cat"], "note": str(d.get("note", ""))[:120], "day": today})
    else:
        raise ValueError("Unknown action.")

def state(data):
    return jsonify(**json.loads(data), today=datetime.now(timezone(timedelta(hours=1))).date().isoformat())

@app.get("/")
def home():
    return send_from_directory(BASE, "index.html")

@app.get("/<any('app.js','style.css','icon.png','manifest.json'):name>")
def asset(name):
    return send_from_directory(BASE, name)

def supabase(path, body, token=None, method="POST"):
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_KEY", "")
    if not url or not key:
        raise ValueError("Login is not set up: add SUPABASE_URL and SUPABASE_KEY on Render.")
    headers = {"apikey": key, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url + "/auth/v1/" + path, json.dumps(body).encode(), headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read())
        except ValueError:
            j = {}
        raise ValueError(j.get("msg") or j.get("error_description") or "Something went wrong. Try again.")
    except OSError:
        raise ValueError("Could not reach the login service. Try again.")

def sign_in(mode, d):
    email, pw = str(d.get("email", "")).strip().lower(), str(d.get("password", ""))
    if mode in ("register", "reset") and len(pw) < 8:
        return fail("Use a password of 8+ characters.")
    try:
        if mode == "register":
            supabase("signup", {"email": email, "password": pw})
            return jsonify(message="Check your email to confirm your account, then log in.")
        if mode == "forgot":
            supabase("recover", {"email": email})
            return jsonify(message="If that email has an account, a reset link is on its way.")
        if mode == "reset":
            supabase("user", {"password": pw}, str(d.get("token", "")), "PUT")
            return jsonify(message="Password changed. Log in with your new one.")
        user = supabase("token?grant_type=password", {"email": email, "password": pw})["user"]
    except ValueError as e:
        return fail(str(e))
    if not user.get("email_confirmed_at"):
        return fail("Confirm your email first.", 401)
    with db() as c:  # records stay in Neon, matched by the confirmed email
        c.execute("INSERT INTO users(email,password,data) VALUES(%s,'',%s) ON CONFLICT (email) DO NOTHING", (email, json.dumps(EMPTY)))
        session["uid"] = c.execute("SELECT id FROM users WHERE email=%s", (email,)).fetchone()[0]
    return jsonify(ok=True)

@app.post("/api/<mode>")
def auth(mode):
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return fail("Send JSON.")
    if mode == "logout":
        session.clear()
        return jsonify(ok=True)
    if mode in ("register", "login", "forgot", "reset"):
        return sign_in(mode, d)
    if mode != "action" or "uid" not in session:
        return fail("Log in first.", 401)
    try:
        with db() as c, c.transaction():  # FOR UPDATE stops two sales overwriting each other
            s = json.loads(c.execute("SELECT data FROM users WHERE id=%s FOR UPDATE", (session["uid"],)).fetchone()[0])
            apply(s, d.get("kind"), d)
            data = json.dumps(s)
            c.execute("UPDATE users SET data=%s WHERE id=%s", (data, session["uid"]))
        return state(data)
    except (ValueError, KeyError, TypeError) as e:
        return fail(str(e) if isinstance(e, ValueError) else "Some details are missing.")

@app.get("/api/state")
def get_state():
    if "uid" not in session:
        return fail("Log in first.", 401)
    with db() as c:
        return state(c.execute("SELECT data FROM users WHERE id=%s", (session["uid"],)).fetchone()[0])
