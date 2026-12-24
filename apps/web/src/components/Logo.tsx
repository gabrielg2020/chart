import type { ReactElement } from 'react';

/** The same drawing as `public/favicon.svg`. */
export function Logo({ size = 24 }: { size?: number }): ReactElement {
	return (
		<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
			<path d="M9 14v6.5a3 3 0 0 0 3 3h7" fill="none" stroke="var(--accent)" strokeWidth="3" />
			<rect x="2" y="3" width="14" height="11" rx="2.5" fill="var(--accent)" />
			<circle cx="24" cy="23.5" r="6" fill="var(--accent)" />
		</svg>
	);
}
