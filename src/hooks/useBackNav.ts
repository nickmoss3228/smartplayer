// hooks/useBackNav.ts
//
// The React side of services/backNav.ts, which explains the one rule.

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  goBack,
  leavePage,
  notePage,
  openLayer,
  openTab,
  replacePage,
  returnTo,
  startBackNav,
  type CloseLayer,
} from '../services/backNav';

/** Once, in Layout: listens for back and keeps track of the pages. */
export function useBackNavRoot(): void {
  const { pathname, key } = useLocation();
  useEffect(() => startBackNav(), []);
  useEffect(() => notePage(pathname, key), [pathname, key]);
}

/**
 * While `open`, back closes this layer instead of leaving the page. A component
 * that is only mounted while it is open passes `true`.
 */
export function useBackLayer(open: boolean, onClose: CloseLayer): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => (open ? openLayer(() => closeRef.current()) : undefined), [open]);
}

/** Every back arrow's onClick. */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useCallback(() => goBack(navigate, pathname), [navigate, pathname]);
}

/** The less common moves; see each one in services/backNav.ts. */
export function useBackMoves() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useMemo(
    () => ({
      leavePage: () => leavePage(navigate, pathname),
      replacePage: (to: string, state?: unknown) => replacePage(navigate, to, state),
      returnTo: (to: string) => returnTo(navigate, to),
      openTab: (to: string) => openTab(navigate, pathname, to),
    }),
    [navigate, pathname],
  );
}
