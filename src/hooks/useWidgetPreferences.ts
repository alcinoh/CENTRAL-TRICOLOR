import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_WIDGET_PREFERENCES,
  normalizeWidgetPreferences,
} from '../config/refreshPolicy';
import type { WidgetPreferences } from '../types/widget';

const STORAGE_KEY = 'central_tricolor_widget_prefs_v1';

function readStoredPreferences(): WidgetPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_WIDGET_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_WIDGET_PREFERENCES };
    }
    return normalizeWidgetPreferences(JSON.parse(raw) as Partial<WidgetPreferences>);
  } catch {
    return { ...DEFAULT_WIDGET_PREFERENCES };
  }
}

export function useWidgetPreferences() {
  const [preferences, setPreferences] = useState<WidgetPreferences>(readStoredPreferences);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota or sandbox errors
    }
  }, [preferences]);

  const updatePreferences = useCallback((patch: Partial<WidgetPreferences>) => {
    setPreferences((current) => normalizeWidgetPreferences({ ...current, ...patch }));
  }, []);

  const resetPreferences = useCallback(() => {
    setPreferences({ ...DEFAULT_WIDGET_PREFERENCES });
  }, []);

  return {
    preferences,
    updatePreferences,
    resetPreferences,
  };
}
