import { type ExportFormat, ExportPixelLimits, type ExportQuery } from '@chart/contract';
import {
	ConversionError,
	type Page,
	pageBounds,
	routePage,
	type Theme,
	toMermaid,
} from '@chart/diagram';
import { Copy, Download } from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';
import { exportChart, exportSharedChart, userMessageFor } from '../../../api/client.ts';
import type { DownloadedFile } from '../../../api/request.ts';
import { Button } from '../../../components/Button.tsx';
import { copyText } from '../../../components/copyText.ts';
import { Dialog } from '../../../components/Dialog.tsx';
import { Segmented, type SegmentedOption } from '../../../components/Segmented.tsx';
import { showToast } from '../../../components/toasts.ts';
import { useTheme } from '../../../theme/theme.ts';
import { useEditor, useEditorStores } from '../../state/EditorContext.ts';
import { whenSaved } from '../logic/whenSaved.ts';
import { closeOverlay } from '../panelStore.ts';
import styles from './dialogs.module.css';
import { PagePicture } from './PagePicture.tsx';

const formats: SegmentedOption<ExportFormat>[] = [
	{ value: 'png', label: 'PNG' },
	{ value: 'svg', label: 'SVG' },
	{ value: 'mermaid', label: 'Mermaid' },
	{ value: 'json', label: 'JSON' },
];
const themes: SegmentedOption<Theme>[] = [
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' },
];
const scales = ['1', '2', '3', '4'] as const;
type Scale = (typeof scales)[number];
const scaleOptions = scales.map((scale) => ({ value: scale, label: `${scale}×` }));

/** The renderer leaves this much room around the chart. */
const exportPadding = 24;
const downloadStartsWithinInMs = 60_000;

function pictureSize(page: Page, scale: number, mostPixels: number): string {
	const bounds = pageBounds(page, routePage(page));
	if (!bounds) return '';
	const width = bounds.width + exportPadding * 2;
	const height = bounds.height + exportPadding * 2;
	const largestScale = Math.sqrt(mostPixels / (width * height));
	const pixels = (length: number): string =>
		Math.round(length * Math.min(scale, largestScale)).toLocaleString('en-GB');
	const size = `${pixels(width)} × ${pixels(height)} pixels`;
	return scale > largestScale ? `${size}, the largest there is` : size;
}

function saveFile({ name, content }: DownloadedFile): void {
	const address = URL.createObjectURL(content);
	const link = document.createElement('a');
	link.href = address;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(address), downloadStartsWithinInMs);
}

/** Not every page can be written as Mermaid, and a failure here would take the editor with it. */
function writeMermaid(page: Page): { text: string; problem: string | null } {
	try {
		return { text: toMermaid(page), problem: null };
	} catch (error) {
		if (!(error instanceof ConversionError)) throw error;
		return { text: '', problem: error.userMessage };
	}
}

export interface ExportDialogProps {
	/** Set when the chart was opened through its public link. */
	sharedToken?: string;
}

export function ExportDialog({ sharedToken }: ExportDialogProps): ReactElement {
	const { editor } = useEditorStores();
	const { theme: currentTheme } = useTheme();
	const chartId = useEditor((state) => state.chartId);
	const pages = useEditor((state) => state.document.pages);
	const openPageId = useEditor((state) => state.pageId);
	const [format, setFormat] = useState<ExportFormat>('png');
	const [theme, setTheme] = useState<Theme>(currentTheme);
	const [transparent, setTransparent] = useState(false);
	const [scale, setScale] = useState<Scale>('2');
	const [pageId, setPageId] = useState(openPageId);
	const [isBusy, setBusy] = useState(false);

	const page = pages.find((other) => other.id === pageId) ?? (pages[0] as Page);
	const isPicture = format === 'png' || format === 'svg';
	const mermaid = useMemo(() => (format === 'mermaid' ? writeMermaid(page) : null), [format, page]);
	const mostPixels = sharedToken === undefined ? ExportPixelLimits.owner : ExportPixelLimits.shared;
	const size = useMemo(
		() => pictureSize(page, Number(scale), mostPixels),
		[page, scale, mostPixels],
	);

	const download = async (): Promise<void> => {
		// Disabling the button meanwhile would drop the focus out of the dialog.
		if (isBusy) return;
		setBusy(true);
		const isSaved = await whenSaved(editor);
		if (!isSaved) {
			showToast('Some changes are not saved yet, so they are missing from the file.', {
				tone: 'problem',
			});
		}
		const query: ExportQuery = {
			format,
			page: page.id,
			...(isPicture ? { theme, background: transparent ? 'transparent' : 'solid' } : {}),
			...(format === 'png' ? { scale: Number(scale) } : {}),
		};
		try {
			saveFile(
				await (sharedToken === undefined
					? exportChart(chartId, query)
					: exportSharedChart(sharedToken, query)),
			);
			closeOverlay();
		} catch (error) {
			showToast(userMessageFor(error), { tone: 'problem' });
			setBusy(false);
		}
	};

	const copy = async (): Promise<void> => {
		const copied = await copyText(mermaid?.text ?? '');
		showToast(copied ? 'Copied' : 'Your browser would not copy it.', {
			tone: copied ? 'neutral' : 'problem',
		});
	};

	return (
		<Dialog
			title="Export"
			size="medium"
			onClose={closeOverlay}
			actions={
				<>
					{mermaid && !mermaid.problem && (
						<Button icon={Copy} onClick={() => void copy()}>
							Copy
						</Button>
					)}
					<Button
						variant="primary"
						icon={Download}
						data-autofocus
						disabled={Boolean(mermaid?.problem)}
						onClick={() => void download()}
					>
						{isBusy ? 'Preparing…' : 'Download'}
					</Button>
				</>
			}
		>
			<div className={styles.export}>
				<div className={styles.exportPreview}>
					{isPicture && <PagePicture page={page} theme={theme} transparent={transparent} />}
					{mermaid && !mermaid.problem && <pre className={styles.code}>{mermaid.text}</pre>}
					{mermaid?.problem && (
						<p role="alert" className={styles.exportNote}>
							{mermaid.problem}
						</p>
					)}
					{format === 'json' && (
						<p className={styles.exportNote}>
							Every page with all its details. Import it again to get the same chart.
						</p>
					)}
				</div>
				<div className={styles.exportOptions}>
					<Segmented label="Format" options={formats} value={format} onChange={setFormat} />
					{pages.length > 1 && format !== 'json' && (
						<label className={styles.option}>
							<span>Page</span>
							<select value={page.id} onChange={(event) => setPageId(event.target.value)}>
								{pages.map((other) => (
									<option key={other.id} value={other.id}>
										{other.name}
									</option>
								))}
							</select>
						</label>
					)}
					{isPicture && (
						<>
							<div className={styles.option}>
								<span aria-hidden>Theme</span>
								<Segmented label="Theme" options={themes} value={theme} onChange={setTheme} />
							</div>
							{format === 'png' && (
								<div className={styles.option}>
									<span aria-hidden>Size</span>
									<Segmented
										label="Size"
										options={scaleOptions}
										value={scale}
										onChange={setScale}
									/>
								</div>
							)}
							<label className={styles.check}>
								<input
									type="checkbox"
									checked={transparent}
									onChange={(event) => setTransparent(event.target.checked)}
								/>
								Transparent background
							</label>
							{format === 'png' && <p className={styles.soft}>{size}</p>}
						</>
					)}
				</div>
			</div>
		</Dialog>
	);
}
