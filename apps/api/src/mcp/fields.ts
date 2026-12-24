import { LayoutDirections } from '@chart/contract';
import { IdSchema } from '@chart/diagram';
import { z } from 'zod';

export const ChartIdField = IdSchema.describe('Chart id, from list_charts or create_chart');
export const PageField = z
	.string()
	.max(100)
	.optional()
	.describe('Page id or name. The first page if left out');
export const ThemeField = z.enum(['light', 'dark']).default('light');
export const DirectionField = z
	.enum(LayoutDirections)
	.describe('The way the chart reads. right suits request flows, down suits hierarchies');
export const SpacingField = z.enum(['compact', 'normal', 'roomy']).default('normal');
export const PictureField = z
	.boolean()
	.default(true)
	.describe('Send back a picture of the page, to check how it looks');
