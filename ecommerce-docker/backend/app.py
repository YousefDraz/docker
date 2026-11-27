import json
import os
from decimal import Decimal, InvalidOperation

import psycopg2
from psycopg2.extras import RealDictCursor
import redis
from flask import Flask, jsonify, request

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False

def db_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "db"),
        port=os.getenv("DB_PORT", "5432"),
        dbname=os.getenv("POSTGRES_DB", "ecommerce"),
        user=os.getenv("POSTGRES_USER", "ecommerce_user"),
        password=os.environ["POSTGRES_PASSWORD"],
        connect_timeout=5,
    )

cache = redis.Redis(
    host=os.getenv("REDIS_HOST", "redis"),
    port=int(os.getenv("REDIS_PORT", "6379")),
    decode_responses=True,
    socket_connect_timeout=3,
)
CACHE_TTL = int(os.getenv("CACHE_TTL", "60"))

def product_dict(row):
    row["price"] = float(row["price"])
    return row

@app.get("/api/health")
def health():
    with db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
    cache.ping()
    return jsonify({"status": "healthy", "database": "connected", "redis": "connected"})

@app.get("/api/products")
def get_products():
    cached = cache.get("products:all")
    if cached:
        return jsonify({"products": json.loads(cached), "cached": True})
    with db_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT id, name, description, category, price, image_url, stock
                FROM products WHERE is_active = TRUE ORDER BY id
            """)
            products = [product_dict(dict(row)) for row in cur.fetchall()]
    cache.setex("products:all", CACHE_TTL, json.dumps(products))
    return jsonify({"products": products, "cached": False})

@app.get("/api/products/<int:product_id>")
def get_product(product_id):
    with db_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""SELECT id, name, description, category, price, image_url, stock
                           FROM products WHERE id=%s AND is_active=TRUE""", (product_id,))
            row = cur.fetchone()
    if not row:
        return jsonify({"error": "Product not found"}), 404
    return jsonify({"product": product_dict(dict(row))})

@app.post("/api/orders")
def create_order():
    payload = request.get_json(silent=True) or {}
    customer = payload.get("customer") or {}
    items = payload.get("items") or []
    name = str(customer.get("name", "")).strip()
    email = str(customer.get("email", "")).strip()
    address = str(customer.get("address", "")).strip()
    if not name or not email or not address or not items:
        return jsonify({"error": "Name, email, address and at least one item are required"}), 400

    try:
        with db_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                normalized = {}
                for item in items:
                    pid = int(item["product_id"])
                    qty = int(item["quantity"])
                    if qty < 1 or qty > 50:
                        raise ValueError("Quantity must be between 1 and 50")
                    normalized[pid] = normalized.get(pid, 0) + qty
                ids = sorted(normalized)
                cur.execute("SELECT id, name, price, stock FROM products WHERE id = ANY(%s) AND is_active=TRUE FOR UPDATE", (ids,))
                products = {row["id"]: row for row in cur.fetchall()}
                if len(products) != len(ids):
                    return jsonify({"error": "One or more products were not found"}), 404
                total = Decimal("0.00")
                order_lines = []
                for pid, qty in normalized.items():
                    product = products[pid]
                    if product["stock"] < qty:
                        return jsonify({"error": f"Not enough stock for {product['name']}"}), 409
                    unit_price = Decimal(str(product["price"]))
                    total += unit_price * qty
                    order_lines.append((pid, qty, unit_price))
                cur.execute(
                    "INSERT INTO orders (customer_name, customer_email, shipping_address, total_amount, status) VALUES (%s,%s,%s,%s,'pending') RETURNING id",
                    (name, email, address, total),
                )
                order_id = cur.fetchone()["id"]
                for pid, qty, price in order_lines:
                    cur.execute("INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (%s,%s,%s,%s)", (order_id, pid, qty, price))
                    cur.execute("UPDATE products SET stock = stock - %s WHERE id = %s", (qty, pid))
        cache.delete("products:all")
        return jsonify({"message": "Order created successfully", "order_id": order_id, "total": float(total), "status": "pending"}), 201
    except (ValueError, KeyError, TypeError, InvalidOperation) as exc:
        return jsonify({"error": str(exc) or "Invalid order data"}), 400

@app.get("/api/orders/<int:order_id>")
def get_order(order_id):
    with db_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT id, customer_name, customer_email, shipping_address, total_amount, status, created_at FROM orders WHERE id=%s", (order_id,))
            order = cur.fetchone()
            if not order:
                return jsonify({"error": "Order not found"}), 404
            cur.execute("""SELECT oi.product_id, p.name, oi.quantity, oi.unit_price
                           FROM order_items oi JOIN products p ON p.id=oi.product_id
                           WHERE oi.order_id=%s ORDER BY oi.id""", (order_id,))
            items = [dict(row) for row in cur.fetchall()]
    order = dict(order)
    order["total_amount"] = float(order["total_amount"])
    order["created_at"] = order["created_at"].isoformat()
    for item in items:
        item["unit_price"] = float(item["unit_price"])
    return jsonify({"order": order, "items": items})

@app.errorhandler(500)
def server_error(_error):
    return jsonify({"error": "Internal server error"}), 500
