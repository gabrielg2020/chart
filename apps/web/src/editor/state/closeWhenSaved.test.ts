import type { Chart } from '@chart/contract';
import { createDocument, createPage } from '@chart/diagram';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handleSignedOut, SignInPromptStore } from '../../api/signedOut.ts';
import { ToastStore } from '../../components/toasts.ts';
import { closeWhenSaved, takeBack } from './closeWhenSaved.ts';
import { createEditorStore, type EditorStore } from './editorStore.ts';
import { RefusedChangeError } from './sync.ts';

const chart: Chart = {
	id: 'chart',
	title: 'Orders',
	folder: null,
	revision: 1,
	nodeCount: 0,
	edgeCount: 0,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	deletedAt: null,
	lastEditedBy: { kind: 'owner', name: 'You' },
	shared: false,
	document: createDocument([createPage({ id: 'page' })]),
};

const assign = vi.fn();
const send = vi.fn<() => Promise<number>>();
let browser: EventTarget;
let editor: EditorStore;

function isAskedBeforeClosing(): boolean {
	return !browser.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

function messages(): string[] {
	return ToastStore.getState().toasts.map(({ message }) => message);
}

beforeEach(() => {
	vi.useFakeTimers();
	assign.mockReset();
	browser = Object.assign(new EventTarget(), {
		location: { pathname: '/', search: '', hash: '', assign },
	});
	vi.stubGlobal('window', browser);
	ToastStore.setState({ toasts: [] });
	send.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
	editor = createEditorStore(chart, { send, fetchChart: async () => chart });
});

afterEach(() => {
	editor.actions.dispose();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function rename(name: string): void {
	editor.actions.change((page) => ({ ...page, name }));
}

it('stops at once when everything is saved', async () => {
	closeWhenSaved(editor);
	rename('Too late');
	await vi.advanceTimersByTimeAsync(60_000);
	expect(send).not.toHaveBeenCalled();
	expect(isAskedBeforeClosing()).toBe(false);
});

it('carries on until the last change is saved, however long that takes', async () => {
	rename('Kept');
	closeWhenSaved(editor);
	await vi.advanceTimersByTimeAsync(3_000);
	expect(messages()).toEqual(['Orders has changes that are not saved yet. Keep this tab open.']);
	expect(isAskedBeforeClosing()).toBe(true);
	handleSignedOut();
	expect(SignInPromptStore.getState().needed).toBe(true);

	await vi.advanceTimersByTimeAsync(10 * 60_000);
	expect(isAskedBeforeClosing()).toBe(true);
	send.mockResolvedValue(2);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(isAskedBeforeClosing()).toBe(false);
	expect(SignInPromptStore.getState().needed).toBe(false);
	expect(messages()).toContain('The changes to Orders are saved now.');
	const sent = send.mock.calls.length;
	await vi.advanceTimersByTimeAsync(60_000);
	expect(send).toHaveBeenCalledTimes(sent);
});

it('says nothing when saving takes only a moment', async () => {
	send.mockResolvedValue(2);
	rename('Quick');
	closeWhenSaved(editor);
	await vi.advanceTimersByTimeAsync(60_000);
	expect(messages()).toEqual([]);
	expect(isAskedBeforeClosing()).toBe(false);
});

it('passes on why a change was refused', async () => {
	send.mockRejectedValue(new RefusedChangeError('refused', 'The chart is in the bin.'));
	rename('Refused');
	closeWhenSaved(editor);
	await vi.advanceTimersByTimeAsync(10);
	expect(messages()).toEqual(['A change to Orders was not saved. The chart is in the bin.']);
	expect(isAskedBeforeClosing()).toBe(false);
});

it('hands the store back when the chart is opened again before it is saved', async () => {
	rename('Kept');
	closeWhenSaved(editor);
	await vi.advanceTimersByTimeAsync(3_000);
	expect(takeBack('chart')).toBe(editor);
	expect(takeBack('chart')).toBe(editor);
	expect(isAskedBeforeClosing()).toBe(false);
	handleSignedOut();
	expect(assign).toHaveBeenCalledOnce();

	send.mockResolvedValue(2);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(messages()).not.toContain('The changes to Orders are saved now.');
	rename('Later');
	expect(editor.actions.hasUnsavedChanges()).toBe(true);
	await vi.advanceTimersByTimeAsync(10);
	closeWhenSaved(editor);
	expect(takeBack('chart')).toBeNull();
});
