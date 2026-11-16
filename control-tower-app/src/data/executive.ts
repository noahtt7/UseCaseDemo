import raw from "./executiveSummary.json";
import type { ExecutiveSummary } from "../executive/types";

// Reads the JSON exported from the gold layer (python scripts/export_dashboard_json.py).
// The short delay makes loading states real. Later you can replace the body with a fetch() to an API
// and nothing in the components has to change.
export async function getExecutiveSummary(): Promise<ExecutiveSummary> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  return raw as unknown as ExecutiveSummary;
}
