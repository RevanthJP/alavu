import { displayDate } from "./dates";
import { BLOUSE_FIELDS, Customer, FIELD_LABELS, FieldKey, MeasurementValues, NUMERIC_FIELDS, Order } from "./types";

export function waLink(phone: string, text: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10) digits = "91" + digits;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function fmtInches(v: number | string): string {
  if (typeof v === "string") return v;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "");
}

export function measurementLines(fields: MeasurementValues): string[] {
  return BLOUSE_FIELDS
    .filter((k) => fields[k] !== undefined && fields[k] !== "")
    .map((k) => {
      const v = fields[k]!;
      const isNum = (NUMERIC_FIELDS as readonly string[]).includes(k);
      return `${FIELD_LABELS[k].en}: ${fmtInches(v)}${isNum ? '"' : ""}`;
    });
}

export function orderMessage(c: Customer, o: Order, fields: MeasurementValues): string {
  return [
    `Hi ${c.name}, your ${o.garment} order:`,
    ...measurementLines(fields),
    `Delivery: ${displayDate(o.deliveryDate)}`,
    `Advance: Rs ${o.advance}`,
    `Balance: Rs ${o.balance}`,
  ].join("\n");
}

export function readyMessage(o: Order): string {
  return `Your ${o.garment} is ready. Balance Rs ${o.balance}.`;
}
