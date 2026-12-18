/* Background cut-out (MODNet, run by ONNX Runtime). Runs in a worker so the page stays responsive. */
importScripts('ort.wasm.min.js');
const here = self.location.href.replace(/[^/]*$/, '');
let session;
const SIZES = { 'ort-wasm-simd-threaded.wasm': 11246032, 'matte.onnx': 12991800 };
async function get(name, done) {
  const r = await fetch(here + name);
  if (!r.ok) throw new Error(name + ' ' + r.status);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); done(b.length); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done: end, value } = await rd.read(); if (end) break; parts.push(value); n += value.length; done(n); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function load() {
  const got = {}, total = Object.values(SIZES).reduce((a, b) => a + b, 0);
  const tell = k => n => { got[k] = n; postMessage({ progress: Object.values(got).reduce((a, b) => a + b, 0) / total }); };
  const [wasm, model] = await Promise.all(Object.keys(SIZES).map(k => get(k, tell(k))));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.wasmPaths = { mjs: here + 'ort-wasm-simd-threaded.mjs' };
  return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
}
onmessage = async e => {
  const { id, w, h, data } = e.data;
  try {
    session = session || load();
    let s; try { s = await session; } catch (x) { session = null; throw x; }
    postMessage({ progress: 1 });
    const n = w * h, x = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = data[i * 4 + c] / 127.5 - 1;
    const r = await s.run({ input: new ort.Tensor('float32', x, [1, 3, h, w]) });
    const a = r.output.data, out = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i++) out[i] = a[i] * 255;
    postMessage({ id, alpha: out }, [out.buffer]);
  } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
