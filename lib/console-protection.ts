import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { atomicCreateFileSync } from "./engine/storage.ts";

import { checkConsoleOrigin } from "./console-origin.ts";
export { checkConsoleOrigin } from "./console-origin.ts";

export function getConsoleToken(baseDir: string): string {
  if (process.env.CONSOLE_TOKEN) return process.env.CONSOLE_TOKEN;
  const file = path.join(baseDir, "data/.console-token");
  if (!existsSync(file)) atomicCreateFileSync(file, randomBytes(32).toString("hex"));
  const token = readFileSync(file, "utf8").trim();
  if (!token) throw new Error("console token is empty");
  return token;
}
export function validConsoleToken(actual: string | null, expected: string): boolean {
  const a = Buffer.from(actual ?? ""), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Shared gate for user decisions and other console writes. No business IO before authorization. */
export function consoleWriteDenied(req: Request, base: string): Response | null {
  const check = checkConsoleOrigin(req);
  if (!check.ok) return Response.json({error:check.reason},{status:403});
  try { if (!validConsoleToken(req.headers.get("x-console-token"),getConsoleToken(base))) return Response.json({error:"forbidden-token"},{status:403}); }
  catch { return Response.json({error:"console-token-unavailable"},{status:503}); }
  return null;
}
