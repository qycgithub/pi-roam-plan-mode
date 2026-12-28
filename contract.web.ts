// The plugin's page-only declarations: the side entry's token (its piece holds a request's id, so `useSessionSide()`
// opens the plan's full text beside the transcript and the entry reads the request itself).

import { plugin } from "@earendil-works/pi-roam/v1/web";
import { planModePlugin } from "./plugin.ts";

/** The page side of the plugin's names. */
export const planModeWeb = plugin(planModePlugin.name);

/** The side entry showing one request's plan in full (`useSessionSide().open(PlanDocSide, requestId)`). */
export const PlanDocSide = planModeWeb.sidePart<string>("plan-doc");
