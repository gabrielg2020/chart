import { shapePreview, type Theme } from '@chart/diagram';
import type { ReactElement } from 'react';
import { useCanvasUi } from './CanvasContext.ts';
import styles from './CarriedShape.module.css';
import { Scene } from './PrimitiveView.tsx';

/** The shape under the pointer on its way from the panel, until the canvas draws it for real. */
export function CarriedShape({ theme }: { theme: Theme }): ReactElement | null {
	const carried = useCanvasUi((state) => state.carried);
	if (!carried) return null;
	const { primitives, width, height } = shapePreview(carried.shapeId, theme);
	return (
		<svg
			className={styles.carried}
			style={{ left: carried.at.x, top: carried.at.y }}
			viewBox={`0 0 ${width} ${height}`}
			aria-hidden="true"
		>
			<Scene primitives={primitives} />
		</svg>
	);
}
