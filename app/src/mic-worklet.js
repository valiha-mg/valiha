// AudioWorklet of mic.js: sends the microphone samples to the main thread in blocks of SIZE samples,
// with no gap and no overlap. Each message is { block: Float32Array, first: index of its first sample }.
const SIZE = 1024;

registerProcessor('mic-blocks', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(SIZE);
    this.n = 0;
    this.first = 0;
  }

  process([input]) {
    const ch = input[0]; // No channel before the stream starts: no samples to send.
    if (!ch) return true;
    for (let j = 0; j < ch.length; j++) {
      if (this.n === 0) this.first = currentFrame + j;
      this.block[this.n++] = ch[j];
      if (this.n === SIZE) {
        this.port.postMessage({ block: this.block, first: this.first }, [this.block.buffer]);
        this.block = new Float32Array(SIZE);
        this.n = 0;
      }
    }
    return true;
  }
});
