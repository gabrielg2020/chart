import { useEffect } from 'react';

/** Names the browser tab. Pass null while the name is not known yet. */
export function usePageTitle(title: string | null): void {
	useEffect(() => {
		document.title = title ? `${title} · Chart` : 'Chart';
	}, [title]);
}
