import { describe, expect, it } from 'vitest';
import { initialWorkspaceState, reduceWorkspace } from '../src/domain/state';

const readyDocument = {
  status: 'ready' as const,
  sessionId: 's1',
  filename: 'score.mscz',
  revision: 0,
  contentToken: 'opened',
  cleanToken: 'opened',
};

describe('workspace document state', () => {
  it('preserves the current document when a candidate open fails', () => {
    const current = { document: readyDocument, operation: { status: 'idle' as const } };
    const opening = reduceWorkspace(current, { type: 'beginOpen', candidateName: 'new.mscz' });
    expect(opening.document).toEqual(readyDocument);
    const failed = reduceWorkspace(opening, {
      type: 'failOperation',
      error: { code: 'INVALID_FILE', message: 'Invalid file', retryable: false },
    });
    expect(failed.document).toEqual(readyDocument);
    expect(failed.operation.status).toBe('error');
  });

  it('tracks dirty and clean history tokens while ignoring stale session replies', () => {
    let state = reduceWorkspace(initialWorkspaceState, {
      type: 'openCommitted',
      document: readyDocument,
    });
    state = reduceWorkspace(state, {
      type: 'contentChanged',
      sessionId: 's1',
      revision: 1,
      contentToken: 'edited',
    });
    expect(state.document).toMatchObject({
      revision: 1,
      contentToken: 'edited',
      cleanToken: 'opened',
    });
    const stale = reduceWorkspace(state, {
      type: 'contentChanged',
      sessionId: 'old-session',
      revision: 99,
      contentToken: 'wrong',
    });
    expect(stale).toBe(state);
    state = reduceWorkspace(state, { type: 'exportOffered', sessionId: 's1', expectedRevision: 0 });
    expect(state.document).toMatchObject({ contentToken: 'edited', cleanToken: 'opened' });
    state = reduceWorkspace(state, { type: 'exportOffered', sessionId: 's1', expectedRevision: 1 });
    expect(state.document).toMatchObject({ contentToken: 'edited', cleanToken: 'edited' });
  });

  it('marks recovered documents dirty and closes to idle', () => {
    const recovered = reduceWorkspace(initialWorkspaceState, {
      type: 'recoveryRestored',
      sessionId: 's2',
      filename: 'recover.mscz',
      revision: 0,
      contentToken: 'recovered',
    });
    expect(recovered.document).toMatchObject({
      status: 'ready',
      contentToken: 'recovered',
      cleanToken: null,
    });
    expect(reduceWorkspace(recovered, { type: 'closeDocument' })).toEqual(initialWorkspaceState);
  });
});
