import { defineConfig } from "vitest/config";
// Integration tests run against a THROWAWAY local PostgreSQL + PostgREST stack (see tests/harness/globalSetup.ts). Never the live Supabase project.
export default defineConfig({ test: { environment: "node", include: ["tests/integration/**/*.test.ts"], globalSetup: ["tests/harness/globalSetup.ts"], testTimeout: 30000, hookTimeout: 120000 } });
