// Gleichheits-Test: rechnet der Browser-Code exakt wie LightGBM im Training?
import fs from 'fs';
import { predict, prepare, F } from '../src/ai/core.js';
const [,, cache, models] = process.argv;
const { id } = JSON.parse(fs.readFileSync(`${cache}/chk.json`, 'utf8'));
const s = JSON.parse(fs.readFileSync(`${models}/snap_${id}.json`, 'utf8')); prepare(s.long); prepare(s.short);
const X = new Float32Array(fs.readFileSync(`${cache}/chk_X.f32`).buffer.slice(0)), P = new Float64Array(fs.readFileSync(`${cache}/chk_P.f64`).buffer.slice(0));
const W = s.F || F, n = X.length / W; let mx = 0;
for (let i = 0; i < n; i++) { mx = Math.max(mx, Math.abs(predict(s.long, X, i, W) - P[i]), Math.abs(predict(s.short, X, i, W) - P[n + i])); }
console.log(`Zeilen ${n}, größte Abweichung ${mx.toExponential(2)}`); if (mx > 1e-4) process.exit(1);
