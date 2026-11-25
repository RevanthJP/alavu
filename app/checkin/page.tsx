"use client";
import { useEffect, useState } from "react";

export default function CheckIn() {
  const [shop, setShop] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"form" | "sending" | "done" | "error">("form");
  const [error, setError] = useState("");

  useEffect(() => setShop(new URLSearchParams(location.search).get("shop") ?? ""), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const r = await fetch("/api/checkin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shop, name, phone, consent }),
    }).catch(() => null);
    if (r?.ok) setState("done");
    else {
      setError((await r?.json().catch(() => null))?.error ?? "Network problem. Please try again.");
      setState("error");
    }
  }

  if (!shop) return <main className="wrap"><h1>Alavu</h1><p>Please scan the QR code at the shop.</p></main>;
  if (state === "done")
    return (
      <main className="wrap">
        <h1>நன்றி! Thank you, {name}</h1>
        <p>The tailor has your details. You can close this page.</p>
      </main>
    );
  return (
    <main className="wrap">
      <h1>Check in · வருகை</h1>
      <form onSubmit={submit}>
        <label className="field">
          Name · பெயர்
          <input type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="field">
          Phone number · கைபேசி எண்
          <input type="tel" required inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} autoComplete="tel-national" />
        </label>
        <label className="field row">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 28, height: 28 }} />
          <span>Send my order details on WhatsApp · WhatsApp-இல் அனுப்பவும்</span>
        </label>
        {state === "error" && <p style={{ color: "var(--danger)" }}>{error}</p>}
        <button className="btn primary" style={{ width: "100%" }} disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : "Check in"}
        </button>
      </form>
    </main>
  );
}
