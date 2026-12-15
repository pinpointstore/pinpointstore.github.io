window.Spamia = (() => {
  const luhn = (num) => {
    let sum = 0, alt = false;
    for (let i = num.length - 1; i >= 0; i--) {
      let n = +num[i];
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return num.length >= 13 && sum % 10 === 0;
  };

  function validate(card) {
    const num = String(card.number || "").replace(/\s+/g, "");
    if (!/^\d{13,19}$/.test(num) || !luhn(num)) return "That card number doesn't look right.";
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(card.expiry || "");
    if (!m || +m[1] < 1 || +m[1] > 12) return "Expiry should look like MM/YY.";
    const end = new Date(2000 + +m[2], +m[1], 1);
    if (end <= new Date()) return "That card has expired.";
    if (!/^\d{3,4}$/.test(card.cvc || "")) return "Enter the 3 or 4 digit security code.";
    if (!(card.name || "").trim()) return "Enter the name on the card.";
    return null;
  }

  async function sandboxCharge(card, amountCents, reference) {
    await new Promise(r => setTimeout(r, 1100));
    const num = card.number.replace(/\s+/g, "");
    if (num.endsWith("0002")) throw new Error("Spamia National Bank declined this card.");
    return {
      gateway: "spamia-sandbox",
      transactionId: "SNB-" + Math.random().toString(36).slice(2, 10).toUpperCase(),
      last4: num.slice(-4),
      amountCents, reference, status: "approved"
    };
  }

  return { validate, sandboxCharge };
})();
