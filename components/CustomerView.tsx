"use client";
import { useEffect, useState } from "react";
import type { Repo } from "@/lib/repo";
import { displayDate } from "@/lib/dates";
import { fmtInches } from "@/lib/whatsapp";
import { BLOUSE_FIELDS, Customer, FIELD_LABELS, FitNote, MeasurementSet, Order } from "@/lib/types";
import { fmtPhone, Icon, L, TopBar } from "./ui";
import { StatusPill } from "./screens";

/** Customer page: past measurements, orders and fit notes; a new order starts from here. */
export default function CustomerView({ repo, id, refresh, status, onBack, onOrder, onFitNote, onSameOrder, onRemeasure }: {
  repo: Repo;
  id: string;
  refresh: number;
  status: React.ReactNode;
  onBack: () => void;
  onOrder: (o: Order, c: Customer) => void;
  onFitNote: (c: Customer) => void;
  onSameOrder: () => void;
  onRemeasure: () => void;
}) {
  const [c, setC] = useState<Customer>();
  const [sets, setSets] = useState<MeasurementSet[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notes, setNotes] = useState<FitNote[]>([]);

  useEffect(() => {
    (async () => {
      setC(await repo.getCustomer(id));
      setSets(await repo.measurements(id));
      setOrders(await repo.orders(id));
      setNotes(await repo.fitNotes(id));
    })();
  }, [repo, id, refresh]);

  if (!c) return null;
  const latest = sets[0];

  return (
    <>
      <TopBar title={<span className="lbl"><span className="ta">{c.name}</span><span className="en">{c.phone ? fmtPhone(c.phone) : ""}</span></span>} onBack={onBack} status={status} />
      <p className="quiet small">
        WhatsApp: {c.whatsappConsent ? <><span className="inline-ico">{Icon.tick(16)}</span><L ta="ஒப்புதல் உண்டு" en="Agreed" /></> : <L ta="இல்லை" en="Not agreed" />}
      </p>

      <button className="btn primary block" style={{ marginTop: 16 }} onClick={latest ? onSameOrder : onRemeasure}>
        {latest ? <L ta="புதிய ஆர்டர், அதே அளவு" en="New order, same measurements" /> : <L ta="அளவு எடு" en="Measure" />}
      </button>
      <div className="row center" style={{ marginTop: 6, flexWrap: "wrap" }}>
        {latest && <button className="textbtn" onClick={onRemeasure}><L ta="மீண்டும் அளவு எடு" en="Re-measure" /></button>}
        <button className="textbtn" onClick={() => onFitNote(c)}>{Icon.note()} <L ta="பொருத்தக் குறிப்பு சேர்" en="Add fit note" /></button>
      </div>

      {notes.length > 0 && (
        <section className="section">
          <h2 className="label"><L ta="பொருத்தக் குறிப்புகள்" en="Fit notes" /></h2>
          <ul className="list">
            {notes.map((n) => (
              <li key={n.id} className="plainitem">
                <span className="big">{n.adjustment}</span>
                <span className="quiet small block">{n.fabric ? `${n.fabric} ` : ""}{n.garment} · {displayDate(n.date.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section">
        <h2 className="label"><L ta="ஆர்டர்கள்" en="Orders" /></h2>
        {orders.length === 0 ? (
          <p className="quiet"><L ta="ஆர்டர் இல்லை" en="No orders yet" /></p>
        ) : (
          <ul className="list">
            {orders.map((o) => (
              <li key={o.id}>
                <button className="item" onClick={() => onOrder(o, c)}>
                  <span>
                    <span className="big">{o.garment}{o.fabric ? ` · ${o.fabric}` : ""}</span>
                    <span className="quiet small block">{displayDate(o.deliveryDate)} · ₹{o.total} · <L ta={`மீதி ₹${o.balance}`} en={`balance ₹${o.balance}`} /></span>
                  </span>
                  <StatusPill s={o.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section">
        <h2 className="label"><L ta="அளவுகள்" en="Measurements" /></h2>
        {sets.length === 0 && <p className="quiet"><L ta="இன்னும் அளவு இல்லை" en="None yet" /></p>}
        {sets.map((s, i) => (
          <details key={s.id} open={i === 0} className="history">
            <summary>
              <b>{displayDate(s.date.slice(0, 10))}</b> <span className="quiet small">v{s.version}{i === 0 ? " · latest" : ""}</span>
            </summary>
            <dl className="summary">
              {BLOUSE_FIELDS.filter((f) => s.fields[f] !== undefined && s.fields[f] !== "").map((f) => (
                <div key={f} className="drow">
                  <dt><L ta={FIELD_LABELS[f].ta} en={FIELD_LABELS[f].en} /></dt>
                  <dd>{fmtInches(s.fields[f]!)}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </section>
    </>
  );
}
