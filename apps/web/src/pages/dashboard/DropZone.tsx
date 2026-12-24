import { type ReactElement, useEffect, useEffectEvent, useState } from 'react';
import styles from './DropZone.module.css';

/** `dragover` keeps coming while files are over the window, even held still. */
const goneAfterInMs = 600;

function carriesFiles(event: DragEvent): boolean {
	return event.dataTransfer?.types.includes('Files') ?? false;
}

/** As a popover, since nothing else can be drawn over an open dialog. */
function showOnTop(zone: HTMLElement | null): void {
	zone?.showPopover();
}

export interface DropZoneProps {
	/** Files are turned away while false, rather than opened by the browser in place of the page. */
	canDrop: boolean;
	onFiles: (files: File[]) => void;
}

/** Takes files dropped anywhere in the window, and says so while they are being dragged over it. */
export function DropZone({ canDrop, onFiles }: DropZoneProps): ReactElement | null {
	const [over, setOver] = useState(false);
	const isWelcome = useEffectEvent((): boolean => canDrop);
	const take = useEffectEvent((files: File[]): void => {
		if (canDrop) onFiles(files);
	});

	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const leave = (): void => {
			clearTimeout(timer);
			setOver(false);
		};
		const drag = (event: DragEvent): void => {
			if (!event.dataTransfer || !carriesFiles(event)) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = isWelcome() ? 'copy' : 'none';
			clearTimeout(timer);
			timer = setTimeout(leave, goneAfterInMs);
			setOver(isWelcome());
		};
		const dragLeave = (event: DragEvent): void => {
			// Nothing is being entered instead, so the pointer has left the window.
			if (event.relatedTarget === null) leave();
		};
		const drop = (event: DragEvent): void => {
			if (!carriesFiles(event)) return;
			event.preventDefault();
			leave();
			take([...(event.dataTransfer?.files ?? [])]);
		};
		window.addEventListener('dragenter', drag);
		window.addEventListener('dragover', drag);
		window.addEventListener('dragleave', dragLeave);
		window.addEventListener('drop', drop);
		return () => {
			clearTimeout(timer);
			window.removeEventListener('dragenter', drag);
			window.removeEventListener('dragover', drag);
			window.removeEventListener('dragleave', dragLeave);
			window.removeEventListener('drop', drop);
		};
	}, []);

	if (!over) return null;
	return (
		<div ref={showOnTop} popover="manual" className={styles.zone}>
			<p className={styles.note}>Drop to import</p>
		</div>
	);
}
