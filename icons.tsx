// The plugin's own icon: an open padlock in the platform's icon style (stroke, currentColor), the composer
// button's off state (the on state is the platform's LockIcon).

import type { SVGProps } from "react";

/** An open padlock, drawn like the platform's icons. */
export function UnlockIcon(props: SVGProps<SVGSVGElement>) {
	return (
		<svg
			viewBox="0 0 24 24"
			width="1em"
			height="1em"
			fill="none"
			stroke="currentColor"
			strokeWidth={2}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			{...props}
		>
			<rect x="5" y="11" width="14" height="9" rx="2" />
			<path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
		</svg>
	);
}
