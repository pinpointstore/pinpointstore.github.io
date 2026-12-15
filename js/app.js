(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const cfg = PINPOINT_CONFIG;
  const money = n => "$" + n.toFixed(2);
  const price = n => Number.isInteger(n) ? "$" + n : money(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CATS = [["air", "Air"], ["home", "Home"], ["kitchen", "Kitchen"], ["kids", "Kids"], ["style", "Clothing"], ["tech", "Tech"], ["outdoor", "Outdoor"]];
  const catName = k => (CATS.find(c => c[0] === k) || [, "Products"])[1];
  const ICON = {
    home: '<path d="M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6"/>',
    kitchen: '<circle cx="9" cy="14" r="6"/><path d="M15 14h7M9 4v4"/>',
    kids: '<rect x="3" y="12" width="8" height="8"/><rect x="13" y="12" width="8" height="8"/><rect x="8" y="4" width="8" height="8"/>',
    style: '<path d="M8 3 3 7l3 3 2-1v12h8V9l2 1 3-3-5-4a4 4 0 0 1-8 0Z"/>',
    tech: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1"/><rect x="17" y="14" width="4" height="6" rx="1"/>',
    outdoor: '<path d="M3 20 12 4l9 16ZM12 4v16M9 20l3-6 3 6"/>'
  };
  const icon = (k, s = 44) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ICON.home}</svg>`;
  let P = [], byId = {};
  let cart = API.read("pp_cart", []).filter(i => i && i.id && i.qty > 0);

  const saveCart = () => { API.write("pp_cart", cart); renderCartBits(); };
  const toast = msg => { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); };

  // Product photo slot: uses assets/products/<id>.jpg if present, else a neutral placeholder icon.
  const ph = p => `<span class="ph">${icon(p.cat, 56)}<img src="assets/products/${p.id}.jpg" alt="" loading="lazy" onerror="this.remove()"></span>`;

  const stockNote = p => p.stock <= 0 ? '<div class="stock out">Out of stock</div>' : p.stock <= 5 ? `<div class="stock low">Only ${p.stock} left</div>` : "";
  const card = p => `
    <article class="card">
      <a href="#/product/${p.id}" aria-label="${esc(p.name)}">${ph(p)}</a>
      <h3><a href="#/product/${p.id}">${esc(p.name)}</a></h3>
      <div class="price">${price(p.price)}</div>
      ${stockNote(p)}
      <button class="btn small" data-add="${p.id}" ${p.stock <= 0 ? "disabled" : ""}>${p.stock <= 0 ? "Out of stock" : "Add to cart"}</button>
    </article>`;
  const rail = (title, href, list) => list.length ? `<section class="wrap"><div class="head"><h2>${title}</h2><a href="${href}">View all</a></div><div class="grid">${list.map(card).join("")}</div></section>` : "";

  function renderNav() {
    $("#catNav").innerHTML = `<a href="#/shop">All products</a>` + CATS.map(([k, v]) => `<a href="#/shop?cat=${k}">${v}</a>`).join("") + `<a class="sale" href="#/shop?sort=low">Under $20</a>`;
  }

  function renderCartBits() {
    $("#cartCount").textContent = cart.reduce((s, i) => s + i.qty, 0);
    const body = $("#drawerBody");
    if (!P.length) return;
    if (!cart.length) { body.innerHTML = `<p class="empty">Your cart is empty.</p>`; return; }
    const t = API.totals(cart, byId);
    body.innerHTML = `<ul class="lines">` + cart.map(i => { const p = byId[i.id]; return `
      <li>${ph(p)}
        <div><b>${esc(p.name)}</b><small>${money(p.price)} each</small>
          <div class="qty"><button data-dec="${p.id}" aria-label="Decrease quantity">−</button><span>${i.qty}</span><button data-inc="${p.id}" aria-label="Increase quantity">+</button><button class="rm" data-rm="${p.id}">Remove</button></div>
        </div><b>${money(p.price * i.qty)}</b></li>`; }).join("") + `</ul>
      <div class="sum"><div><span>Subtotal</span><b>${money(t.subtotal)}</b></div>
      <div><span>Delivery</span><b>${t.delivery ? money(t.delivery) : "Free"}</b></div>
      ${t.delivery ? `<p class="hint">Spend ${money(cfg.FREE_DELIVERY_OVER - t.subtotal)} more for free delivery.</p>` : ""}
      <div class="grand"><span>Total</span><b>${money(t.total)}</b></div></div>
      <a class="btn wide" href="#/checkout" data-close>Checkout</a>`;
  }

  const openCart = () => { $("#drawer").classList.add("open"); $("#scrim").classList.add("show"); $("#drawer").setAttribute("aria-hidden", "false"); };
  const closeCart = () => { $("#drawer").classList.remove("open"); $("#scrim").classList.remove("show"); $("#drawer").setAttribute("aria-hidden", "true"); };

  function add(id, n = 1) {
    const p = byId[id], l = cart.find(i => i.id === id), have = l ? l.qty : 0;
    if (!p || p.stock <= 0) { toast("Sorry, that item is out of stock."); return; }
    if (have + n > Math.min(20, p.stock)) { toast(`Only ${Math.min(20, p.stock)} available.`); return; }
    if (l) l.qty += n; else cart.push({ id, qty: n });
    saveCart(); toast(`Added to cart: ${p.name}`);
  }

  function home() {
    const ok = P.filter(p => p.stock > 0);
    const by = c => ok.filter(p => p.cat === c);
    const feat = ["pp005", "pp009", "pp017", "pp021", "pp014", "pp006", "pp022", "pp002"].map(i => byId[i]).filter(p => p && p.stock > 0).slice(0, 5);
    const cheap = ok.filter(p => p.price < 20).sort((a, b) => a.price - b.price).slice(0, 5);
    const last = ok.filter(p => p.stock <= 5).slice(0, 5);
    app.innerHTML = `
    <section class="banner"><div class="wrap">
      <div><h1>Summer outdoors, from $16</h1>
      <p>Shade, chairs, drink bottles and garden gear. Free delivery when you spend $${cfg.FREE_DELIVERY_OVER} or more.</p>
      <a class="btn" href="#/shop?cat=outdoor">Shop outdoor</a><a class="btn" href="#/shop?sort=low">Under $20</a></div>
    </div></section>
    <section class="wrap promos">
      <a class="promo p-dark" href="#/shop?cat=kitchen"><span>Kitchen</span><b>Everyday cookware and prep</b><i>Shop kitchen</i></a>
      <a class="promo p-light" href="#/shop?cat=kids"><span>Kids</span><b>Toys, blocks and pyjamas</b><i>Shop kids</i></a>
      <a class="promo p-line" href="#/shop?cat=tech"><span>Tech</span><b>Chargers, speakers, earbuds</b><i>Shop tech</i></a>
    </section>
    <section class="wrap"><div class="head"><h2>Shop by category</h2></div>
      <div class="catrow">${CATS.map(([k, v]) => `<a href="#/shop?cat=${k}">${icon(k)}${v}</a>`).join("")}</div></section>
    ${rail("Featured products", "#/shop", feat)}
    ${rail("Last few left", "#/shop", last)}
    ${rail("Under $20", "#/shop?sort=low", cheap)}
    ${rail("Kitchen", "#/shop?cat=kitchen", by("kitchen").slice(0, 5))}
    ${rail("Home", "#/shop?cat=home", by("home").slice(0, 5))}
    <section class="wrap"><div class="facts">
      <div><h3>Delivery</h3><p>Free over $${cfg.FREE_DELIVERY_OVER}, otherwise $${cfg.DELIVERY_FEE.toFixed(2)}.</p></div>
      <div><h3>Returns</h3><p>60 days with your receipt.</p></div>
      <div><h3>Payment</h3><p>Pay in Buckaroos with Spamia National Bank.</p></div></div></section>`;
  }

  function shop(params) {
    const cat = params.get("cat") || "", q = (params.get("q") || "").trim().toLowerCase(), sort = params.get("sort") || "";
    let list = P.filter(p => (!cat || p.cat === cat) && (!q || (p.name + " " + p.blurb).toLowerCase().includes(q)));
    if (sort === "low") list = list.filter(p => p.price < 20).sort((a, b) => a.price - b.price);
    if (sort === "price-asc") list.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") list.sort((a, b) => b.price - a.price);
    const title = q ? `Results for “${esc(q)}”` : cat ? catName(cat) : sort === "low" ? "Under $20" : "All products";
    app.innerHTML = `<section class="wrap"><div class="head"><h2>${title}<small>${list.length} products</small></h2>
      <label class="sort">Sort by <select id="sortSel">${[["", "Featured"], ["price-asc", "Price, low to high"], ["price-desc", "Price, high to low"]].map(([v, l]) => `<option value="${v}" ${v === (sort === "low" ? "price-asc" : sort) ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      ${list.length ? `<div class="grid">${list.map(card).join("")}</div>` : `<p class="empty">No products match your search.</p>`}</section>`;
    $("#sortSel").addEventListener("change", e => { const p = new URLSearchParams(params); e.target.value ? p.set("sort", e.target.value) : p.delete("sort"); location.hash = "#/shop?" + p; });
  }

  function product(id) {
    const p = byId[id];
    if (!p) return notFound();
    const more = P.filter(x => x.cat === p.cat && x.id !== p.id).slice(0, 4);
    app.innerHTML = `<section class="wrap pdp">
      ${ph(p)}
      <div>
        <a class="crumb" href="#/shop?cat=${p.cat}">${catName(p.cat)}</a>
        <h1>${esc(p.name)}</h1>
        <div class="price">${price(p.price)}</div>
        <p>${esc(p.blurb)}</p>
        ${stockNote(p)}
        <div class="buy"><button class="btn" data-add="${p.id}" ${p.stock <= 0 ? "disabled" : ""}>${p.stock <= 0 ? "Out of stock" : "Add to cart"}</button>${p.stock > 0 ? `<button class="btn ghost" data-buy="${p.id}">Buy now</button>` : ""}</div>
        <div class="spec"><div><span>Product code</span><b class="mono">${p.id.toUpperCase()}</b></div><div><span>In-store location</span><b>Aisle ${p.loc}</b></div><div><span>Delivery</span><b>Free over $${cfg.FREE_DELIVERY_OVER}</b></div><div><span>Returns</span><b>60 days</b></div></div>
      </div></section>
      <section class="wrap"><div class="head"><h2>More in ${catName(p.cat)}</h2></div><div class="grid">${more.map(card).join("")}</div></section>`;
  }

  function checkout() {
    if (!cart.length) { app.innerHTML = `<section class="wrap"><p class="empty">Your cart is empty. <a href="#/shop">Continue shopping</a></p></section>`; return; }
    const t = API.totals(cart, byId);
    app.innerHTML = `<section class="co">
      <form id="coForm" novalidate>
        <h1>Checkout</h1>
        <fieldset><legend>Delivery details</legend>
          <label>Full name<input name="name" autocomplete="name" required></label>
          <label>Email<input name="email" type="email" autocomplete="email" required></label>
          <label>Street address<input name="address" autocomplete="street-address" required></label>
          <div class="two"><label>Suburb<input name="suburb" autocomplete="address-level2" required></label><label>Postcode<input name="postcode" inputmode="numeric" maxlength="4" autocomplete="postal-code" required></label></div>
        </fieldset>
        <fieldset><legend>Payment</legend>
          <div class="snb">Pay with Spamia National Bank</div>
          <p class="hint" style="margin:0">${API.live ? `When you continue you'll be taken to the Spamia payment page to sign in and pay ${money(t.total)} (in Buckaroos). You'll come back here when it's done. Never enter your Spamia password on this site.` : "Demo mode: this site isn't connected to its server yet, so no payment is taken and the order is saved as a demo only."}</p>
        </fieldset>
        <p class="error" id="coErr" role="alert"></p>
        <button class="btn wide" id="payBtn">${API.live ? "Continue to Spamia · " : "Place demo order · "}${money(t.total)}</button>
      </form>
      <aside class="co-sum"><h2>Order summary</h2>
        <ul>${cart.map(i => `<li><span>${i.qty} × ${esc(byId[i.id].name)}</span><b>${money(byId[i.id].price * i.qty)}</b></li>`).join("")}</ul>
        <div><span>Delivery</span><b>${t.delivery ? money(t.delivery) : "Free"}</b></div>
        <div><span>Includes GST</span><b>${money(t.gst)}</b></div>
        <div class="grand"><span>Total</span><b>${money(t.total)}</b></div></aside></section>`;
    const f = $("#coForm");
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const err = $("#coErr"), btn = $("#payBtn"); err.textContent = "";
      const d = Object.fromEntries(new FormData(f));
      const customer = { name: d.name.trim(), email: d.email.trim(), address: d.address.trim(), suburb: d.suburb.trim(), postcode: d.postcode.trim() };
      if (!customer.name || !/^\S+@\S+\.\S+$/.test(customer.email) || !customer.address || !customer.suburb || !/^\d{4}$/.test(customer.postcode)) { err.textContent = "Please complete your delivery details (postcode is 4 digits)."; return; }
      btn.disabled = true; btn.textContent = "Connecting to Spamia National Bank…";
      try {
        const { order, payUrl } = await API.checkout({ items: cart.map(i => ({ id: i.id, qty: i.qty })), customer });
        if (payUrl) { cart = []; saveCart(); location.href = payUrl; return; }   // off to the bank's payment page
        cart = []; saveCart(); location.hash = "#/order/" + order.id;
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = (API.live ? "Continue to Spamia · " : "Place demo order · ") + money(t.total); }
    });
  }

  async function orderView(id) {
    const o = await API.order(id);
    if (!o) return notFound();
    const paid = o.status === "Paid";
    app.innerHTML = `<section class="done"><h1>${paid ? "Thanks for your order" : o.status === "Awaiting payment" ? "Waiting for payment" : o.status.indexOf("Demo") === 0 ? "Demo order saved" : "Payment not completed"}</h1>
      <p>Order <b class="mono">${esc(o.id)}</b> ${paid ? "is paid and confirmed." : o.status === "Awaiting payment" ? "is waiting for payment. If you already paid, refresh this page in a moment." : o.status.indexOf("Demo") === 0 ? "was saved as a demo. No payment was taken." : "was not paid."}</p>
      <div class="receipt"><ul>${o.items.map(i => `<li><span>${i.qty} × ${esc(i.name)}</span><b>${money(i.price * i.qty)}</b></li>`).join("")}</ul>
      <div><span>Delivery</span><b>${o.totals.delivery ? money(o.totals.delivery) : "Free"}</b></div>
      <div class="grand"><span>${paid ? "Total paid" : "Total"}</span><b>${money(o.totals.total)}</b></div>
      ${o.payment && o.payment.gateway === "spamia" ? `<p class="hint">Spamia National Bank · ${esc(o.payment.amount)} Buckaroos${o.payment.paymentId ? ` · payment <span class="mono">${esc(o.payment.paymentId)}</span>` : ""}</p>` : ""}</div>
      <a class="btn" href="#/shop">Continue shopping</a></section>`;
  }

  function orders() {
    const list = API.orders();
    app.innerHTML = `<section class="wrap narrow"><div class="head"><h2>My orders</h2></div>` + (list.length ?
      `<div class="olist">${list.map(o => `<a href="#/order/${esc(o.id)}"><b class="mono">${esc(o.id)}</b><span>${new Date(o.createdAt).toLocaleDateString("en-AU")}</span><span>${o.items.reduce((s, i) => s + i.qty, 0)} items</span><b>${money(o.totals.total)}</b></a>`).join("")}</div>`
      : `<p class="empty">No orders on this device yet.</p>`) + `</section>`;
  }

  function info(k) {
    const t = {
      delivery: ["Delivery", `Standard delivery is $${cfg.DELIVERY_FEE.toFixed(2)}, free on orders over $${cfg.FREE_DELIVERY_OVER}. Click &amp; collect orders are usually ready in about 2 hours.`],
      returns: ["Returns", "Return items within 60 days with your receipt for a refund to your original payment method."]
    }[k] || ["Help", ""];
    app.innerHTML = `<section class="wrap narrow"><h1>${t[0]}</h1><p>${t[1]}</p></section>`;
  }

  const notFound = () => app.innerHTML = `<section class="wrap"><h1>Page not found</h1><p><a href="#/shop">Browse all products</a></p></section>`;

  function route() {
    const [path, qs] = (location.hash.slice(1) || "/").split("?");
    const parts = path.split("/").filter(Boolean);
    closeCart();
    document.querySelectorAll("#catNav a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + (location.hash.slice(1) || "/")));
    if (!parts.length) home();
    else if (parts[0] === "shop") shop(new URLSearchParams(qs || ""));
    else if (parts[0] === "product") product(parts[1]);
    else if (parts[0] === "checkout") checkout();
    else if (parts[0] === "order") orderView(parts[1]);
    else if (parts[0] === "orders") orders();
    else if (parts[0] === "info") info(parts[1]);
    else notFound();
    window.scrollTo(0, 0);
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-add],[data-buy],[data-inc],[data-dec],[data-rm],[data-close]");
    if (!t) return;
    const line = id => cart.find(i => i.id === id);
    if (t.dataset.add) add(t.dataset.add);
    else if (t.dataset.buy) { add(t.dataset.buy); location.hash = "#/checkout"; }
    else if (t.dataset.inc) { const l = line(t.dataset.inc); const cap = Math.min(20, byId[l.id].stock); if (l.qty >= cap) toast(`Only ${cap} available.`); else { l.qty++; saveCart(); } }
    else if (t.dataset.dec) { const l = line(t.dataset.dec); l.qty--; if (l.qty < 1) cart = cart.filter(i => i !== l); saveCart(); }
    else if (t.dataset.rm) { cart = cart.filter(i => i.id !== t.dataset.rm); saveCart(); }
    else if (t.hasAttribute("data-close")) closeCart();
  });
  $("#cartBtn").addEventListener("click", openCart);
  $("#closeCart").addEventListener("click", closeCart);
  $("#scrim").addEventListener("click", closeCart);
  document.addEventListener("keydown", e => e.key === "Escape" && closeCart());
  $("#searchForm").addEventListener("submit", e => { e.preventDefault(); const q = $("#q").value.trim(); location.hash = "#/shop" + (q ? "?q=" + encodeURIComponent(q) : ""); });
  window.addEventListener("hashchange", route);

  API.products().then(list => {
    P = list; byId = Object.fromEntries(P.map(p => [p.id, p]));
    cart = cart.filter(i => byId[i.id] && byId[i.id].stock > 0).map(i => ({ ...i, qty: Math.min(i.qty, byId[i.id].stock, 20) }));
    renderNav(); renderCartBits(); route();
  }).catch(() => { app.innerHTML = `<section class="wrap"><p class="empty">Couldn't load products. Please refresh.</p></section>`; });
})();
