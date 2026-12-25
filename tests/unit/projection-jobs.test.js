import { describe, it, expect, vi } from 'vitest';
import '../../projection-jobs.js';

function setup() {
    const worker = { postMessage: vi.fn(), terminate: vi.fn() };
    const onResult = vi.fn(), onError = vi.fn(), onBusy = vi.fn();
    const jobs = window.TexasProjectionJobs.create({ worker, onResult, onError, onBusy });
    const reply = data => worker.onmessage({ data });
    const computes = () => worker.postMessage.mock.calls.map(([m]) => m).filter(m => m.type === 'compute');
    return { worker, jobs, reply, computes, onResult, onError, onBusy };
}

describe('projection job ownership', () => {
    it('keeps only the newest pending input while a running job cancels', () => {
        const s = setup();
        s.jobs.submit({ value: 1 });
        s.jobs.submit({ value: 2 });
        s.jobs.submit({ value: 3 });
        expect(s.computes()).toHaveLength(1);
        // A result can already be posted when the worker receives cancellation.
        s.reply({ type: 'result', id: 1, result: 'obsolete' });
        expect(s.onResult).not.toHaveBeenCalled();
        expect(s.computes().map(m => m.payload.value)).toEqual([1, 3]);
        s.reply({ type: 'result', id: 3, result: 'latest' });
        expect(s.onResult).toHaveBeenCalledExactlyOnceWith('latest', { value: 3 }, 3);
        expect(s.onBusy).toHaveBeenLastCalledWith(false);
    });

    it('does not publish an old container after invalidation or a stray reply', () => {
        const s = setup();
        s.jobs.submit({ container: 'Texas' });
        s.jobs.cancel();
        s.reply({ type: 'result', id: 1, result: 'Texas' });
        s.jobs.submit({ container: 'France' });
        s.reply({ type: 'cancelled', id: 1 });
        expect(s.jobs.getState().running).toBe(3);
        s.reply({ type: 'result', id: 3, result: 'France' });
        expect(s.onResult).toHaveBeenCalledTimes(1);
        expect(s.onResult.mock.calls[0][0]).toBe('France');
    });

    it('reports current calculation errors and can accept a later valid request', () => {
        const s = setup();
        s.jobs.submit({ value: 1 });
        s.reply({ type: 'error', id: 1, message: 'Invalid geometry' });
        expect(s.onError).toHaveBeenCalledWith('Invalid geometry');
        s.jobs.submit({ value: 2 });
        s.reply({ type: 'result', id: 2, result: 'ok' });
        expect(s.onResult).toHaveBeenCalledTimes(1);
    });

    it('surfaces worker startup failure without silently calculating on the UI thread', () => {
        const s = setup();
        s.jobs.submit({ value: 1 });
        s.worker.onerror({ message: 'Import failed', preventDefault: vi.fn() });
        expect(s.worker.terminate).toHaveBeenCalledOnce();
        expect(s.onError).toHaveBeenCalledWith('Import failed');
        s.jobs.submit({ value: 2 });
        expect(s.computes()).toHaveLength(1);
        expect(s.jobs.getState().closed).toBe(true);
    });

    it('disposal invalidates outstanding results and releases the worker', () => {
        const s = setup();
        s.jobs.submit({ value: 1 });
        s.jobs.dispose();
        s.reply({ type: 'result', id: 1, result: 'old' });
        expect(s.onResult).not.toHaveBeenCalled();
        expect(s.worker.terminate).toHaveBeenCalledOnce();
    });
});
