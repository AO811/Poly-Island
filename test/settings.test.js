import { describe, it, expect } from 'vitest';
import { sanitizeSettings, DEFAULTS } from '../src/settings.js';

describe('settings', () => {
  it('keeps valid values', () => {
    const s = { quality: 'low', volume: 0.3, sensitivity: 2, dayLength: 720, headBob: false, showFps: true };
    expect(sanitizeSettings(s)).toEqual(s);
  });

  it('replaces anything the game would choke on with the default', () => {
    const s = sanitizeSettings({
      quality: 'ultra',
      volume: 'loud',
      sensitivity: 99,
      dayLength: 5,
      headBob: 'yes',
      extra: 1,
    });
    expect(s.quality).toBe(DEFAULTS.quality);
    expect(s.volume).toBe(DEFAULTS.volume);
    expect(s.sensitivity).toBe(2.5); // clamped to the slider's range
    expect(s.dayLength).toBe(DEFAULTS.dayLength);
    expect(s.headBob).toBe(DEFAULTS.headBob);
    expect(s).not.toHaveProperty('extra');
  });

  it("doesn't mistake built-in object names for quality presets", () => {
    expect(sanitizeSettings({ quality: 'toString' }).quality).toBe('auto');
  });

  it('copes with no saved settings at all', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULTS);
  });
});
