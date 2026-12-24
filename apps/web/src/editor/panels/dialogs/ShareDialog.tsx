import { type ReactElement, useEffect } from 'react';
import { userMessageFor } from '../../../api/client.ts';
import { useCharts, useShareChart, useStopSharing } from '../../../api/queries.ts';
import { CopyField } from '../../../components/CopyField.tsx';
import { Dialog } from '../../../components/Dialog.tsx';
import { useEditor } from '../../state/EditorContext.ts';
import { closeOverlay } from '../panelStore.ts';
import styles from './dialogs.module.css';

/** Turns the public link on and off. */
export function ShareDialog(): ReactElement {
	const id = useEditor((state) => state.chartId);
	const charts = useCharts();
	const share = useShareChart();
	const stop = useStopSharing();
	const listedAsShared = charts.data?.find((chart) => chart.id === id)?.shared ?? false;
	const link = share.data?.url;
	// The list takes a moment to hear that sharing has stopped.
	const isOn = !stop.isSuccess && (link !== undefined || listedAsShared);
	const problem = share.error ?? stop.error ?? charts.error;
	const { mutate: getLink, isIdle } = share;

	// Asking again for a chart that is already shared only gives back its link.
	useEffect(() => {
		if (listedAsShared && isIdle && !stop.isSuccess) getLink(id);
	}, [listedAsShared, isIdle, stop.isSuccess, getLink, id]);

	const busy = share.isPending || stop.isPending || charts.isPending;
	const toggle = (): void => {
		// Disabling the switch instead would drop the focus out of the dialog.
		if (busy) return;
		if (isOn) {
			stop.mutate(id, { onSuccess: () => share.reset() });
		} else {
			stop.reset();
			getLink(id);
		}
	};

	return (
		<Dialog title="Share" onClose={closeOverlay}>
			<div className={styles.stack}>
				<label className={styles.switchRow}>
					<span>
						<strong>Anyone with the link can view</strong>
						<span className={styles.soft}>They cannot edit, or see any other chart.</span>
					</span>
					<input
						type="checkbox"
						role="switch"
						data-autofocus
						className={styles.switch}
						checked={isOn}
						aria-checked={isOn}
						aria-busy={busy}
						onChange={toggle}
					/>
				</label>
				{isOn && link && (
					<CopyField
						label="Link"
						hideLabel
						value={link}
						hint="Turning this off stops the link working for good."
					/>
				)}
				{problem && (
					<p role="alert" className={styles.problem}>
						{userMessageFor(problem)}
					</p>
				)}
			</div>
		</Dialog>
	);
}
