import { NextRequest, NextResponse } from "next/server";
import { addCheckin, consumeCheckin, listCheckins } from "@/lib/checkinStore";

const SHOP = /^[a-z0-9-]{16,64}$/;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const shop = String(body?.shop ?? "");
  const name = String(body?.name ?? "").trim().slice(0, 60);
  const phone = String(body?.phone ?? "").replace(/\D/g, "").slice(-10);
  if (!SHOP.test(shop) || !name || phone.length !== 10)
    return NextResponse.json({ error: "Name and a 10-digit phone number are needed." }, { status: 400 });
  try {
    await addCheckin(shop, name, phone, body?.consent === true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const shop = req.nextUrl.searchParams.get("shop") ?? "";
  if (!SHOP.test(shop)) return NextResponse.json({ error: "bad shop" }, { status: 400 });
  try {
    return NextResponse.json({ checkins: await listCheckins(shop) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const shop = req.nextUrl.searchParams.get("shop") ?? "";
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!SHOP.test(shop) || !id) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await consumeCheckin(shop, id);
  return NextResponse.json({ ok: true });
}
