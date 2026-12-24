import type { Actor, Version } from '@chart/contract';

/**
 * Why a version was saved, in words. It records whose changes it holds, so the agent that came
 * after is named by the next newer version, or by whoever changed the chart last.
 */
export function describeVersion(
	version: Version,
	newer: Version | undefined,
	lastEditedBy: Actor | undefined,
): string {
	if (version.name) return version.name;
	switch (version.reason) {
		case 'before-agent': {
			const next = newer?.actor ?? lastEditedBy;
			return next?.kind === 'agent' ? `Before ${next.name} edited` : 'Before an agent edited';
		}
		case 'before-restore':
			return 'Before going back to an older version';
		case 'periodic':
			return 'Saved automatically';
		case 'manual':
			return 'Saved by you';
	}
}

export function describeActor(actor: Actor): string {
	return actor.kind === 'owner' ? 'Your changes' : `Changes by ${actor.name}`;
}
