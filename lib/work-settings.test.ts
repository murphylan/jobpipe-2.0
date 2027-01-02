import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readWorkSettings } from "./work-settings";
describe("0015", () => { it("default off", () => { const b = mkdtempSync(path.join(tmpdir(), "jp-")); mkdirSync(path.join(b, "data")); expect(readWorkSettings(b).enabled).toBe(false); }); });
