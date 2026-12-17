export const WARNING_SECONDS = 5;

/** Tick at second boundaries. Stopping returns the exact time left for a later resume. */
export function startCountdown(milliseconds: number, tick: (seconds: number) => void) {
  const deadline = performance.now() + milliseconds;
  const remaining = () => Math.max(0, deadline - performance.now());
  let timer: ReturnType<typeof setTimeout>;
  function update() {
    const ms = remaining();
    const seconds = Math.ceil(ms / 1000);
    tick(seconds);
    if (seconds > 0) timer = setTimeout(update, Math.ceil(ms - (seconds - 1) * 1000));
  }
  update();
  return () => {
    clearTimeout(timer);
    return remaining();
  };
}
