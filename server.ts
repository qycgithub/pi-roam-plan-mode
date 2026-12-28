// The mode kind on the server: its `active` flag, a value per thing the base stores, and the approval request's type
// served to the things layer (its card and Inbox row).

import { bool, defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, thingServer } from "@earendil-works/pi-roam/v1/server";
import { ModeKind, PlanApproval } from "./contract.ts";
import { planModePlugin } from "./plugin.ts";

/** A mode's `active`: true until turned off (making one is turning it on). */
const Active = planModePlugin.thingValue(ModeKind, "active", { version: 1, schema: bool(), empty: true });

export default defineFacet((host, self) => {
	serveRequestTypes(self, [PlanApproval]);
	thingServer(host, ModeKind, {
		values: [Active],
		implement: ({ thing, self }) => {
			const active = Active.at(self, thing);
			return {
				active: () => active.value,
				setActive: ({ active: on }, ctx) => active.update(() => on, ctx),
			};
		},
	});
});
