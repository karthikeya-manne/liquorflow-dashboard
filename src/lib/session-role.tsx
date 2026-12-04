import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { getMe, type SessionProfile } from "@/lib/api/portal";

type SessionState = {
  profile: SessionProfile | null;
  ready: boolean;
};

const SessionContext = createContext<SessionState>({ profile: null, ready: false });

export function SessionRoleProvider({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const [state, setState] = useState<SessionState>({ profile: null, ready: false });

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      setState({ profile: null, ready: true });
      return;
    }

    let cancelled = false;
    setState((current) => ({ ...current, ready: false }));
    void getMe()
      .then((profile) => {
        if (!cancelled) setState({ profile, ready: true });
      })
      .catch(() => {
        if (!cancelled) setState({ profile: null, ready: true });
      });

    return () => {
      cancelled = true;
    };
  }, [user, isLoading]);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useSessionRole(): SessionState {
  return useContext(SessionContext);
}
