export const NUMERIC_FIELDS = [
  "length",
  "chest",
  "waist",
  "shoulder",
  "sleeveLength",
  "sleeveRound",
  "armhole",
  "frontNeck",
  "backNeck",
] as const;
export const TEXT_FIELDS = ["neckStyle", "sleeveStyle", "fabric", "fit", "notes"] as const;

export type NumericField = (typeof NUMERIC_FIELDS)[number];
export type TextField = (typeof TEXT_FIELDS)[number];

/** Must be filled before an order can be saved; "vidunga" does not skip these. */
export const CORE_FIELDS: readonly NumericField[] = ["chest", "waist", "shoulder", "length", "sleeveLength"];
export const isCore = (f: string) => (CORE_FIELDS as readonly string[]).includes(f);
export type FieldKey = NumericField | TextField;
export type MoneyField = "advance" | "total";
export type Target = NumericField | MoneyField;

/** Blouse default fields in display order (prompt's 12 + neck/sleeve style used in its own example). */
export const BLOUSE_FIELDS: FieldKey[] = [
  "length",
  "chest",
  "waist",
  "shoulder",
  "sleeveLength",
  "sleeveRound",
  "armhole",
  "frontNeck",
  "backNeck",
  "neckStyle",
  "sleeveStyle",
  "fabric",
  "fit",
  "notes",
];

export const FIELD_LABELS: Record<FieldKey, { en: string; ta: string }> = {
  length: { en: "Length", ta: "நீளம்" },
  chest: { en: "Chest", ta: "மார்பு" },
  waist: { en: "Waist", ta: "இடுப்பு" },
  shoulder: { en: "Shoulder", ta: "தோள்" },
  sleeveLength: { en: "Sleeve length", ta: "கை நீளம்" },
  sleeveRound: { en: "Sleeve round", ta: "கை சுற்று" },
  armhole: { en: "Armhole", ta: "அக்குள்" },
  frontNeck: { en: "Front neck depth", ta: "முன் கழுத்து" },
  backNeck: { en: "Back neck depth", ta: "பின் கழுத்து" },
  neckStyle: { en: "Neck", ta: "கழுத்து வகை" },
  sleeveStyle: { en: "Sleeve style", ta: "கை வகை" },
  fabric: { en: "Fabric", ta: "துணி" },
  fit: { en: "Fit", ta: "பொருத்தம்" },
  notes: { en: "Notes", ta: "குறிப்பு" },
};

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  whatsappConsent: boolean;
  createdAt: string;
}

export type MeasurementValues = Partial<Record<FieldKey, number | string>>;

export interface MeasurementSet {
  id: string;
  customerId: string;
  garment: string;
  fields: MeasurementValues;
  date: string;
  version: number;
  previousId?: string;
}

export type OrderStatus = "pending" | "ready" | "delivered";

export interface Order {
  id: string;
  customerId: string;
  garment: string;
  measurementSetId: string;
  fabric?: string;
  fit?: string;
  deliveryDate: string; // YYYY-MM-DD
  total: number;
  advance: number;
  balance: number;
  status: OrderStatus;
  createdAt: string;
  synced: boolean;
}

export interface FitNote {
  id: string;
  customerId: string;
  garment: string;
  fabric?: string;
  orderId?: string;
  adjustment: string;
  date: string;
}

/** A new customer as the tailor typed them on the Customer screen. */
export interface NewCustomer {
  name: string;
  phone: string;
  /** The tailor asked "WhatsApp-la anuppalama?" and ticked the box. */
  consent: boolean;
}

/** What one undo step restores. */
export interface Snapshot {
  fields: Session["fields"];
  order: Session["order"];
  skipped?: NumericField[];
  lastField?: NumericField;
}

export interface FieldEntry {
  value: number | string;
  status: "ok" | "check";
  /** Alternatives when the number was ambiguous, e.g. [34, 44]. */
  options?: number[];
  /** Out-of-range value whose tenth is in range (140 -> 14): offered, used on a yes. */
  suggest?: number;
}

export type Awaiting =
  | { k: "name" }
  | { k: "phone" }
  | { k: "field"; field: NumericField }
  | { k: "unknownField"; value: number }
  | { k: "missing"; what: "deliveryDate" | "total" | "measurements" }
  | { k: "confirmSave" }
  | { k: "confirmCancel" }
  | { k: "whichCustomer"; name: string; candidateIds: string[] };

export interface LogLine {
  kind: "heard" | "said" | "note" | "ignored" | "draft";
  text: string;
  /** For kind "draft": the draft after this utterance, as [field, value] rows. */
  rows?: [string, string][];
}

export interface Session {
  id: string;
  mode: "live" | "practice";
  customerId?: string;
  customerName?: string;
  /** New customer's phone, typed on the number pad. The customer record is created on save. */
  customerPhone?: string;
  /** WhatsApp consent ticked on the Customer screen (applied to the customer record on save). */
  customerConsent?: boolean;
  /** The tailor tapped the garment (Garment screen). */
  garmentChosen?: boolean;
  /** Which screen of the order this is on after the customer and garment: measure -> details -> review. */
  stage?: "measure" | "details" | "review";
  garment: string;
  fields: Partial<Record<FieldKey, FieldEntry>>;
  order: { deliveryDate?: string; total?: number; advance?: number };
  awaiting?: Awaiting;
  saveRequested?: boolean;
  /** Flagged values ("field=value") already asked about once at save; asked again they are left blank. */
  flagAskedAtSave?: string[];
  /** Fields the tailor skipped ("vidunga", or left blank at save). Saved blank: never filled from old measurements. */
  skipped?: NumericField[];
  /** This customer's last saved values for this garment, shown as "Last time: 14" suggestions. */
  previous?: MeasurementValues;
  /** The last measurement field given a value in this session; a lone "arai" adds to it. */
  lastField?: NumericField;
  fitHint?: string;
  /** Fit notes from earlier trials that match this garment (and fabric, once known). */
  fitNotes?: string[];
  /** Undo history, newest last ("thappu" or the Undo button). */
  undo?: Snapshot[];
  log: LogLine[];
  startedAt: string;
  updatedAt: string;
}
