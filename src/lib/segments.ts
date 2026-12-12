import { handsRaised } from './sequence'
import type { Frame } from './types'

/**
 * Cuts live video into signs the way the dataset videos are filmed: a sign starts when a hand
 * comes up into signing space and ends when the hands go back down (or out of view) for a
 * moment. Each finished stretch is handed to onSegment to be recognised as a whole.
 */
export class SegmentWatcher {
  private frames: Frame[] = []
  private active = false
  private quiet = 0

  constructor(
    private onSegment: (frames: Frame[]) => void,
    private endAfter = 8, // frames with hands down before the sign counts as finished (~1/4 s)
    private minFrames = 10,
    private maxFrames = 180, // ~6 s: give up on very long stretches (e.g. long fingerspelling)
  ) {}

  /** True while a sign is being watched. */
  get watching() {
    return this.active
  }

  get length() {
    return this.frames.length
  }

  push(f: Frame) {
    const up = handsRaised(f)
    if (!this.active) {
      if (!up) return
      this.active = true
      this.frames = [f]
      this.quiet = 0
      return
    }
    this.frames.push(f)
    this.quiet = up ? 0 : this.quiet + 1
    if (this.quiet >= this.endAfter || this.frames.length >= this.maxFrames) {
      const seg = this.frames.slice(0, this.frames.length - this.quiet)
      const tooLong = this.frames.length >= this.maxFrames
      this.reset()
      if (seg.length >= this.minFrames && !tooLong) this.onSegment(seg)
    }
  }

  reset() {
    this.active = false
    this.frames = []
    this.quiet = 0
  }
}
