import { Limits, type NodePatch } from '@chart/diagram';
import { ExternalLink, Plus, X } from 'lucide-react';
import { type FormEvent, type ReactElement, useId, useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '../../../components/Button.tsx';
import { useCommand } from '../../canvas/index.ts';
import { Section } from '../controls/Section.tsx';
import { useDraft } from '../controls/useDraft.ts';
import { parseLink } from '../logic/links.ts';
import { type SharedValue, sharedValue } from '../logic/sharedValue.ts';
import styles from './inspector.module.css';
import { usePatch } from './usePatch.ts';
import type { SelectedElements } from './useSelection.ts';

/** What is known about something beyond how it looks. */
export function DetailsSection({ selected }: { selected: SelectedElements }): ReactElement {
	const patch = usePatch(selected);
	const { nodes, edges } = selected;
	const elements = useMemo(() => [...nodes, ...edges], [nodes, edges]);
	const patchBoth = (field: string, change: { notes: string } | { link: string | null }): void => {
		if (nodes.length > 0) patch.nodes(field, change);
		if (edges.length > 0) patch.edges(field, change);
	};
	return (
		<>
			{nodes.length > 0 && edges.length === 0 && <Properties selected={selected} />}
			<Section title="Link">
				<LinkField
					value={sharedValue(elements, (element) => element.link)}
					onChange={(link) => patchBoth('link', { link })}
				/>
			</Section>
			<Section title="Notes">
				<Notes
					value={sharedValue(elements, (element) => element.notes)}
					onChange={(notes) => patchBoth('notes', { notes })}
				/>
			</Section>
		</>
	);
}

interface NotesProps {
	value: SharedValue<string | undefined>;
	onChange: (notes: string) => void;
}

function Notes({ value, onChange }: NotesProps): ReactElement {
	const hintId = useId();
	return (
		<>
			<textarea
				className={styles.notes}
				aria-label="Notes"
				aria-describedby={hintId}
				placeholder={value.mixed ? 'Mixed' : ''}
				maxLength={Limits.notesLength}
				rows={3}
				value={value.mixed ? '' : (value.value ?? '')}
				onChange={(event) => onChange(event.target.value)}
			/>
			<p id={hintId} className={styles.hint}>
				Anyone you share the chart with can read these. Exported pictures leave them out.
			</p>
		</>
	);
}

interface LinkFieldProps {
	value: SharedValue<string | null | undefined>;
	onChange: (link: string | null) => void;
}

function LinkField({ value, onChange }: LinkFieldProps): ReactElement {
	const openLink = useCommand('openLink');
	const noteId = useId();
	const [refused, setRefused] = useState<string | null>(null);
	const draft = useDraft(value.mixed ? '' : (value.value ?? ''), (typed) => {
		const link = parseLink(typed);
		if (link === undefined) setRefused(typed);
		else onChange(link);
	});
	return (
		<div>
			<div className={styles.withButton}>
				<input
					type="url"
					className={styles.input}
					aria-label="Link"
					aria-invalid={refused !== null || undefined}
					aria-describedby={refused === null ? undefined : noteId}
					placeholder={value.mixed ? 'Mixed' : 'https://'}
					spellCheck={false}
					value={refused ?? draft.text}
					onChange={(event) => {
						setRefused(null);
						draft.type(event.target.value);
					}}
					onBlur={draft.commit}
					onKeyDown={(event) => {
						if (event.key === 'Enter') draft.commit();
						if (event.key === 'Escape') draft.cancel();
					}}
				/>
				{openLink.enabled && (
					<IconButton icon={ExternalLink} label="Open link" onClick={openLink.run} />
				)}
			</div>
			{refused !== null && (
				<p id={noteId} role="alert" className={styles.problem}>
					Links start with https:// or are an email address.
				</p>
			)}
		</div>
	);
}

const suggestions: Record<string, string[]> = {
	aws: ['ARN', 'Region', 'Account', 'Environment', 'Owner'],
	gcp: ['Project', 'Region', 'Zone', 'Environment', 'Owner'],
};
const plainSuggestions = ['Environment', 'Owner', 'Region', 'URL'];

function Properties({ selected }: { selected: SelectedElements }): ReactElement {
	const patch = usePatch(selected);
	const { nodes } = selected;
	const [adding, setAdding] = useState(false);
	const hasAdded = useRef(false);
	const stopAdding = (): void => {
		hasAdded.current = true;
		setAdding(false);
	};
	const names = [...new Set(nodes.flatMap((node) => Object.keys(node.properties)))];
	const provider = nodes[0]?.shape.split('.')[0] ?? '';
	const set = (properties: NonNullable<NodePatch['properties']>): void =>
		patch.nodes(`property ${Object.keys(properties).join()}`, { properties });

	return (
		<Section
			title="Properties"
			actions={
				!adding &&
				names.length < Limits.properties && (
					<IconButton
						icon={Plus}
						label="Add a property"
						className={styles.small}
						autoFocus={hasAdded.current}
						onClick={() => setAdding(true)}
					/>
				)
			}
		>
			{names.map((name) => (
				<PropertyRow
					key={name}
					name={name}
					value={sharedValue(nodes, (node) => node.properties[name])}
					onChange={(value) => set({ [name]: value })}
				/>
			))}
			{adding && (
				<NewProperty
					suggestions={(suggestions[provider] ?? plainSuggestions).filter(
						(name) => !names.includes(name),
					)}
					onAdd={(name, value) => {
						set({ [name]: value });
						stopAdding();
					}}
					onCancel={stopAdding}
				/>
			)}
		</Section>
	);
}

interface PropertyRowProps {
	name: string;
	value: SharedValue<string | undefined>;
	/** Null takes the property away. */
	onChange: (value: string | null) => void;
}

function PropertyRow({ name, value, onChange }: PropertyRowProps): ReactElement {
	const draft = useDraft(value.mixed ? '' : (value.value ?? ''), onChange);
	return (
		<div className={styles.property}>
			<span className={styles.propertyName} title={name}>
				{name}
			</span>
			<input
				type="text"
				className={styles.input}
				aria-label={name}
				title={draft.text}
				placeholder={value.mixed ? 'Mixed' : ''}
				maxLength={2_000}
				spellCheck={false}
				value={draft.text}
				onChange={(event) => draft.type(event.target.value)}
				onBlur={draft.commit}
				onKeyDown={(event) => {
					if (event.key === 'Enter') draft.commit();
					if (event.key === 'Escape') draft.cancel();
				}}
			/>
			<IconButton
				icon={X}
				label={`Remove ${name}`}
				className={styles.small}
				onClick={() => {
					draft.cancel();
					onChange(null);
				}}
			/>
		</div>
	);
}

interface NewPropertyProps {
	suggestions: string[];
	onAdd: (name: string, value: string) => void;
	onCancel: () => void;
}

function NewProperty({ suggestions, onAdd, onCancel }: NewPropertyProps): ReactElement {
	const listId = useId();
	const [name, setName] = useState('');
	const [value, setValue] = useState('');
	const submit = (event: FormEvent): void => {
		event.preventDefault();
		if (name.trim() !== '') onAdd(name.trim(), value.trim());
	};
	return (
		<form
			className={styles.newProperty}
			onSubmit={submit}
			onKeyDown={(event) => {
				if (event.key !== 'Escape') return;
				event.stopPropagation();
				onCancel();
			}}
		>
			<input
				// biome-ignore lint/a11y/noAutofocus: it appears because someone asked to type here
				autoFocus
				type="text"
				className={styles.input}
				aria-label="Property name"
				placeholder="Name"
				maxLength={100}
				list={listId}
				value={name}
				onChange={(event) => setName(event.target.value)}
			/>
			<datalist id={listId}>
				{suggestions.map((suggestion) => (
					<option key={suggestion} value={suggestion} />
				))}
			</datalist>
			<input
				type="text"
				className={styles.input}
				aria-label="Property value"
				placeholder="Value"
				maxLength={2_000}
				spellCheck={false}
				value={value}
				onChange={(event) => setValue(event.target.value)}
			/>
			<div className={styles.buttons}>
				<Button onClick={onCancel}>Cancel</Button>
				<Button type="submit" variant="primary" disabled={name.trim() === ''}>
					Add
				</Button>
			</div>
		</form>
	);
}
