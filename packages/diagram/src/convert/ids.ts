import { newId } from '../model/create.ts';
import { type Id, IdSchema } from '../model/schema.ts';

/** Hands out ids for one page, keeping the ones from the file wherever they are allowed. */
export class IdPool {
	readonly #taken = new Set<Id>();

	take(wanted: string): Id {
		// A name every object has, such as `constructor`, would be found on a page that lacks it.
		const isAllowed = IdSchema.safeParse(wanted).success && !(wanted in Object.prototype);
		let id = isAllowed ? wanted : newId();
		while (this.#taken.has(id)) id = newId();
		this.#taken.add(id);
		return id;
	}
}
