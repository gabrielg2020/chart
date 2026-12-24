import type { Tool } from '../tool.ts';
import { CreateChartTool } from './createChart.ts';
import { DeleteChartTool } from './deleteChart.ts';
import { EditChartTool } from './editChart.ts';
import { EditPagesTool } from './editPages.ts';
import { ExportChartTool } from './exportChart.ts';
import { GetChartTool } from './getChart.ts';
import { ImportChartTool } from './importChart.ts';
import { ListChartsTool } from './listCharts.ts';
import { ListVersionsTool } from './listVersions.ts';
import { RestoreVersionTool } from './restoreVersion.ts';
import { SearchShapesTool } from './searchShapes.ts';
import { TidyChartTool } from './tidyChart.ts';
import { UpdateChartTool } from './updateChart.ts';
import { ViewChartTool } from './viewChart.ts';

export const Tools: Tool[] = [
	SearchShapesTool,
	ListChartsTool,
	GetChartTool,
	ViewChartTool,
	CreateChartTool,
	EditChartTool,
	TidyChartTool,
	EditPagesTool,
	ImportChartTool,
	ExportChartTool,
	UpdateChartTool,
	DeleteChartTool,
	ListVersionsTool,
	RestoreVersionTool,
];
