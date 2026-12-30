/**
 * The sound of an alert. The page makes it, because Chrome on a Mac shows an
 * alert with none. It is two short notes and no file, so nothing is loaded.
 */

/** How long to wait for the browser to allow a sound, in milliseconds. One that does not allow it never says so. */
const PATIENCE = 500;
/** Each note: how high, in hertz, and when it starts, in seconds. */
const NOTES = [
  [660, 0],
  [880, 0.14],
] as const;
const LENGTH = 0.3;
const LOUDNESS = 0.2;

/**
 * Plays it, and returns whether it did. A browser allows no sound from a page
 * that the user has not pressed anything in since it was loaded.
 */
export async function playSound(): Promise<boolean> {
  let audio: AudioContext | undefined;
  try {
    audio = new AudioContext();
    await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
    if (audio.state !== "running") throw new Error("the browser allows no sound");
    const { currentTime: now, destination } = audio;
    const notes = NOTES.map(([pitch, after]) => {
      const note = new OscillatorNode(audio!, { frequency: pitch });
      const gain = new GainNode(audio!, { gain: 0 });
      // It rises and fades, because a tone that starts or stops at once clicks.
      gain.gain.setValueAtTime(0, now + after);
      gain.gain.linearRampToValueAtTime(LOUDNESS, now + after + 0.02);
      gain.gain.linearRampToValueAtTime(0, now + after + LENGTH);
      note.connect(gain).connect(destination);
      note.start(now + after);
      note.stop(now + after + LENGTH);
      return note;
    });
    const playing = audio;
    notes.at(-1)!.onended = () => void playing.close();
    return true;
  } catch {
    void audio?.close().catch(() => undefined);
    return false;
  }
}
