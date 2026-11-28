import { defineConfig } from "vitest/config";
import path from "path";
// Next keeps JSX as-is ("preserve"); tests compile it with React's automatic runtime.
export default defineConfig({ resolve: { alias: { "@": path.resolve(import.meta.dirname) } }, oxc: { jsx: { runtime: "automatic" } }, test: { include: ["tests/**/*.test.ts"] } });
