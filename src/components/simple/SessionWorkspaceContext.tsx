import { createContext, useContext, useEffect, type DependencyList } from "react";

export interface SessionFooterState {
  backLabel?: string;
  onBack?: (() => void) | null;
  backDisabled?: boolean;
  primaryLabel?: string;
  onPrimary?: (() => void) | null;
  primaryDisabled?: boolean;
  hidePrimary?: boolean;
  pageIndex?: number;
  totalPages?: number;
  onJumpPage?: ((index: number) => void) | null;
  centerStat?: string | null;
  typingInProgress?: boolean;
  modalOpen?: boolean;
}

const SessionWorkspaceContext = createContext<{
  setFooterState: (state: SessionFooterState) => void;
} | null>(null);

export const SessionWorkspaceProvider = SessionWorkspaceContext.Provider;

export function useHasSessionFooter(): boolean {
  return useContext(SessionWorkspaceContext) !== null;
}

export function useRegisterSessionFooter(state: SessionFooterState, deps: DependencyList): void {
  const ctx = useContext(SessionWorkspaceContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setFooterState(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, ...deps]);
}
