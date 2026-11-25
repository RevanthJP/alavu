import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }];
}
export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const s = (await params).size === "512" ? 512 : 192;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#8a2d4b", color: "#fff", fontSize: s * 0.42, fontWeight: 800 }}>
        அ
      </div>
    ),
    { width: s, height: s },
  );
}
