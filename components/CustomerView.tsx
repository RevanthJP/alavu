"use client";
import { useEffect, useState } from "react";
import type { Repo } from "@/lib/repo";
import { displayDate } from "@/lib/dates";
import { fmtInches, readyMessage, waLink } from "@/lib/whatsapp";
import { BLOUSE_FIELDS, Customer, FIELD_LABELS, FitNote, MeasurementSet, Order } from "@/lib/types";
import { L, TopBar } from "./ui";
import { StatusPill } from "./screens";

/** Customer page: past measurements, orders and fit notes; start a new order from here. */
export default function CustomerView({ repo, id, onBack, onChange, onSameOrder, onRemeasure }: {
  repo: Repo;
  id: string;
  onBack: () => void;
  onChange: () => void;
  onSameOrder: () => void;
  onRemeasure: () => void;
}) {
  const [c, setC] = useState<Customer>();
  const [sets, setSets] = useState<MeasurementSet[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notes, setNotes] = useState<FitNote[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    (async () => {
      setC(await repo.getCustomer(id));
      setSets(await repo.measurements(id));
      setOrders(await repo.orders(id));
      setNotes(await repo.fitNotes(id));
    })();
  }, [repo, id, tick]);

  if (!c) return <p>…</p>;
  const latest = sets[0];

  async function setStatus(o: Order, status: Order["status"]) {
    await repo.saveOrder({ ...o, status, synced: false });
    setTick((t) => t + 1);
    onChange();
  }

  return (
    <>
      <TopBar title={<L ta={c.name} en="Customer" />} onBack={onBack} />
      <p className="muted" style={{ marginBottom: 14 }}>
        {c.phone ?? "No phone"} · WhatsApp {c.whatsappConsent ? "✓" : "✗"}
      </p>

      <div className="stack">
        {latest && (
          <button className="btn primary block" style={{ minHeight: 80 }} onClick={onSameOrder}>
            <L ta="புதிய ஆர்டர், அதே அளவு" en="New order, same measurements" />
          </button>
        )}
        <button className={`btn block ${latest ? "" : "primary"}`} style={{ minHeight: 64 }} onClick={onRemeasure}>
          <L ta={latest ? "மீண்டும் அளவு எடு" : "அளவு எடு"} en={latest ? "Re-measure" : "Measure"} />
        </button>
      </div>

      {notes.length > 0 && (
        <>
          <h2 className="section-title"><L ta="பொருத்தக் குறிப்பு" en="Fit notes" /></h2>
          <div className="card" style={{ padding: "4px 14px" }}>
            <ul className="list">
              {notes.map((n) => (
                <li key={n.id} style={{ padding: "12px 0" }}>
                  <b>{n.fabric ? `${n.fabric} ` : ""}{n.garment}: {n.adjustment}</b>
                  <br />
                  <span className="muted">{displayDate(n.date.slice(0, 10))}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <h2 className="section-title"><L ta="அளவுகள்" en="Measurements" /></h2>
      {sets.length === 0 && <p className="empty">இன்னும் அளவு இல்லை · None yet</p>}
      <div className="stack">
        {sets.map((s, i) => (
          <details key={s.id} open={i === 0} className="card">
            <summary style={{ cursor: "pointer", minHeight: 32 }}>
              <b>{s.garment} · {displayDate(s.date.slice(0, 10))}</b> <span className="muted">v{s.version}{i === 0 ? " · latest" : ""}</span>
            </summary>
            <div className="summary"><dl>
              {BLOUSE_FIELDS.filter((f) => s.fields[f] !== undefined && s.fields[f] !== "").map((f) => (
                <span key={f} style={{ display: "contents" }}>
                  <dt><L ta={FIELD_LABELS[f].ta} en={FIELD_LABELS[f].en} /></dt>
                  <dd>{fmtInches(s.fields[f]!)}</dd>
                </span>
              ))}
            </dl></div>
          </details>
        ))}
      </div>

      <h2 className="section-title"><L ta="ஆர்டர்கள்" en="Orders" /></h2>
      {orders.length === 0 && <p className="empty">ஆர்டர் இல்லை · No orders</p>}
      <div className="stack">
        {orders.map((o) => (
          <div key={o.id} className="card stack">
            <div className="row between">
              <span><b>{o.garment}</b> · {displayDate(o.deliveryDate)}</span>
              <StatusPill s={o.status} />
            </div>
            <span className="muted">₹{o.total} · advance ₹{o.advance} · balance ₹{o.balance}</span>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {o.status === "pending" && <button className="btn" onClick={() => setStatus(o, "ready")}><L ta="தயார்" en="Mark ready" /></button>}
              {o.status !== "delivered" && <button className="btn" onClick={() => setStatus(o, "delivered")}><L ta="கொடுத்தாச்சு" en="Delivered" /></button>}
              {o.status === "ready" && c.whatsappConsent && c.phone && (
                <a className="btn go" href={waLink(c.phone, readyMessage(o))} target="_blank" rel="noreferrer"><L ta="WhatsApp" en="Tell her it's ready" /></a>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
