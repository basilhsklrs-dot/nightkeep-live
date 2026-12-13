// Placeholder (σιωπή) με την τελική υπογραφή του 0.6. Θα αντικατασταθεί.
export function createAudio() {
  let muted = false, current = null;
  return {
    unlock() {}, music(n) { current = n ?? null; }, sfx() {}, engine() {}, fireLoop() {},
    setMuted(b) { muted = !!b; }, suspend() {}, resume() {},
    get muted() { return muted; }, get current() { return current; },
  };
}
