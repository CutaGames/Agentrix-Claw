/**
 * The weather line of the first words never opens the system location dialog (emulator, 11-22: a location dialog on
 * first run with nothing said before it). It uses the location only where the phone already allows it. Settling in
 * Aeon, which the owner starts with a tap, still asks.
 */
import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const mockLocation: Record<string, any> = {
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Low: 2 },
};
jest.mock('expo-location', () => mockLocation, { virtual: true });

import { getCurrentLocation, getWeatherGarnish } from '../onboarding/weatherGarnish';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const HERE = { coords: { latitude: 31.2, longitude: 121.5 } };
const fetchMock: any = jest.fn();
const realFetch = (globalThis as any).fetch;

beforeEach(() => {
  jest.clearAllMocks();
  mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
  mockLocation.getLastKnownPositionAsync.mockResolvedValue(HERE);
  mockLocation.getCurrentPositionAsync.mockResolvedValue(HERE);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ current: { temperature_2m: 21.4, weather_code: 61, is_day: 1 } }) });
  (globalThis as any).fetch = fetchMock;
});

afterAll(() => {
  (globalThis as any).fetch = realFetch;
});

describe('the weather line of the first words', () => {
  it('says nothing and asks nothing while the phone has not been allowed to use the location', async () => {
    for (const status of ['undetermined', 'denied']) {
      mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ status });
      expect(await getWeatherGarnish()).toBeNull();
    }
    expect(mockLocation.getForegroundPermissionsAsync).toHaveBeenCalledTimes(2);
    expect(mockLocation.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    // No location is read and no weather is fetched for it either.
    expect(mockLocation.getLastKnownPositionAsync).not.toHaveBeenCalled();
    expect(mockLocation.getCurrentPositionAsync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('adds the line where the location is already allowed, still without asking', async () => {
    mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    expect(await getWeatherGarnish()).toBe('你那边好像在下雨,出门记得带伞。(现在约 21℃)');
    expect(await getWeatherGarnish(undefined, 'en')).toBe("It looks like rain where you are. Take an umbrella if you go out. It's about 21°C now.");
    expect(mockLocation.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(String(fetchMock.mock.calls[0][0])).toContain('latitude=31.2&longitude=121.5');
  });

  it('is what the first words call, with nothing of their own that asks', () => {
    const firstWords = read('src/components/onboarding/steps/FirstWordsStep.tsx');
    expect(firstWords).toContain('getWeatherGarnish(undefined, language)');
    expect(firstWords).not.toMatch(/requestForegroundPermissionsAsync|getCurrentLocation\(/);
    expect(read('src/services/onboarding/weatherGarnish.ts')).toContain('getLocation: () => getCurrentLocation({ ask: false }),');
  });
});

describe('a location the owner asked for with a tap', () => {
  it('still opens the system dialog', async () => {
    mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    expect(await getCurrentLocation()).toEqual({ lat: 31.2, lng: 121.5 });
    mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    expect(await getCurrentLocation()).toBeNull();
    expect(mockLocation.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(2);
    expect(mockLocation.getForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('is how settling in Aeon reads it, after 「在我所在的位置圈一块地」', () => {
    const settle = read('src/components/onboarding/steps/SettleAeonStep.tsx');
    expect(settle).toContain('withTimeout(getCurrentLocation(), LOCATION_TIMEOUT_MS)');
    expect(settle).toContain('在我所在的位置圈一块地');
  });
});
