import { describe, expect, it } from 'vitest';

import { DEFAULT_PRESENTATION_SETTINGS, parsePresentationSettings } from './settings';

describe('presentation settings', () => {
  it('defaults both switches on when nothing is stored', () => {
    expect(parsePresentationSettings(null)).toEqual(DEFAULT_PRESENTATION_SETTINGS);
    expect(parsePresentationSettings('')).toEqual(DEFAULT_PRESENTATION_SETTINGS);
  });

  it('keeps a field that is explicitly disabled', () => {
    expect(parsePresentationSettings(JSON.stringify({ effects: false }))).toEqual({
      effects: false,
      screenShake: true,
    });
  });

  it('resets to defaults for malformed or non-object values', () => {
    expect(parsePresentationSettings('{not json')).toEqual(DEFAULT_PRESENTATION_SETTINGS);
    expect(parsePresentationSettings('"off"')).toEqual(DEFAULT_PRESENTATION_SETTINGS);
  });
});
