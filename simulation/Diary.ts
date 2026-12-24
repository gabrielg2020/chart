import { addNode, type ChartDocument, createNode, type Id } from '@chart/diagram';

/** Holds one shape for every note, and nothing else ever touches it. */
export const DiaryPageId = 'diary';

export function writeInDiary(document: ChartDocument, noteId: Id): ChartDocument {
	const note = createNode({ id: noteId, shape: 'general.rectangle' });
	return {
		...document,
		pages: document.pages.map((page) => (page.id === DiaryPageId ? addNode(page, note) : page)),
	};
}

export function notesIn(document: ChartDocument): Set<Id> {
	const diary = document.pages.find((page) => page.id === DiaryPageId);
	return new Set(Object.keys(diary?.nodes ?? {}));
}

/**
 * Remembers which notes people wrote and did not take back, to tell whether any went missing. Tabs
 * that all agree with the server can still have lost something together.
 */
export class Diary {
	private readonly expected = new Set<Id>();
	/** Notes that were lost for a good reason, or may have come back for one. */
	private readonly excused = new Set<Id>();

	/** Only what the person did just now counts, so a note that vanished by itself is still missed. */
	record(before: ChartDocument, after: ChartDocument): void {
		const [earlier, later] = [notesIn(before), notesIn(after)];
		for (const id of later) if (!earlier.has(id)) this.expected.add(id);
		for (const id of earlier) if (!later.has(id)) this.expected.delete(id);
	}

	excuse(notes: Iterable<Id>): void {
		for (const id of notes) this.excused.add(id);
	}

	problems(stored: ChartDocument): string[] {
		const kept = notesIn(stored);
		const isCertain = (id: Id): boolean => !this.excused.has(id);
		const lost = [...this.expected].filter((id) => isCertain(id) && !kept.has(id));
		const back = [...kept].filter((id) => isCertain(id) && !this.expected.has(id));
		return [
			...(lost.length > 0 ? [`work was lost: ${lost.join(', ')}`] : []),
			...(back.length > 0 ? [`work came back after it was undone: ${back.join(', ')}`] : []),
		];
	}
}
