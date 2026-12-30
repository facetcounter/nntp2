import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { playSound } from "./alertSound.ts";

/** What stands in for the browser's sound, and the notes that were started. */
let allowed = true;
let contexts: Audio[] = [];
let notes: Note[] = [];

class Audio {
  state = "suspended";
  currentTime = 5;
  destination = {};
  close = vi.fn(() => Promise.resolve());
  constructor() {
    contexts.push(this);
  }
  resume(): Promise<void> {
    if (!allowed) return new Promise(() => undefined);
    this.state = "running";
    return Promise.resolve();
  }
}
class Node {
  gain = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  connect = vi.fn((to: unknown) => to);
}
class Note extends Node {
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  constructor() {
    super();
    notes.push(this);
  }
}

beforeEach(() => {
  allowed = true;
  contexts = [];
  notes = [];
  vi.stubGlobal("AudioContext", Audio);
  vi.stubGlobal("OscillatorNode", Note);
  vi.stubGlobal("GainNode", Node);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("it plays two notes, one after the other, and then lets the sound go", async () => {
  expect(await playSound()).toBe(true);
  expect(notes.map((n) => n.start.mock.calls)).toEqual([[[5]], [[5.14]]]);
  expect(notes.every((n) => n.stop.mock.calls.length === 1)).toBe(true);
  expect(contexts[0]!.close).not.toHaveBeenCalled();
  notes[1]!.onended!();
  expect(contexts[0]!.close).toHaveBeenCalledTimes(1);
});

test("a browser that allows no sound never answers, and it gives up", async () => {
  vi.useFakeTimers();
  allowed = false;
  const played = playSound();
  await vi.advanceTimersByTimeAsync(500);
  expect(await played).toBe(false);
  expect(notes).toEqual([]);
  expect(contexts[0]!.close).toHaveBeenCalledTimes(1);
});

test("a browser that has no sound is no error", async () => {
  vi.stubGlobal("AudioContext", undefined);
  expect(await playSound()).toBe(false);
});
