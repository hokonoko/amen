// AMEN — per-ring signal tap. Four mono inputs, one post per 256 frames.
// Every block carries its exact start frame so the display can place samples
// on the ring without polling jitter.
const BLOCK = 256;
const INPUTS = 4;

class AmenTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.n = 0;
    this.zero = new Float32Array(BLOCK);
    this.buf = [];
    for (let i = 0; i < INPUTS; i++) this.buf.push(new Float32Array(BLOCK));
  }

  process(inputs, outputs) {
    const q = outputs[0][0].length;
    for (let i = 0; i < INPUTS; i++) {
      const inp = inputs[i];
      const src = inp && inp[0] ? inp[0] : this.zero;
      this.buf[i].set(src.subarray(0, q), this.n);
    }
    this.n += q;
    if (this.n >= BLOCK) {
      const f = currentFrame + q - this.n;
      const ch = this.buf.map((b) => b.slice());
      this.port.postMessage({ f, ch }, ch.map((c) => c.buffer));
      this.n = 0;
    }
    for (let c = 0; c < outputs[0].length; c++) outputs[0][c].fill(0);
    return true;
  }
}

registerProcessor('amen-tap', AmenTap);
