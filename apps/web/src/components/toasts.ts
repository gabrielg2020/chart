import { createStore } from 'zustand/vanilla';

export interface Toast {
	id: number;
	message: string;
	action?: { label: string; onSelect: () => void };
	tone: 'neutral' | 'problem';
}

const showForInMs = 6_000;
let nextId = 1;

export const ToastStore = createStore<{ toasts: Toast[] }>(() => ({ toasts: [] }));

export function dismissToast(id: number): void {
	ToastStore.setState(({ toasts }) => ({ toasts: toasts.filter((toast) => toast.id !== id) }));
}

export function showToast(
	message: string,
	options: { action?: Toast['action']; tone?: Toast['tone'] } = {},
): void {
	const id = nextId++;
	const toast: Toast = { id, message, tone: options.tone ?? 'neutral' };
	if (options.action) toast.action = options.action;
	ToastStore.setState(({ toasts }) => ({ toasts: [...toasts.slice(-2), toast] }));
	setTimeout(() => dismissToast(id), showForInMs);
}
