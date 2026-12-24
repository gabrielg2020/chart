const mostWarnings = 20;
const mostNames = 12;

/** Collects what could not be carried across, saying each thing once. */
export class Warnings {
	readonly #messages = new Set<string>();
	readonly #unknownShapes = new Set<string>();

	add(message: string): void {
		this.#messages.add(message);
	}

	addUnknownShape(name: string): void {
		this.#unknownShapes.add(name.slice(0, 80));
	}

	list(): string[] {
		const messages = [...this.#messages];
		const names = [...this.#unknownShapes];
		if (names.length > 0) {
			const more = names.length - mostNames;
			const shown = names.slice(0, mostNames).join(', ');
			messages.unshift(
				`Drawn as plain boxes because there is no matching shape: ${shown}${more > 0 ? ` and ${more} more` : ''}.`,
			);
		}
		if (messages.length <= mostWarnings) return messages;
		const hidden = messages.length - mostWarnings;
		return [...messages.slice(0, mostWarnings), `And ${hidden} more like these.`];
	}
}
