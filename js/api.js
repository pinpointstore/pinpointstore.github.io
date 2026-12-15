// Data layer: talks to the backend if PINPOINT_CONFIG.API_URL is set, otherwise runs locally.
window.API = (() => {
  const cfg = window.PINPOINT_CONFIG;
  const base = (cfg.API_URL || "").replace(/\/$/, "");
  const live = !!base;
  let catalog = null;

  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  async function products() {
    if (catalog) return catalog;
    const url = live ? base + "/api/products" : "data/products.json";
    const r = await fetch(url);
    if (!r.ok) throw new Error("Could not load products");
    catalog = await r.json();
    return catalog;
  }

  function totals(items, byId) {
    const subtotal = items.reduce((s, i) => s + byId[i.id].price * i.qty, 0);
    const delivery = subtotal === 0 || subtotal >= cfg.FREE_DELIVERY_OVER ? 0 : cfg.DELIVERY_FEE;
    const total = subtotal + delivery;
    return { subtotal, delivery, total, gst: total / 11 };
  }

  // Live mode: the server creates the order and a Spamia payment; we then send the browser to payUrl.
  // Demo mode (no API_URL): saves a local order marked as NOT paid, so the site can be browsed.
  async function checkout({ items, customer }) {
    if (live) {
      const r = await fetch(base + "/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, customer })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Checkout failed");
      saveLocal(data.order);
      return { order: data.order, payUrl: data.payUrl };
    }
    const list = await products();
    const byId = Object.fromEntries(list.map(p => [p.id, p]));
    const id = "PP-DEMO-" + Date.now().toString(36).toUpperCase();
    const order = {
      id, createdAt: new Date().toISOString(), status: "Demo order (not paid)",
      items: items.map(i => ({ id: i.id, name: byId[i.id].name, qty: i.qty, price: byId[i.id].price })),
      customer, totals: totals(items, byId), payment: { gateway: "none", paymentId: "", currency: "Buckaroos", amount: "0.00" }
    };
    saveLocal(order);
    return { order, payUrl: null };
  }

  function saveLocal(order) {
    const orders = read("pp_orders", []).filter(o => o.id !== order.id);
    orders.unshift(order); write("pp_orders", orders);
  }

  async function order(id) {
    if (live) {
      try {
        const r = await fetch(base + "/api/orders/" + encodeURIComponent(id));
        if (r.ok) { const o = await r.json(); saveLocal(o); return o; }
      } catch {}
    }
    return read("pp_orders", []).find(o => o.id === id) || null;
  }

  return { live, products, totals, checkout, order, orders: () => read("pp_orders", []), read, write };
})();
