export type ConversionErrorCode =
	| 'DRAWIO_INVALID'
	| 'DRAWIO_EMPTY'
	| 'DRAWIO_TOO_LARGE'
	| 'MERMAID_INVALID'
	| 'MERMAID_UNSUPPORTED'
	| 'MERMAID_TOO_LARGE';

export class ConversionError extends Error {
	constructor(
		message: string,
		public readonly code: ConversionErrorCode,
		public readonly userMessage: string,
	) {
		super(message);
		this.name = 'ConversionError';
	}
}
