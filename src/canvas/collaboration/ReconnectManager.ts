export class ReconnectManager {
  private attempts = 0;
  private timer: number | null = null;

  scheduleReconnect(fn: () => void): void {
    if (this.timer !== null) return;
    const delay = Math.min(10000, 500 * Math.pow(2, this.attempts));
    this.attempts += 1;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      fn();
    }, delay);
  }

  reset(): void {
    this.attempts = 0;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
