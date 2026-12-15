const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const spamia = require("./spamia");

const PORT = process.env.PORT || 3000;
const ORIGIN = process.env.ALLOWED_ORIGIN || "https://pinpointstore.github.io";   // your Pages site (origin only)
const SITE_URL = (process.env.SITE_URL || ORIGIN).replace(/\/+$/, "");              // where customers return after paying
const RATE = Number(process.env.BUCKAROO_RATE || 1);       // Buckaroos per $1 of store price
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";          // required for /api/admin/*
const FREE_OVER = 60, FEE = 7.95;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");
const products = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "products.json"), "utf8"));
const byId = Object.fromEntries(products.map(p => [p.id, p]));
fs.mkdirSync(DATA_DIR, { recursive: true });

// Live stock: data/products.json holds the starting numbers; changes are saved in DATA_DIR/stock.json.
const STOCK_FILE = path.join(DATA_DIR, "stock.json");
let stock = {};
try { stock = JSON.parse(fs.readFileSync(STOCK_FILE, "utf8")); } catch {}
const stockOf = id => Number.isInteger(stock[id]) ? stock[id] : byId[id].stock;
const saveStock = () => fs.writeFileSync(STOCK_FILE, JSON.stringify(stock, null, 2));
const currentProducts = () => products.map(p => ({ ...p, stock: stockOf(p.id) }));

const loadOrders = () => { try { return JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8")); } catch { return []; } };
const saveOrders = o => fs.writeFileSync(ORDERS_FILE, JSON.stringify(o, null, 2));

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: "20kb" }));

// tiny in-memory rate limit: 20 requests/min/IP on POSTs
const hits = new Map();
app.use((req, res, next) => {
  if (req.method !== "POST") return next();
  const k = req.ip, now = Date.now(), arr = (hits.get(k) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(k, arr);
  if (arr.length > 20) return res.status(429).json({ error: "Too many requests. Try again shortly." });
  next();
});

const str = (v, max = 120) => typeof v === "string" ? v.trim().slice(0, max) : "";

app.get("/api/health", (_, res) => res.json({ ok: true, spamia: spamia.configured ? "key set" : "no key", bank: spamia.API }));
app.get("/api/products", (_, res) => res.json(currentProducts()));

// 1) Create the order and start a payment at Spamia National Bank. The browser is then sent to payUrl.
app.post("/api/checkout", async (req, res) => {
  try {
    const { items, customer = {} } = req.body || {};
    if (!Array.isArray(items) || !items.length || items.length > 50) return res.status(400).json({ error: "Cart is empty." });
    let subtotal = 0; const lines = [];
    for (const i of items) {
      const p = byId[i && i.id], qty = Number(i && i.qty);
      if (!p || !Number.isInteger(qty) || qty < 1 || qty > 20) return res.status(400).json({ error: "Invalid cart item." });
      if (qty > stockOf(p.id)) return res.status(409).json({ error: stockOf(p.id) > 0 ? `Sorry, only ${stockOf(p.id)} of "${p.name}" left.` : `Sorry, "${p.name}" is out of stock.` });
      subtotal += p.price * qty; lines.push({ id: p.id, name: p.name, qty, price: p.price });   // price from server, never from client
    }
    const delivery = subtotal >= FREE_OVER ? 0 : FEE, total = subtotal + delivery;
    const c = { name: str(customer.name), email: str(customer.email), address: str(customer.address), suburb: str(customer.suburb, 60), postcode: str(customer.postcode, 4) };
    if (!c.name || !/^\S+@\S+\.\S+$/.test(c.email) || !c.address || !c.suburb || !/^\d{4}$/.test(c.postcode)) return res.status(400).json({ error: "Please check your delivery details." });

    const id = "PP-" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(6).toString("hex").toUpperCase();
    const payAmount = (total * RATE).toFixed(2);      // Buckaroos, as text with 2 decimals
    const payment = await spamia.createPayment({
      amount: payAmount, description: "PINPOINT order " + id, reference: id,
      returnUrl: `${SITE_URL}/return.html?order=${id}`, cancelUrl: `${SITE_URL}/return.html?order=${id}`
    });
    const order = { id, createdAt: new Date().toISOString(), status: "Awaiting payment", items: lines, customer: c,
      totals: { subtotal, delivery, total, gst: total / 11 },
      payment: { gateway: "spamia", paymentId: payment.id, amount: payAmount, currency: "Buckaroos" } };
    const all = loadOrders(); all.unshift(order); saveOrders(all);
    res.status(201).json({ order: publicOrder(order), payUrl: payment.payUrl });
  } catch (e) { if (!e.status) console.error("checkout error:", e.message); res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong." }); }
});

// Ask the bank whether an order's payment is really paid. Never trust the redirect alone.
async function settle(o, all) {
  if (o.status === "Paid" || !o.payment.paymentId) return;
  const p = await spamia.getPayment(o.payment.paymentId);
  if (p.status === "paid" && p.amount === o.payment.amount && p.reference === o.id) {
    o.status = "Paid"; o.payment.transactionId = p.transactionId; o.payment.paidAt = p.paidAt;
    if (!o.stockApplied) { for (const l of o.items) if (byId[l.id]) stock[l.id] = Math.max(0, stockOf(l.id) - l.qty); o.stockApplied = true; saveStock(); }
    saveOrders(all);
  } else if (p.status === "expired") { o.status = "Payment expired"; saveOrders(all); }
}

// 2) The customer comes back.
app.post("/api/orders/:id/confirm", async (req, res) => {
  try {
    const all = loadOrders(), o = all.find(x => x.id === req.params.id);
    if (!o) return res.status(404).json({ error: "Order not found." });
    await settle(o, all);
    res.json(publicOrder(o));
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong." }); }
});

const publicOrder = o => o;   // orders are only reachable by their unguessable id

// Order lookup requires the (unguessable) order id.
app.get("/api/orders/:id", (req, res) => {
  const o = loadOrders().find(x => x.id === req.params.id);
  o ? res.json(publicOrder(o)) : res.status(404).json({ error: "Not found" });
});

// Admin: list orders / update status. Send header  x-admin-token: <ADMIN_TOKEN>
const admin = (req, res, next) => {
  const a = Buffer.from(String(req.get("x-admin-token") || "")), b = Buffer.from(ADMIN_TOKEN);
  if (!ADMIN_TOKEN || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "Unauthorized" });
  next();
};
const STATUSES = ["Awaiting payment", "Paid", "Packed", "Shipped", "Delivered", "Cancelled", "Payment expired"];
app.get("/api/admin/orders", admin, (_, res) => res.json(loadOrders()));
app.get("/api/admin/stock", admin, (_, res) => res.json(currentProducts().map(({ id, name, cat, stock }) => ({ id, name, cat, stock }))));
app.post("/api/admin/stock/:id", admin, (req, res) => {
  if (!byId[req.params.id]) return res.status(404).json({ error: "Unknown product." });
  const n = Number(req.body && req.body.stock);
  if (!Number.isInteger(n) || n < 0 || n > 100000) return res.status(400).json({ error: "Stock must be a whole number, 0 or more." });
  stock[req.params.id] = n; saveStock(); res.json({ id: req.params.id, stock: n });
});
app.post("/api/admin/orders/:id/status", admin, (req, res) => {
  const all = loadOrders(), o = all.find(x => x.id === req.params.id);
  if (!o) return res.status(404).json({ error: "Not found" });
  const st = str(req.body && req.body.status, 30);
  if (!STATUSES.includes(st)) return res.status(400).json({ error: "Unknown status." });
  if (st === "Paid" && o.status !== "Paid") return res.status(400).json({ error: "Use 'Check payment' so the bank confirms it." });
  o.status = st; saveOrders(all); res.json(o);
});
app.post("/api/admin/orders/:id/check", admin, async (req, res) => {
  try {
    const all = loadOrders(), o = all.find(x => x.id === req.params.id);
    if (!o) return res.status(404).json({ error: "Not found" });
    await settle(o, all); res.json(o);
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

app.listen(PORT, () => console.log(`PINPOINT API on :${PORT} (Spamia bank: ${spamia.API}, key ${spamia.configured ? "set" : "MISSING"})`));
