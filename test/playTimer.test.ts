import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {startCountdown, startScoreExample} from '../client/src/playTimer.ts';

describe('Play question timer', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('displays the full limit, then rounds up until time runs out exactly once', () => {
    const tick = vi.fn();
    startCountdown(6000, tick);
    vi.advanceTimersByTime(999);
    expect(tick.mock.calls).toEqual([[6]]);
    vi.advanceTimersByTime(5000);
    expect(tick.mock.calls).toEqual([[6], [5], [4], [3], [2], [1]]);
    vi.advanceTimersByTime(10000);
    expect(tick.mock.calls).toEqual([[6], [5], [4], [3], [2], [1], [0]]);
  });

  it('keeps the fraction of a second while the quit dialog is open', () => {
    const tick = vi.fn();
    const pause = startCountdown(120000, tick);
    vi.advanceTimersByTime(1250);
    const remaining = pause();
    expect(remaining).toBe(118750);
    vi.advanceTimersByTime(130000);
    expect(tick.mock.calls).toEqual([[120], [119]]);
    startCountdown(remaining, tick);
    vi.advanceTimersByTime(749);
    expect(tick).toHaveBeenLastCalledWith(119);
    vi.advanceTimersByTime(1);
    expect(tick).toHaveBeenLastCalledWith(118);
  });

  it('skips missed ticks after a delayed callback instead of extending the limit', () => {
    const tick = vi.fn();
    startCountdown(10000, tick);
    vi.spyOn(performance, 'now').mockReturnValueOnce(8250);
    vi.advanceTimersByTime(1000);
    expect(tick.mock.calls).toEqual([[10], [2]]);
  });

  it('counts down the example from ten, briefly shows zero, then starts over', () => {
    const tick = vi.fn();
    const stop = startScoreExample(tick);
    vi.advanceTimersByTime(10_999);
    expect(tick.mock.calls.flat()).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    vi.advanceTimersByTime(1001);
    expect(tick.mock.calls.slice(-2)).toEqual([[10], [9]]);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([3500, 10500])('cancels the example when the host starts at %i ms', (at) => {
    const tick = vi.fn();
    const stop = startScoreExample(tick);
    vi.advanceTimersByTime(at);
    stop();
    tick.mockClear();
    vi.advanceTimersByTime(30_000);
    expect(tick).not.toHaveBeenCalled();
  });
});
