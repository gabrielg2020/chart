import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../components/Button.tsx';
import { PageMessage } from '../components/PageMessage.tsx';

/** Also catches a part of the app that no longer exists on the server after an update. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error(error, info.componentStack);
	}

	override render(): ReactNode {
		if (!this.state.failed) return this.props.children;
		return (
			<PageMessage
				wholePage
				title="This page stopped working"
				actions={
					<>
						<Button variant="primary" onClick={() => window.location.reload()}>
							Reload
						</Button>
						<Button onClick={() => window.location.assign('/')}>Go to your charts</Button>
					</>
				}
			>
				<p>Reloading usually fixes it. Everything that was saved is still there.</p>
			</PageMessage>
		);
	}
}
