/**
 * Player-facing presentation switches. They never change simulation outcomes;
 * they only decide whether the client draws impact bursts, arcs and shake.
 * Damage numbers stay on: they are information, not decoration.
 */
export type PresentationSettings = {
  effects: boolean;
  screenShake: boolean;
};

export const PRESENTATION_SETTINGS_KEY = 'web-legend.presentation-settings';

export const DEFAULT_PRESENTATION_SETTINGS: PresentationSettings = {
  effects: true,
  screenShake: true,
};

/** Forgiving parser: missing fields default to on, malformed JSON resets. */
export function parsePresentationSettings(raw: string | null): PresentationSettings {
  if (raw === null || raw === '') {
    return { ...DEFAULT_PRESENTATION_SETTINGS };
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) {
      return { ...DEFAULT_PRESENTATION_SETTINGS };
    }
    const record = value as Record<string, unknown>;
    return {
      effects: record.effects !== false,
      screenShake: record.screenShake !== false,
    };
  } catch {
    return { ...DEFAULT_PRESENTATION_SETTINGS };
  }
}

export function readPresentationSettings(): PresentationSettings {
  try {
    return parsePresentationSettings(window.localStorage.getItem(PRESENTATION_SETTINGS_KEY));
  } catch {
    return { ...DEFAULT_PRESENTATION_SETTINGS };
  }
}

export function storePresentationSettings(settings: PresentationSettings): void {
  try {
    window.localStorage.setItem(PRESENTATION_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage is optional; the running scene keeps what it read at creation.
  }
}
