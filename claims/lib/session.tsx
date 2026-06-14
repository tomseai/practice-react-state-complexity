'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────────────────
// F3 — the SESSION layer. Auth/session is a cross-cutting concern, ORTHOGONAL
// to any page's domain state (the claim status machine) and to the request
// lifecycle (loading / approving). A 401 belongs HERE, not in the claim reducer.
//
// Two pieces of state:
//   • expired — the server told us the credential lapsed (a 401). While true, a
//     global re-auth prompt is shown and transitions are gated.
//   • epoch   — bumped on each successful re-auth. Views key their data reload
//     off it: after a session gap the in-memory snapshot is stale and untrusted,
//     so we RE-ESTABLISH from the server (reload), we don't resume from memory.
// ─────────────────────────────────────────────────────────────────────────

type SessionContextValue = {
  expired: boolean;
  epoch: number;
  /** Called by the data layer's 401 handler — the session lapsed. */
  expire: () => void;
  /** Called by the "sign in again" affordance — re-authenticated. */
  signIn: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within <SessionProvider>');
  return ctx;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [expired, setExpired] = useState(false);
  const [epoch, setEpoch] = useState(0);

  const expire = useCallback(() => setExpired(true), []);

  const signIn = useCallback(() => {
    // Re-authenticated (mocked — Auth.js is a later concern). Lower the gate AND
    // bump the epoch so every mounted view reloads from the server. We don't
    // unfreeze and continue the stale in-memory view.
    setExpired(false);
    setEpoch((n) => n + 1);
  }, []);

  return (
    <SessionContext.Provider value={{ expired, epoch, expire, signIn }}>
      {children}
      {expired ? <ReauthPrompt onSignIn={signIn} /> : null}
    </SessionContext.Provider>
  );
}

// Global re-auth prompt — rendered by the provider, so ANY page under it gets the
// same behaviour (a 401 from any request trips it). A banner, not a takeover, so
// the underlying view stays visible (and asserts in tests).
function ReauthPrompt({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div
      role="alert"
      style={{
        position: 'fixed',
        left: '50%',
        bottom: '1.5rem',
        transform: 'translateX(-50%)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        color: '#b30000',
        background: '#fff4f4',
        border: '1px solid #f3c2c2',
        padding: '0.75rem 1rem',
        borderRadius: 6,
        boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
        zIndex: 1000,
      }}
    >
      <span style={{ fontWeight: 600 }}>
        🔒 Your session has expired. Sign in again to continue.
      </span>
      <button
        onClick={onSignIn}
        style={{
          padding: '0.4rem 0.9rem',
          backgroundColor: '#0070f3',
          color: 'white',
          border: 'none',
          borderRadius: 4,
          cursor: 'pointer',
          fontWeight: 'bold',
        }}
      >
        Sign in again
      </button>
    </div>
  );
}
