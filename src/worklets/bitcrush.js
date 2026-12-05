// AMEN — bitcrusher (bit depth + sample-rate reduction).
// AudioParam "amount" 0..1. 0 = bit-exact bypass. The parameter is k-rate; the
// processor smooths it per sample so pressing / releasing never zippers.
class AmenBitcrush extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.amt = [0, 0];
    this.held = [0, 0];
    this.phase = [0, 0];
  }

  process(inputs, outputs, params) {
    const out = outputs[0];
    const inp = inputs[0];
    const target = params.amount[0];
    const n = out[0].length;
    const src0 = inp && inp[0];
    if (!src0) {
      for (let c = 0; c < out.length; c++) out[c].fill(0);
      return true;
    }
    for (let c = 0; c < out.length; c++) {
      const src = inp[Math.min(c, inp.length - 1)];
      const dst = out[c];
      let amt = this.amt[c];
      let h = this.held[c];
      let k = this.phase[c];
      const settled = Math.abs(target - amt) < 1e-4;
      let q = 1;
      let hold = 1;
      if (settled) {
        amt = target;
        q = Math.pow(2, 15 - 13 * amt);
        hold = Math.max(1, Math.round(1 + 40 * amt * amt));
      }
      for (let i = 0; i < n; i++) {
        if (!settled) {
          amt += (target - amt) * 0.004;
          q = Math.pow(2, 15 - 13 * amt);
          hold = Math.max(1, Math.round(1 + 40 * amt * amt));
        }
        if (amt < 1e-4) {
          dst[i] = src[i];
          k = 0;
          continue;
        }
        if (k === 0) h = Math.round(src[i] * q) / q;
        dst[i] = h;
        if (++k >= hold) k = 0;
      }
      this.amt[c] = amt;
      this.held[c] = h;
      this.phase[c] = k;
    }
    return true;
  }
}

registerProcessor('amen-bitcrush', AmenBitcrush);
