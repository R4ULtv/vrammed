// Reads the header of real GGUF files on Hugging Face (range requests, no full download)
// and splits the bytes into: experts, lookup tables that are not read in full per token, and everything else.

/** A value in a header. Long lists are only counted. */
type Value = number | boolean | string | Value[];
interface Tensor {
  name: string;
  dims: number[];
  type: number;
  bytes: number;
}
interface Header {
  kv: Record<string, Value>;
  tensors: Tensor[];
}
/** What a model is made of. Sizes in GB. */
export interface Layout {
  arch: string;
  layers: number;
  experts: number;
  used: number;
  tied: boolean;
  ctx: number;
  params: number;
  total: number;
  exps: number;
  tok: number;
  tables: number;
  readOther: number;
  readExps: number;
  tableParams: number;
  /** Bytes of 16-bit context a token, and GB that do not grow. */
  kvTok: number;
  kvFixed: number;
  /** Tensor types missing from the table below. */
  unknown: number[];
}

/** Tensor type to block size and bytes per block. */
const T: Record<number, [size: number, bytes: number]> = {
  0: [1, 4],
  1: [1, 2],
  2: [32, 18],
  3: [32, 20],
  6: [32, 22],
  7: [32, 24],
  8: [32, 34],
  10: [256, 84],
  11: [256, 110],
  12: [256, 144],
  13: [256, 176],
  14: [256, 210],
  15: [256, 292],
  16: [256, 66],
  17: [256, 74],
  18: [256, 98],
  19: [256, 50],
  20: [32, 18],
  21: [256, 110],
  22: [256, 82],
  23: [256, 136],
  24: [1, 1],
  25: [1, 2],
  26: [1, 4],
  27: [1, 8],
  28: [1, 8],
  29: [256, 56],
  30: [1, 2],
  34: [256, 54],
  35: [256, 66],
  39: [32, 17],
  40: [16, 9],
  42: [64, 18],
  43: [32, 33], // 40, 42 and 43 derived from real file sizes
};
class Short extends Error {}
function parse(buf: Buffer): Header {
  let o = 0;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const need = (n: number) => {
    if (o + n > buf.length) throw new Short();
  };
  const u32 = () => {
    need(4);
    const v = dv.getUint32(o, true);
    o += 4;
    return v;
  };
  const u64 = () => {
    need(8);
    const v = Number(dv.getBigUint64(o, true));
    o += 8;
    return v;
  };
  const str = () => {
    const n = u64();
    need(n);
    const s = buf.toString('utf8', o, o + n);
    o += n;
    return s;
  };
  const val = (t: number): Value => {
    switch (t) {
      case 0:
        need(1);
        return buf[o++];
      case 1:
        need(1);
        return buf.readInt8(o++);
      case 7:
        need(1);
        return !!buf[o++];
      case 2:
        need(2);
        o += 2;
        return dv.getUint16(o - 2, true);
      case 3:
        need(2);
        o += 2;
        return dv.getInt16(o - 2, true);
      case 4:
        return u32();
      case 5:
        need(4);
        o += 4;
        return dv.getInt32(o - 4, true);
      case 6:
        need(4);
        o += 4;
        return dv.getFloat32(o - 4, true);
      case 8:
        return str();
      case 10:
        return u64();
      case 11:
        need(8);
        o += 8;
        return Number(dv.getBigInt64(o - 8, true));
      case 12:
        need(8);
        o += 8;
        return dv.getFloat64(o - 8, true);
      case 9: {
        const et = u32(),
          n = u64(),
          keep = n <= 512,
          a: Value[] = [];
        for (let i = 0; i < n; i++) {
          const v = val(et);
          if (keep) a.push(v);
        }
        return keep ? a : `[${n}]`;
      }
      default:
        throw new Error('unknown gguf value type ' + t);
    }
  };
  if (buf.toString('latin1', 0, 4) !== 'GGUF') throw new Error('not GGUF');
  o = 4;
  u32();
  const nt = u64(),
    nk = u64(),
    kv: Header['kv'] = {};
  for (let i = 0; i < nk; i++) {
    const k = str();
    kv[k] = val(u32());
  }
  const tensors: Tensor[] = [];
  for (let i = 0; i < nt; i++) {
    const name = str(),
      nd = u32();
    let ne = 1;
    const dims: number[] = [];
    for (let d = 0; d < nd; d++) {
      const x = u64();
      dims.push(x);
      ne *= x;
    }
    const type = u32();
    u64();
    const s = T[type];
    tensors.push({ name, dims, type, bytes: s ? (ne / s[0]) * s[1] : NaN });
  }
  return { kv, tensors };
}
export async function readHeader(repo: string, path: string): Promise<Header> {
  const url = `https://huggingface.co/${repo}/resolve/main/${path}`;
  for (let size = /-0*(?!1-)\d+-of-/.test(path) ? 1e6 : 12e6; size <= 200e6; size *= 2.5) {
    const r = await fetch(url, { headers: { Range: `bytes=0-${Math.floor(size)}` } });
    if (!r.ok) throw new Error(`${r.status} ${repo}/${path}`);
    try {
      return parse(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      if (!(e instanceof Short)) throw e;
    }
  }
  throw new Error('header too large ' + path);
}
export async function layout(repo: string, paths: string[]): Promise<Layout> {
  const hs = await Promise.all(paths.map((p) => readHeader(repo, p)));
  const kv: Header['kv'] = Object.assign({}, ...hs.map((h) => h.kv).reverse()),
    ts = hs.flatMap((h) => h.tensors),
    arch = String(kv['general.architecture']);
  const raw = (k: string): Value | undefined => kv[`${arch}.${k}`],
    /** A plain number from the header, or undefined where it holds a list or nothing. */
    g = (k: string) => {
      const v = raw(k);
      return typeof v === 'number' ? v : undefined;
    },
    /** One that every file must have. */
    must = (k: string) => {
      const v = g(k);
      if (v === undefined) throw new Error(`${repo}: no ${k} in the header`);
      return v;
    };
  // Inkling 2 Mini repeats some of its layers and names them; Nanbeige repeats them all and gives only the number of times.
  const loops = g('loop.count') || g('num_loops') || 1,
    ls = g('loop.start') ?? 0,
    le = g('loop.end') ?? (g('num_loops') ? must('block_count') : 0);
  const rep = (t: Tensor) => {
    const m = /^blk\.(\d+)\./.exec(t.name);
    return loops > 1 && m && +m[1] >= ls && +m[1] < le ? loops : 1;
  };
  const sum = (f: (t: Tensor) => boolean, w: (t: Tensor) => number = () => 1) =>
    ts.filter(f).reduce((a, t) => a + t.bytes * w(t), 0) / 1e9;
  const tied = !ts.some((t) => t.name === 'output.weight');
  const isExp = (t: Tensor) => /_exps\b/.test(t.name),
    isTok = (t: Tensor) => t.name === 'token_embd.weight',
    isTable = (t: Tensor) => t.name === 'per_layer_token_embd.weight';
  // KV cache: bytes per token of context for layers that grow, plus a fixed part for sliding-window layers
  const n = must('block_count') - (g('nextn_predict_layers') || 0),
    /** One number for all layers, or a list with one for each. */
    ofLayer = (k: string, i: number) => {
      const v = raw(k);
      return Array.isArray(v) ? Number(v[i]) : must(k);
    };
  const interval = g('full_attention_interval'),
    swa = g('attention.sliding_window'),
    pat = raw('attention.sliding_window_pattern'),
    shared = g('attention.shared_kv_layers') || 0;
  // Sparse attention also keeps index keys next to the context: one row a token, or two (raw and pooled) where the index is compressed.
  const index =
    (g('attention.indexer.key_length') || 0) * (raw('attention.compress_ratios') ? 2 : 1);
  let kvTok = 0,
    kvFixed = 0;
  for (let i = 0; i < n - shared; i++) {
    const heads = ofLayer('attention.head_count_kv', i),
      r = loops > 1 && i >= ls && i < le ? loops : 1;
    if (interval && (i + 1) % interval) continue; // linear-attention layer: small constant state
    const local = swa && (Array.isArray(pat) ? pat[i] : i % 2 === 0);
    const k = (local && g('attention.key_length_swa')) || must('attention.key_length'),
      v = (local && g('attention.value_length_swa')) || must('attention.value_length');
    const b = (heads * (k + v) + (heads ? index : 0)) * 2 * r;
    if (local) kvFixed += (b * swa) / 1e9;
    else kvTok += b;
  }
  // DeepSeek V4.1 shares a compressed context between layers. The header does not give its size, so this is the documented figure:
  // 1,790 bytes per token in 8-bit (github.com/MiaAI-Lab/DeepSeek-V4.1-Flash-1214-2x-DGX-Sparks), written here as 16-bit like the rest.
  if (arch === 'deepseek41') {
    kvTok = 3377;
    kvFixed = 0.005;
  }
  // ERNIE 5.5 keeps most layers' context at 1/128 of its length, which the header does not say plainly. Basalt documents 8.7 KB per token in 16-bit.
  if (arch === 'ernie5_5') {
    kvTok = 8909;
    kvFixed = 0.007;
  }
  // GLM-5.4 keeps one compressed context per pass, and works the values out from it. The second pass of its repeated layers has its own,
  // next to a small window, but reuses the index of the first. Only the layers marked in the header keep index keys.
  if (arch === 'glm-loop') {
    const types = raw('attention.indexer.types'),
      indexed = Array.isArray(types) ? types.filter(Boolean).length : n;
    kvTok = ((n + (le - ls) * (loops - 1)) * must('attention.key_length') + indexed * index) * 2;
    kvFixed = 0;
  }
  const mtp = (t: Tensor) => {
    const m = /^blk\.(\d+)\./.exec(t.name);
    return !!m && +m[1] >= n;
  }; // draft layer, idle in normal generation
  const other = (t: Tensor) => !isExp(t) && !isTable(t) && !mtp(t) && (tied || !isTok(t));
  return {
    arch,
    layers: n,
    experts: g('expert_count') || 0,
    used: g('expert_used_count') || 0,
    tied,
    ctx: must('context_length'),
    params: ts.reduce((a, t) => a + t.dims.reduce((x, y) => x * y, 1), 0),
    total: sum(() => true),
    exps: sum(isExp),
    tok: sum(isTok),
    tables: sum(isTable),
    readOther: sum(other, rep),
    readExps:
      sum((t) => isExp(t) && !mtp(t), rep) *
      ((g('expert_used_count') || 0) / (g('expert_count') || 1)), // bytes read per generated token
    tableParams: ts.filter(isTable).reduce((a, t) => a + t.dims.reduce((x, y) => x * y, 1), 0),
    kvTok,
    kvFixed,
    unknown: [...new Set(ts.filter((t) => !(t.bytes >= 0)).map((t) => t.type))],
  };
}
