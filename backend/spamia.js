// Spamia National Bank client (server side). Matches the bank's merchant API:
//   POST {SPAMIA_API}/api/v1/payments   -> { id, status, amount, payUrl, ... }
//   GET  {SPAMIA_API}/api/v1/payments/:id
// SPAMIA_KEY is your business secret key (sk_...). It stays on this server only.
const API = (process.env.SPAMIA_API || "http://localhost:3000").replace(/\/+$/, "");
const KEY = process.env.SPAMIA_KEY || "";
const configured = !!KEY;

async function bank(path, options = {}) {
  if (!configured) throw Object.assign(new Error("Payments are not set up yet (SPAMIA_KEY is missing)."), { status: 503 });
  let r;
  try {
    r = await fetch(API + "/api/v1" + path, { ...options, headers: { Authorization: "Bearer " + KEY, "Content-Type": "application/json" } });
  } catch { throw Object.assign(new Error("Can't reach Spamia National Bank right now."), { status: 502 }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || "Spamia National Bank refused the request."), { status: 502 });
  return data;
}

const createPayment = ({ amount, description, reference, returnUrl, cancelUrl }) =>
  bank("/payments", { method: "POST", body: JSON.stringify({ amount, description, reference, returnUrl, cancelUrl }) });
const getPayment = id => bank("/payments/" + encodeURIComponent(id));

module.exports = { createPayment, getPayment, configured, API };
