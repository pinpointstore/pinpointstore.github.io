(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const root = $("#root");
  const base = (PINPOINT_CONFIG.API_URL || "").replace(/\/$/, "");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => "$" + Number(n).toFixed(2);
  const STATUSES = ["Awaiting payment", "Paid", "Packed", "Shipped", "Delivered", "Cancelled", "Payment expired"];
  let token = ""; try { token = sessionStorage.getItem("pp_admin") || ""; } catch {}
  let orders = [], stock = [], tab = "orders", filter = "", open = null, q = "";

  const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); };
  async function call(path, method = "GET", body) {
    if (!base) throw new Error("Set API_URL in js/config.js first.");
    const r = await fetch(base + path, { method, headers: { "x-admin-token": token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error("Wrong admin token."), { auth: true });
    if (!r.ok) throw new Error(d.error || "Request failed");
    return d;
  }
  function signOut(msg) { token = ""; try { sessionStorage.removeItem("pp_admin"); } catch {} $("#signout").hidden = true; login(msg); }
  $("#signout").addEventListener("click", () => signOut());
  const fail = ex => { if (ex.auth) signOut(ex.message); else toast(ex.message); };

  function login(msg) {
    root.innerHTML = `<form class="login" id="lf"><h1>Admin sign in</h1>
      <label>Admin token<input type="password" id="tk" autocomplete="current-password" required></label>
      <p class="err" id="le">${esc(msg || "")}</p><button class="btn">Sign in</button>
      <p class="note">This is the ADMIN_TOKEN you set when starting the store server.</p></form>`;
    $("#lf").addEventListener("submit", async e => {
      e.preventDefault(); token = $("#tk").value;
      try { await load(); try { sessionStorage.setItem("pp_admin", token); } catch {} $("#signout").hidden = false; render(); }
      catch (ex) { $("#le").textContent = ex.message; }
    });
  }

  async function load() { [orders, stock] = await Promise.all([call("/api/admin/orders"), call("/api/admin/stock")]); }

  function stats() {
    const paid = orders.filter(o => ["Paid", "Packed", "Shipped", "Delivered"].includes(o.status));
    const todo = orders.filter(o => o.status === "Paid").length;
    const wait = orders.filter(o => o.status === "Awaiting payment").length;
    const low = stock.filter(p => p.stock <= 5).length;
    return `<div class="stats">
      <div class="stat"><b>${orders.length}</b><span>Orders</span></div>
      <div class="stat"><b>${money(paid.reduce((s, o) => s + o.totals.total, 0))}</b><span>Paid sales</span></div>
      <div class="stat"><b>${todo}</b><span>To pack</span></div>
      <div class="stat"><b>${wait}</b><span>Awaiting payment</span></div>
      <div class="stat"><b>${low}</b><span>Low or out of stock</span></div></div>`;
  }

  function ordersView() {
    const list = orders.filter(o => (!filter || o.status === filter) && (!q || (o.id + o.customer.name + o.customer.email).toLowerCase().includes(q.toLowerCase())));
    return `<div class="bar"><select id="flt"><option value="">All statuses</option>${STATUSES.map(s => `<option ${s === filter ? "selected" : ""}>${s}</option>`).join("")}</select>
      <input id="sq" type="search" placeholder="Search name, email, order" value="${esc(q)}"><button class="btn ghost small" id="csv">Download CSV</button><button class="btn ghost small" id="refresh">Refresh</button></div>
      ${list.length ? `<table><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th></tr></thead><tbody>${list.map(row).join("")}</tbody></table>` : `<p class="note">No orders found.</p>`}`;
  }
  function row(o) {
    const cls = o.status.split(" ")[0];
    let html = `<tr class="row" data-open="${esc(o.id)}" style="cursor:pointer"><td><b class="mono">${esc(o.id)}</b></td><td>${esc(o.customer.name)}<br><small>${esc(o.customer.email)}</small></td><td>${new Date(o.createdAt).toLocaleString("en-AU")}</td><td>${money(o.totals.total)}</td><td><span class="badge ${cls}">${esc(o.status)}</span></td></tr>`;
    if (open === o.id) html += `<tr class="detail"><td colspan="5">
      <ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} (${money(i.price)})</li>`).join("")}</ul>
      <p>Deliver to: ${esc(o.customer.name)}, ${esc(o.customer.address)}, ${esc(o.customer.suburb)} ${esc(o.customer.postcode)}<br>
      Payment: ${esc(o.payment.amount)} Buckaroos · <span class="mono">${esc(o.payment.paymentId || "none")}</span></p>
      <div class="acts">${o.status === "Awaiting payment" ? `<button class="btn small" data-check="${esc(o.id)}">Check payment with bank</button>` : ""}
      <label>Status <select data-status="${esc(o.id)}">${STATUSES.filter(s => s !== "Paid" || o.status === "Paid").map(s => `<option ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}</select></label></div></td></tr>`;
    return html;
  }

  function stockView() {
    return `<p class="note" style="margin-top:0">Stock goes down automatically when an order is paid. Change a number and press Save to correct it. 5 or fewer is shown as "low" on the shop.</p>
      <table><thead><tr><th>Product</th><th>Category</th><th>In stock</th><th></th></tr></thead><tbody>
      ${stock.map(p => `<tr class="${p.stock === 0 ? "zero" : p.stock <= 5 ? "low" : ""}"><td>${esc(p.name)}<br><small class="mono">${esc(p.id)}</small></td><td>${esc(p.cat)}</td>
      <td><input class="stk" type="number" min="0" step="1" value="${p.stock}" data-sid="${esc(p.id)}"></td><td><button class="btn small" data-save="${esc(p.id)}">Save</button></td></tr>`).join("")}</tbody></table>`;
  }

  function render() {
    root.innerHTML = stats() + `<div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === "orders"}" data-tab="orders">Orders</button><button role="tab" aria-selected="${tab === "stock"}" data-tab="stock">Stock</button></div>` + (tab === "orders" ? ordersView() : stockView());
  }

  root.addEventListener("click", async e => {
    const t = e.target.closest("[data-tab],[data-open],[data-check],[data-save],#csv,#refresh");
    if (!t) return;
    try {
      if (t.dataset.tab) { tab = t.dataset.tab; render(); }
      else if (t.dataset.check) { await call(`/api/admin/orders/${encodeURIComponent(t.dataset.check)}/check`, "POST"); await load(); render(); toast("Checked with the bank"); }
      else if (t.dataset.save) { const v = root.querySelector(`[data-sid="${t.dataset.save}"]`).value; await call(`/api/admin/stock/${encodeURIComponent(t.dataset.save)}`, "POST", { stock: Number(v) }); await load(); render(); toast("Stock saved"); }
      else if (t.id === "refresh") { await load(); render(); toast("Refreshed"); }
      else if (t.id === "csv") csv();
      else if (t.dataset.open && !e.target.closest("select,button,input")) { open = open === t.dataset.open ? null : t.dataset.open; render(); }
    } catch (ex) { fail(ex); }
  });
  root.addEventListener("change", async e => {
    if (e.target.id === "flt") { filter = e.target.value; render(); }
    if (e.target.dataset.status) { try { await call(`/api/admin/orders/${encodeURIComponent(e.target.dataset.status)}/status`, "POST", { status: e.target.value }); await load(); render(); toast("Status updated"); } catch (ex) { fail(ex); if (!ex.auth) { await load(); render(); } } }
  });
  root.addEventListener("input", e => { if (e.target.id === "sq") { q = e.target.value; const pos = e.target.selectionStart; render(); const el = $("#sq"); el.focus(); el.setSelectionRange(pos, pos); } });

  function csv() {
    const cell = v => { let t = String(v ?? ""); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };   // stops spreadsheet formula injection
    const rows = [["Order", "Date", "Status", "Name", "Email", "Address", "Suburb", "Postcode", "Items", "Total"]].concat(orders.map(o => [o.id, o.createdAt, o.status, o.customer.name, o.customer.email, o.customer.address, o.customer.suburb, o.customer.postcode, o.items.map(i => i.qty + "x " + i.name).join("; "), o.totals.total.toFixed(2)]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    a.download = "pinpoint-orders.csv"; a.click(); URL.revokeObjectURL(a.href);
  }

  if (token) load().then(() => { $("#signout").hidden = false; render(); }).catch(() => login()); else login();
})();




