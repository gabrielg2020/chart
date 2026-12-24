import type { ReactElement } from 'react';
import { LinkButton } from '../components/LinkButton.tsx';
import { PageMessage } from '../components/PageMessage.tsx';
import { usePageTitle } from './usePageTitle.ts';

export function NotFoundPage(): ReactElement {
	usePageTitle('Page not found');
	return (
		<main>
			<PageMessage
				wholePage
				title="There is no page here"
				actions={
					<LinkButton to="/" variant="primary">
						Go to your charts
					</LinkButton>
				}
			>
				<p>The address may be mistyped, or whatever was here has gone.</p>
			</PageMessage>
		</main>
	);
}
