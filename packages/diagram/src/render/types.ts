export type Theme = 'light' | 'dark';

/** The few drawing instructions a chart is made of. The editor and the exporter both draw these. */
export type Primitive = PathPrimitive | ImagePrimitive | TextPrimitive;

export interface PathPrimitive {
	type: 'path';
	d: string;
	/** A CSS colour or `none`. */
	fill: string;
	stroke: string;
	strokeWidth: number;
	/** SVG stroke-dasharray, when the line is not solid. */
	dash?: string;
	opacity?: number;
}

export interface ImagePrimitive {
	type: 'image';
	/** Path below the catalogue's icons folder. */
	icon: string;
	x: number;
	y: number;
	width: number;
	height: number;
	opacity?: number;
}

export interface TextPrimitive {
	type: 'text';
	/** One entry for each line, already wrapped, with the baseline of the line. */
	lines: { text: string; x: number; y: number }[];
	anchor: 'start' | 'middle' | 'end';
	fontSize: number;
	fontWeight: 400 | 600;
	italic: boolean;
	fill: string;
	opacity?: number;
	/** Painted behind the letters so a line passing underneath stays readable. */
	halo?: string;
}

export interface TextArea {
	/** Where the text of a shape is drawn, for placing the inline text box over it. */
	x: number;
	y: number;
	width: number;
	height: number;
	anchor: TextPrimitive['anchor'];
	verticalAlign: 'top' | 'middle' | 'bottom';
	fontSize: number;
	fontWeight: 400 | 600;
	italic: boolean;
	fill: string;
}
