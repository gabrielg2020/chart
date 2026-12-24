import type { Id } from '@chart/diagram';
import { Bot } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { useEditor, useEditorStores, useViewport } from '../state/EditorContext.ts';
import styles from './AgentNotice.module.css';
import { useCanvasController } from './CanvasContext.ts';
import { OwnPointerAttribute } from './PointerHandler.ts';

const quietAfterInMs = 4_000;
const goneAfterInMs = 15_000;

type Stage = 'editing' | 'finished' | 'gone';

/** Collects what an agent has touched since it began, which the highlights soon forget. */
function useTouchedIds(): ReadonlySet<Id> {
	const { editor } = useEditorStores();
	const [touched, setTouched] = useState<ReadonlySet<Id>>(new Set());
	const lastCount = useRef(0);
	useEffect(
		() =>
			editor.subscribe(({ agentActivity, highlights }, before) => {
				if (!agentActivity || agentActivity === before.agentActivity) return;
				const isNewRun = agentActivity.count <= lastCount.current;
				lastCount.current = agentActivity.count;
				setTouched((ids) => new Set(isNewRun ? highlights : [...ids, ...highlights]));
			}),
		[editor],
	);
	return touched;
}

function useStage(at: number | undefined): Stage {
	const [stage, setStage] = useState<Stage>('gone');
	useEffect(() => {
		if (at === undefined) return;
		setStage('editing');
		const timers = [
			setTimeout(() => setStage('finished'), quietAfterInMs),
			setTimeout(() => setStage('gone'), goneAfterInMs),
		];
		return () => timers.forEach(clearTimeout);
	}, [at]);
	return stage;
}

/** Says that an agent is at work, and offers to show where. The view never moves by itself. */
export function AgentNotice(): ReactElement | null {
	const controller = useCanvasController();
	const activity = useEditor((state) => state.agentActivity);
	const touched = useTouchedIds();
	const stage = useStage(activity?.at);
	const isInView = useIsInView(touched);
	if (!activity || stage === 'gone') return null;
	const changes = activity.count === 1 ? '1 change' : `${activity.count} changes`;
	return (
		<div className={styles.notice} role="status" {...{ [OwnPointerAttribute]: '' }}>
			<Bot size={16} aria-hidden className={styles.icon} />
			<span>
				{stage === 'editing'
					? `${activity.actor.name} is editing, ${changes} so far`
					: `${activity.actor.name} made ${changes}`}
			</span>
			{!isInView && touched.size > 0 && (
				<Button
					variant="quiet"
					className={styles.show}
					onClick={() => controller.showElements(touched)}
				>
					Show
				</Button>
			)}
		</div>
	);
}

function useIsInView(ids: ReadonlySet<Id>): boolean {
	const controller = useCanvasController();
	// Both are read again inside `isInView`: these only say when to look.
	useViewport((state) => state.viewport);
	useEditor((state) => state.document);
	return controller.isInView(ids);
}
