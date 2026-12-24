import { type RoutingStyle, RoutingStyles } from '@chart/diagram';
import { ArrowLeftRight, RotateCcw } from 'lucide-react';
import type { ReactElement } from 'react';
import { Button } from '../../../components/Button.tsx';
import { Segmented, type SegmentedOption } from '../../../components/Segmented.tsx';
import { useCommand } from '../../canvas/index.ts';
import { MarkerField } from '../controls/MarkerField.tsx';
import { Row, Section } from '../controls/Section.tsx';
import { useDraft } from '../controls/useDraft.ts';
import { RoutingLabels } from '../logic/markers.ts';
import { sharedValue } from '../logic/sharedValue.ts';
import styles from './inspector.module.css';
import { usePatch } from './usePatch.ts';
import type { SelectedElements } from './useSelection.ts';

const routingPaths: Record<RoutingStyle, string> = {
	orthogonal: 'M2 13H13V3H24',
	straight: 'M2 13L24 3',
	curved: 'M2 13C13 13 13 3 24 3',
};

const routings: SegmentedOption<RoutingStyle>[] = RoutingStyles.map((routing) => ({
	value: routing,
	label: RoutingLabels[routing],
	picture: (
		<svg width="26" height="16" viewBox="0 0 26 16" fill="none" aria-hidden="true">
			<path d={routingPaths[routing]} stroke="currentColor" strokeWidth="1.8" />
		</svg>
	),
}));

export function LineSection({ selected }: { selected: SelectedElements }): ReactElement {
	const patch = usePatch(selected);
	const reverse = useCommand('reverseLine');
	const reset = useCommand('resetLine');
	const { edges } = selected;
	const routing = sharedValue(edges, (edge) => edge.routing);
	const text = sharedValue(edges, (edge) => edge.text);
	const draft = useDraft(text.mixed ? '' : (text.value ?? ''), (typed) =>
		patch.edges('text', { text: typed }),
	);
	return (
		<Section>
			<Row label="Text">
				<input
					type="text"
					className={styles.input}
					aria-label="Text on the line"
					placeholder={text.mixed ? 'Mixed' : ''}
					value={draft.text}
					onChange={(event) => draft.type(event.target.value)}
					onBlur={draft.commit}
					onKeyDown={(event) => {
						if (event.key === 'Enter') draft.commit();
						if (event.key === 'Escape') draft.cancel();
					}}
				/>
			</Row>
			<Row label="Route">
				<Segmented
					label="Route"
					options={routings}
					value={routing.mixed ? null : (routing.value ?? null)}
					onChange={(next) => patch.edges('routing', { routing: next })}
				/>
			</Row>
			<Row label="Ends">
				<MarkerField
					label="Start of the line"
					end="start"
					value={sharedValue(edges, (edge) => edge.startMarker)}
					onChange={(startMarker) => patch.edges('startMarker', { startMarker })}
				/>
				<MarkerField
					label="End of the line"
					end="end"
					value={sharedValue(edges, (edge) => edge.endMarker)}
					onChange={(endMarker) => patch.edges('endMarker', { endMarker })}
				/>
			</Row>
			<div className={styles.buttons}>
				<Button icon={ArrowLeftRight} disabled={!reverse.enabled} onClick={reverse.run}>
					Swap ends
				</Button>
				{reset.enabled && (
					<Button icon={RotateCcw} onClick={reset.run} title="Goes back to the automatic route">
						{reset.label}
					</Button>
				)}
			</div>
		</Section>
	);
}
