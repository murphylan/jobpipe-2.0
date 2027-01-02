import { dataRoot } from "../../../lib/data-root";
import { readGoals } from "../../../lib/goals";

export const dynamic = "force-dynamic";

export function GET() {
  try { return Response.json(readGoals(dataRoot()), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "goals file is invalid; original file preserved" }, { status: 500, headers: { "Cache-Control": "no-store" } }); }
}
