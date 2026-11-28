import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // The Docker image builds a self-contained server (NEXT_OUTPUT=standalone); local `npm start` is unchanged.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
};
export default nextConfig;
