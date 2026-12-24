import { ArrowLeft, Monitor, Moon, Sun } from 'lucide-react';
import { type ReactElement, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { LinkButton } from '../../components/LinkButton.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { useKeepFocus } from '../../components/useKeepFocus.ts';
import { type ThemePreference, useTheme } from '../../theme/theme.ts';
import { usePageTitle } from '../usePageTitle.ts';
import { AgentSettings } from './AgentSettings.tsx';
import { PasswordForm } from './PasswordForm.tsx';
import { SessionList } from './SessionList.tsx';
import styles from './SettingsPage.module.css';
import { SettingsSection } from './SettingsSection.tsx';

export function SettingsPage(): ReactElement {
	usePageTitle('Settings');
	const main = useRef<HTMLElement>(null);
	useKeepFocus(main);
	const { hash } = useLocation();

	useEffect(() => {
		if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
	}, [hash]);

	return (
		<main ref={main} className={styles.page}>
			<header className={styles.header}>
				<LinkButton to="/" variant="quiet" icon={ArrowLeft} className={styles.back}>
					Charts
				</LinkButton>
				<h1>Settings</h1>
			</header>
			<SettingsSection id="agents" title="Agents">
				<AgentSettings />
			</SettingsSection>
			<SettingsSection id="appearance" title="Appearance">
				<Appearance />
			</SettingsSection>
			<SettingsSection id="password" title="Password">
				<PasswordForm />
			</SettingsSection>
			<SettingsSection id="devices" title="Signed-in devices">
				<SessionList />
			</SettingsSection>
		</main>
	);
}

function Appearance(): ReactElement {
	const { preference, setPreference } = useTheme();
	return (
		<>
			<Segmented<ThemePreference>
				label="Appearance"
				className={styles.themes}
				options={[
					{
						value: 'system',
						label: 'System',
						picture: <ThemeLabel icon={Monitor} name="System" />,
					},
					{ value: 'light', label: 'Light', picture: <ThemeLabel icon={Sun} name="Light" /> },
					{ value: 'dark', label: 'Dark', picture: <ThemeLabel icon={Moon} name="Dark" /> },
				]}
				value={preference}
				onChange={setPreference}
			/>
			<p className={styles.note}>Kept in this browser. Exports choose their own colours.</p>
		</>
	);
}

function ThemeLabel({ icon: Icon, name }: { icon: typeof Sun; name: string }): ReactElement {
	return (
		<span className={styles.themeLabel}>
			<Icon size={16} aria-hidden />
			{name}
		</span>
	);
}
