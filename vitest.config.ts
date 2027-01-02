import { defineConfig } from "vitest/config";
export default defineConfig({ oxc: { jsx: { runtime: "automatic" } }, test: { include: process.env.JOBPIPE_WEB_ACCEPTANCE ? ["lib/engine/cross-platform-web.acceptance.ts"] : ["lib/**/*.test.ts"] } });
