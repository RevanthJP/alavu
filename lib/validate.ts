import { z } from "zod";
import { NUMERIC_FIELDS, NumericField, TEXT_FIELDS } from "./types";

/** Realistic ranges in inches. Only chest (20-60) came from the spec; the rest are assumptions. */
export const RANGES: Record<NumericField, [number, number]> = {
  length: [10, 26],
  chest: [20, 60],
  waist: [18, 60],
  shoulder: [10, 20],
  sleeveLength: [2, 25],
  sleeveRound: [6, 24],
  armhole: [10, 26],
  frontNeck: [3, 14],
  backNeck: [3, 16],
};

export function roundQuarter(v: number): number {
  return Math.round(v * 4) / 4;
}

export function inRange(field: NumericField, v: number): boolean {
  const [lo, hi] = RANGES[field];
  return v >= lo && v <= hi;
}

export function validMoney(v: number): boolean {
  return Number.isFinite(v) && v >= 0 && v <= 200000;
}

/** Shape the LLM may propose. The app re-validates every value before using it. */
export const ProposalSchema = z.object({
  fields: z
    .array(
      z.object({
        field: z.enum([...NUMERIC_FIELDS, ...TEXT_FIELDS] as [string, ...string[]]),
        value: z.union([z.number(), z.string()]),
        confident: z.boolean(),
      }),
    )
    .default([]),
  deliveryDate: z.string().nullable().default(null),
  advance: z.number().nullable().default(null),
  total: z.number().nullable().default(null),
  command: z.enum(["none", "save", "cancel", "yes", "no", "undo", "skip", "same"]).default("none"),
  unclear: z.boolean().default(false),
});
export type Proposal = z.infer<typeof ProposalSchema>;
