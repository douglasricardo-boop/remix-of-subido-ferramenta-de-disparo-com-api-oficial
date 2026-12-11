import { invocar } from '@/lib/funcoes';

/** Chama a function zernio-connect. */
export const zernio = <T = Record<string, unknown>>(body: Record<string, unknown>) => invocar<T>('zernio-connect', body);

/** Para onde a Zernio devolve a pessoa depois do login da Meta. */
export const urlRetornoZernio = () => `${window.location.origin}/instances?zernio=connected`;
