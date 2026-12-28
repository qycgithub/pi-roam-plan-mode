// The mode kind on the server: its `active` flag, a value per thing the base stores, and the approval request's type
// served to the things layer (its card and Inbox row).

import { arr, bool, defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, thingServer } from "@earendil-works/pi-roam/v1/server";
import { DefaultsKind, ModeKind, PlanApproval, PlanQuestion, ReviewEntry } from "./contract.ts";
import { planModePlugin } from "./plugin.ts";

/** A mode's `active`: true until turned off (making one is turning it on). */
const Active = planModePlugin.thingValue(ModeKind, "active", { version: 1, schema: bool(), empty: true });

/** A mode's review history: one entry per submitted plan's settled review, oldest first. */
const History = planModePlugin.thingValue(ModeKind, "history", { version: 1, empty: [], schema: arr(ReviewEntry) });

/** A defaults' `defaultOn`: true until turned off (making one at a place is turning it on there). */
const DefaultOn = planModePlugin.thingValue(DefaultsKind, "default-on", { version: 1, schema: bool(), empty: true });

export default defineFacet((host, self) => {
	serveRequestTypes(self, [PlanApproval, PlanQuestion]);
	thingServer(host, ModeKind, {
		values: [Active, History],
		implement: ({ thing, self }) => {
			const active = Active.at(self, thing);
			const history = History.at(self, thing);
			return {
				active: () => active.value,
				history: () => history.value,
				setActive: ({ active: on }, ctx) => active.update(() => on, ctx),
				record: ({ title, revision, decision }, ctx) =>
					history.update((entries) => [...entries, { title, revision, decision, at: Date.now() }].slice(-50), ctx),
			};
		},
	});
	thingServer(host, DefaultsKind, {
		values: [DefaultOn],
		implement: ({ thing, self }) => {
			const defaultOn = DefaultOn.at(self, thing);
			return {
				defaultOn: () => defaultOn.value,
				setDefaultOn: ({ on }, ctx) => defaultOn.update(() => on, ctx),
			};
		},
	});
});
