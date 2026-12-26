import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useGeolocation } from './useGeolocation';

describe('useGeolocation privacy', () => {
  const originalGeolocation = navigator.geolocation;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
    vi.restoreAllMocks();
  });

  it('does not persist precise coordinates and removes the legacy location key', async () => {
    localStorage.setItem('lastKnownLocation', JSON.stringify({
      latitude: 35.123456,
      longitude: 126.987654,
      accuracy: 10,
      timestamp: Date.now(),
    }));

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          success({
            coords: {
              latitude: 35.145961,
              longitude: 126.923701,
              accuracy: 12,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          } as GeolocationPosition);
        },
      },
    });

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const { result } = renderHook(() => useGeolocation());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.location?.latitude).toBe(35.145961);
    expect(result.current.location?.longitude).toBe(126.923701);
    expect(localStorage.getItem('lastKnownLocation')).toBeNull();
    expect(setItemSpy).not.toHaveBeenCalledWith('lastKnownLocation', expect.any(String));
  });
});

describe('useGeolocation fallback', () => {
  const originalGeolocation = navigator.geolocation;
  const originalMaxTouchPoints = navigator.maxTouchPoints;
  const originalTouchStart = Object.getOwnPropertyDescriptor(window, 'ontouchstart');
  let resolvePosition: PositionCallback;
  let rejectPosition: PositionErrorCallback;

  beforeEach(() => {
    vi.useFakeTimers();
    // 앞선 테스트가 남긴 마지막 위치(30분까지 유효)의 영향을 받지 않게 시간을 넘긴다
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    // jsdom에는 ontouchstart가 있어 휴대폰으로 인식되므로 PC 환경으로 맞춘다
    Reflect.deleteProperty(window, 'ontouchstart');
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        // 권한 창에 답하지 않은 상태: 아무 콜백도 오지 않는다
        getCurrentPosition: (success: PositionCallback, error: PositionErrorCallback) => {
          resolvePosition = success;
          rejectPosition = error;
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalTouchStart) Object.defineProperty(window, 'ontouchstart', originalTouchStart);
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: originalGeolocation });
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: originalMaxTouchPoints });
  });

  it('shows the default location within 6 seconds while the permission prompt is unanswered', () => {
    const { result } = renderHook(() => useGeolocation());
    act(() => { vi.advanceTimersByTime(5900); });
    expect(result.current.isLoading).toBe(true);

    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.location?.latitude).toBe(37.5663);
    expect(result.current.error?.type).toBe('TIMEOUT');
  });

  it('switches to the real location when permission is granted after the fallback', () => {
    const { result } = renderHook(() => useGeolocation());
    act(() => { vi.advanceTimersByTime(7000); });
    act(() => {
      resolvePosition({
        coords: { latitude: 35.1, longitude: 129.0, accuracy: 20 },
        timestamp: Date.now(),
      } as GeolocationPosition);
    });
    expect(result.current.location?.latitude).toBe(35.1);
    expect(result.current.error).toBeNull();
  });

  it('keeps the default location and explains when permission is denied after the fallback', () => {
    const { result } = renderHook(() => useGeolocation());
    act(() => { vi.advanceTimersByTime(7000); });
    const shown = result.current.location;
    act(() => {
      rejectPosition({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
    });
    expect(result.current.location).toBe(shown);
    expect(result.current.error?.type).toBe('PERMISSION_DENIED');
  });
});
