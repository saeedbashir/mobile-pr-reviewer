import { defineConfig } from "vitest/config";

// Only this project's own tests. eval/realworld/cache holds other projects'
// code, and their test files must never run here.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
