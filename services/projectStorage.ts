import { AppState } from '../types';

const PROJECT_STORAGE_KEY = 'indoorNavProjectV1';

export const loadProjectFromStorage = (): AppState | null => {
  try {
    const saved = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!saved) return null;
    return JSON.parse(saved) as AppState;
  } catch {
    return null;
  }
};

export const saveProjectToStorage = (state: AppState): void => {
  try {
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures (quota, privacy mode, etc.)
  }
};
