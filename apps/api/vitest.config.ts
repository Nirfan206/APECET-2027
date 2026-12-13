import { defineConfig } from "vitest/config";
// Unit tests only (no database, no network).
export default defineConfig({ test: { environment: "node", include: ["tests/unit/**/*.test.ts", "tests/smoke.test.ts"] } });
