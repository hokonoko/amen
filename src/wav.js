// AMEN — WAV encoding. The encoder runs in a Blob worker: re-interleaving
// several MB of PCM on the main thread would drop frames mid-performance.

const WORKER_SRC = [
  'let sampleRate = 44100;',
  'self.onmessage = (e) => {',
  '  sampleRate = e.data.sr;',
  '  const L = e.data.L, R = e.data.R, n = L.length;',
  '  const out = new ArrayBuffer(44 + n * 4);',
  '  const dv = new DataView(out);',
  "  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };",
  "  ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE');",
  "  ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);",
  '  dv.setUint16(22, 2, true); dv.setUint32(24, sampleRate, true);',
  '  dv.setUint32(28, sampleRate * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);',
  "  ws(36, 'data'); dv.setUint32(40, n * 4, true);",
  '  let peak = 0;',
  '  for (let i = 0; i < n; i++) {',
  '    let l = L[i], r = R[i];',
    '    if (l > 1) l = 1; else if (l < -1) l = -1;',
    '    if (r > 1) r = 1; else if (r < -1) r = -1;',
    '    const al = Math.abs(l), ar = Math.abs(r);',
    '    if (al > peak) peak = al;',
    '    if (ar > peak) peak = ar;',
    '    dv.setInt16(44 + i * 4, Math.round(l * 32767), true);',
    '    dv.setInt16(46 + i * 4, Math.round(r * 32767), true);',
  '  }',
  '  self.postMessage({ ok: true, buffer: out, peak }, [out]);',
  '};',
].join('\n');

function encodeOnMainThread(L, R, sr) {
  const n = L.length;
  const out = new ArrayBuffer(44 + n * 4);
  const dv = new DataView(out);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE');
  ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, 2, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
  ws(36, 'data'); dv.setUint32(40, n * 4, true);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const l = L[i] > 1 ? 1 : L[i] < -1 ? -1 : L[i];
    const r = R[i] > 1 ? 1 : R[i] < -1 ? -1 : R[i];
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    dv.setInt16(44 + i * 4, Math.round(l * 32767), true);
    dv.setInt16(46 + i * 4, Math.round(r * 32767), true);
  }
  return { buffer: out, peak };
}

export function encodeWav(take) {
  const { L, R, sr } = take;
  return new Promise((resolve, reject) => {
    const fallback = () => {
      try {
        const { buffer, peak } = encodeOnMainThread(L, R, sr);
        resolve({ blob: new Blob([buffer], { type: 'audio/wav' }), peak });
      } catch (err) { reject(err); }
    };
    let worker;
    try {
      worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
    } catch { fallback(); return; }
    const timer = setTimeout(() => { worker.terminate(); fallback(); }, 15000);
    worker.onerror = () => { clearTimeout(timer); worker.terminate(); fallback(); };
    worker.onmessage = (e) => {
      clearTimeout(timer); worker.terminate();
      if (e.data && e.data.ok) resolve({ blob: new Blob([e.data.buffer], { type: 'audio/wav' }), peak: e.data.peak });
      else fallback();
    };
    worker.postMessage({ L: L.slice(), R: R.slice(), sr });
  });
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
