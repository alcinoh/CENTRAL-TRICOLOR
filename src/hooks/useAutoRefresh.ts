import { useCallback, useEffect, useRef, useState } from 'react';
import { MODULE_REFRESH_SCHEDULES } from '../config/refreshPolicy';
import type { ModuleId } from '../types/modules';

export interface AutoRefreshState {
  isChecking: boolean;
  lastCheckedAtIso: string | null;
  checkCount: number;
  autoRefreshEnabled: boolean;
  scheduleLabel: string;
  triggerManualCheck: () => void;
  toggleAutoRefresh: () => void;
}

const AUTO_REFRESH_STORAGE_KEY = 'central_tricolor_auto_refresh_enabled';

function loadInitialAutoRefresh(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    const raw = window.localStorage.getItem(AUTO_REFRESH_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function useAutoRefresh(activeModule: ModuleId): AutoRefreshState {
  const [isChecking, setIsChecking] = useState(false);
  const [lastCheckedAtIso, setLastCheckedAtIso] = useState<string | null>(null);
  const [checkCount, setCheckCount] = useState(0);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(loadInitialAutoRefresh);
  const manualTimerRef = useRef<number | null>(null);

  const schedule = MODULE_REFRESH_SCHEDULES[activeModule];

  useEffect(() => {
    return () => {
      if (manualTimerRef.current !== null) {
        window.clearTimeout(manualTimerRef.current);
      }
    };
  }, []);

  const triggerManualCheck = useCallback(() => {
    if (manualTimerRef.current !== null) {
      window.clearTimeout(manualTimerRef.current);
    }
    setIsChecking(true);
    manualTimerRef.current = window.setTimeout(() => {
      setLastCheckedAtIso(new Date().toISOString());
      setCheckCount((prev) => prev + 1);
      setIsChecking(false);
      manualTimerRef.current = null;
    }, 280);
  }, []);

  const toggleAutoRefresh = useCallback(() => {
    setAutoRefreshEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors in restricted environments
      }
      return next;
    });
  }, []);

  // Prepare periodic scheduler hook for when external services are integrated
  useEffect(() => {
    if (!autoRefreshEnabled) {
      return;
    }
    const intervalMs = Math.max(schedule.recommendedIntervalSeconds, 20) * 1000;
    const timer = window.setInterval(() => {
      setLastCheckedAtIso(new Date().toISOString());
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled, schedule.recommendedIntervalSeconds]);

  return {
    isChecking,
    lastCheckedAtIso,
    checkCount,
    autoRefreshEnabled,
    scheduleLabel: schedule.strategyLabel,
    triggerManualCheck,
    toggleAutoRefresh,
  };
}
