import type { Run } from './editorial';

export type Common = { close: () => void; run: Run; busy: boolean };
export type Decision = { decision: '' | 'use' | 'omit'; ids: string[]; reason: string };
