import { Bot, ChevronRight, FileUp, type LucideIcon, Plus } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import styles from './FirstVisit.module.css';

export interface FirstVisitProps {
	creating: boolean;
	onCreate: () => void;
	onImport: () => void;
}

/** What the page offers while there are no charts at all. */
export function FirstVisit({ creating, onCreate, onImport }: FirstVisitProps): ReactElement {
	return (
		<ul className={styles.choices}>
			<li>
				<button type="button" className={styles.choice} disabled={creating} onClick={onCreate}>
					<ChoiceText icon={Plus} title="Start with a blank chart">
						An empty page, with AWS, Google Cloud and general shapes to hand.
					</ChoiceText>
				</button>
			</li>
			<li>
				<button type="button" className={styles.choice} onClick={onImport}>
					<ChoiceText icon={FileUp} title="Import something you already have">
						A draw.io file, Mermaid, or a chart saved as JSON. You can also drop files anywhere on
						this page.
					</ChoiceText>
				</button>
			</li>
			<li>
				<Link to="/settings#agents" className={styles.choice}>
					<ChoiceText icon={Bot} title="Connect an agent">
						Claude can then draw charts for you, and change the ones you have.
					</ChoiceText>
				</Link>
			</li>
		</ul>
	);
}

function ChoiceText({
	icon: Icon,
	title,
	children,
}: {
	icon: LucideIcon;
	title: string;
	children: ReactNode;
}): ReactElement {
	return (
		<>
			<Icon size={20} strokeWidth={1.8} aria-hidden />
			<span className={styles.text}>
				<strong>{title}</strong>
				<span className={styles.detail}>{children}</span>
			</span>
			<ChevronRight size={18} aria-hidden />
		</>
	);
}
