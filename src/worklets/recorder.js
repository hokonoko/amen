// AMEN — one-take PCM recorder. Captures the stereo master, posts float chunks.
const BLOCK = 4096;

class AmenRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rec = false;
    this.blocks = [];
    this.len = 0;
    this.total = 0;
    this.port.onmessage = (e) => {
      const cmd = e.data && e.data.cmd;
      if (cmd === 'start') {
        this.rec = true;
        this.total = 0;
      } else if (cmd === 'stop') {
        this.rec = false;
        this.flush();
        this.port.postMessage({ cmd: 'done', frames: this.total });
      }
    };
  }

  flush() {
    if (!this.len) return;
    const n = this.len;
    const l = new Float32Array(n);
    const r = new Float32Array(n);
    let o = 0;
    for (const b of this.blocks) {
      l.set(b.l, o);
      r.set(b.r, o);
      o += b.l.length;
    }
    this.port.postMessage({ cmd: 'chunk', n, l, r }, [l.buffer, r.buffer]);
    this.blocks = [];
    this.len = 0;
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const q = out[0].length;
    if (this.rec) {
      const inp = inputs[0];
      const l = inp && inp[0] ? inp[0].slice() : new Float32Array(q);
      const r = inp && inp[1] ? inp[1].slice() : l.slice();
      this.blocks.push({ l, r });
      this.len += q;
      this.total += q;
      if (this.len >= BLOCK) this.flush();
    }
    for (let c = 0; c < out.length; c++) out[c].fill(0);
    return true;
  }
}

registerProcessor('amen-recorder', AmenRecorder);
