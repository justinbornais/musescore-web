import type { AppError, DocumentState, OperationState } from './contracts';

export interface WorkspaceState {
  document: DocumentState;
  operation: OperationState;
  activeOperationId: string | null;
}

export const initialWorkspaceState: WorkspaceState = {
  document: { status: 'idle' },
  operation: { status: 'idle' },
  activeOperationId: null,
};

export type WorkspaceAction =
  | { type: 'beginOpen'; operationId: string; candidateName: string }
  | {
      type: 'beginOperation';
      operationId: string;
      status: 'initializing' | 'mutating' | 'layout' | 'exporting';
    }
  | { type: 'failOperation'; operationId: string; error: AppError }
  | { type: 'finishOperation'; operationId: string }
  | {
      type: 'openCommitted';
      operationId: string;
      document: Extract<DocumentState, { status: 'ready' }>;
    }
  | { type: 'contentChanged'; sessionId: string; revision: number; contentToken: string }
  | {
      type: 'exportOffered';
      operationId: string;
      sessionId: string;
      expectedRevision: number;
      contentToken: string;
    }
  | {
      type: 'recoveryRestored';
      sessionId: string;
      filename: string;
      revision: number;
      contentToken: string;
    }
  | { type: 'engineCrashed'; filename: string; recoveryAvailable: boolean }
  | { type: 'closeDocument' };

/** Pure UI projection reducer. The native document remains authoritative. */
export function reduceWorkspace(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'beginOpen':
      return {
        ...state,
        activeOperationId: action.operationId,
        operation: { status: 'opening', candidateName: action.candidateName },
      };
    case 'beginOperation':
      return {
        ...state,
        activeOperationId: action.operationId,
        operation: { status: action.status },
      };
    case 'failOperation':
      return state.activeOperationId !== action.operationId
        ? state
        : { ...state, operation: { status: 'error', error: action.error } };
    case 'finishOperation':
      return state.activeOperationId !== action.operationId
        ? state
        : { ...state, operation: { status: 'idle' }, activeOperationId: null };
    case 'openCommitted':
      return state.activeOperationId !== action.operationId
        ? state
        : {
            document: action.document,
            operation: { status: 'idle' },
            activeOperationId: null,
          };
    case 'contentChanged': {
      const document = state.document;
      if (document.status !== 'ready' || document.sessionId !== action.sessionId) return state;
      if (state.operation.status === 'exporting') return state;
      if (action.revision <= document.revision) return state;
      return {
        ...state,
        document: { ...document, revision: action.revision, contentToken: action.contentToken },
        operation: { status: 'idle' },
        activeOperationId: null,
      };
    }
    case 'exportOffered': {
      const document = state.document;
      if (
        document.status !== 'ready' ||
        document.sessionId !== action.sessionId ||
        action.expectedRevision !== document.revision ||
        action.contentToken !== document.contentToken ||
        state.activeOperationId !== action.operationId
      )
        return state;
      return {
        ...state,
        document: { ...document, cleanToken: action.contentToken },
        operation: { status: 'idle' },
        activeOperationId: null,
      };
    }
    case 'recoveryRestored':
      return {
        document: {
          status: 'ready',
          sessionId: action.sessionId,
          filename: action.filename,
          revision: action.revision,
          contentToken: action.contentToken,
          cleanToken: null,
        },
        operation: { status: 'idle' },
        activeOperationId: null,
      };
    case 'engineCrashed':
      return {
        document: {
          status: 'crashed',
          filename: action.filename,
          recoveryAvailable: action.recoveryAvailable,
        },
        operation: { status: 'idle' },
        activeOperationId: null,
      };
    case 'closeDocument':
      return { ...initialWorkspaceState };
  }
}
