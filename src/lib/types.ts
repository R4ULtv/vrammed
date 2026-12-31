// The shapes of the data files, and of what the finder in run.ts works out from them.

export type EngineId =
  | 'llama.cpp'
  | 'vllm'
  | 'sglang'
  | 'mlx'
  | 'basalt'
  | 'strata'
  | 'tensorfold'
  | 'hyperflare';
export type Vendor = 'nvidia' | 'nvidia-uma' | 'amd' | 'amd-apu' | 'intel' | 'apple';
/** Bits a number of the context is stored in. */
export type KvBits = 16 | 8 | 4;
/** Versions of similar size: Q4 covers every file around 4 bits. */
export type Tier = 'full' | `Q${string}`;
/** The low and the high end of a range. */
export type Span = [low: number, high: number];

// ---- data/models.json ----

/** One file to download, and where its bytes go. All sizes in GB. */
export interface ModelFile {
  q: string;
  gb: number;
  /** Bits per weight, lookup tables not counted. */
  bits?: number;
  /** Experts, of which only some are read for each word. */
  exps: number;
  /** What can stay outside VRAM at little cost: word and lookup tables. */
  cpuOnly: number;
  /** Read for every word, experts apart. */
  readOther: number;
  readExps: number;
  /** Where it is on Hugging Face, when it is not in the model's GGUF repository. */
  repo?: string;
}
export interface Quant extends ModelFile {
  bits: number;
}
export interface Score {
  value: number;
  version: string;
  name: string;
  url: string;
  /** The same model with other thinking settings. */
  other?: { name: string; index: number }[];
  /** From the previous version of the index. */
  older?: boolean;
}
/** What the speed and memory maths need to know about a model. */
export interface Network {
  params: number;
  ctx: number;
  moe: boolean;
  layers: number;
  /** Bytes of 16-bit context a token. */
  kvTok: number;
  /** GB of context that do not grow. */
  kvFixed: number;
  /** Released already compressed: true, or the names of those versions. */
  nativeQuant?: boolean | string[];
}
export interface Model extends Network {
  id: string;
  name: string;
  maker: string;
  /** The day it came out, as 2026-12-18. */
  released: string;
  /** The day its maker last replaced it with a better build under the same name. */
  updated?: string;
  /** The id of a listed model that made this one pointless. It keeps its page, but the home page leaves it out. */
  supersededBy?: string;
  best: string;
  why: string;
  gguf: string;
  /** Where to find the changed llama.cpp its GGUF files need, as the official one does not open them yet. */
  fork?: string;
  omlx?: string;
  llamaperf?: string;
  ggml?: string;
  since?: string;
  score: Score | null;
  epoch: number | null;
  quants: Quant[];
  vllm: ModelFile[];
  mlx: Quant[];
}
export interface Named {
  name: string;
  value: number;
}
/** A model that is not ready for the list: its weights are not out, or nobody has tested it yet. */
export interface Waiting {
  id: string;
  name: string;
  maker: string;
  url: string;
  score: Score | null;
  /** What has to happen before it can join the list. */
  needs: string;
}
export interface ModelsFile {
  updated: string;
  rule: string;
  waiting: Waiting[];
  index: string;
  anchors: Named[];
  models: Model[];
}

// ---- data/hardware.json and data/prices.json ----

export interface Gpu {
  id: string;
  name: string;
  vendor: Vendor;
  vram: number;
  /** Memory bandwidth in GB/s. */
  bw: number;
  watts: number;
  /** Its page on GPU Sold. */
  sold: string | null;
  laptop?: boolean;
  old?: boolean;
}
/** A computer whose memory is shared between processor and graphics. */
export interface Unified {
  id: string;
  name: string;
  buy: string;
  vendor: Vendor;
  bw: number;
  memory: number[];
  sold?: string;
  /** Bandwidth where it depends on the memory size. */
  bwAt?: Record<string, number>;
  /** Several can be linked, and work as one. */
  link?: boolean;
}
export interface HardwareFile {
  note: string;
  gpus: Gpu[];
  unified: Unified[];
}
export interface Price {
  usd: number;
  kind: string;
  sales?: number;
  source: string;
  url: string;
  date: string;
}
export interface PricesFile {
  updated: string;
  currency: string;
  gpus: Record<string, Price | null>;
  unified: Record<string, Price | null>;
}

// ---- data/engines.json ----

export interface Engine {
  name: string;
  common?: boolean;
  url: string;
  about: string;
  /** Runs on every card of these makers, or only on the machines in `ids`. */
  vendors?: Vendor[];
  ids?: string[];
  /** Where its users' runs can be read. */
  runs?: string;
}
/** A Basalt file: its download, and what it holds in VRAM. */
export interface Pack {
  q: string;
  tier?: Tier;
  bits: number;
  gb: number;
  vram: number;
  /** Working memory in GB, where it was measured. */
  work?: number;
}
/** Speeds someone published for one setup, by kind of text. */
export interface Published {
  by?: string;
  url?: string;
  prose?: number;
  chat?: number;
  code?: number;
  structured?: number;
  needs?: string;
}
/** A complete TensorFold or Hyperflare setup its author measured. */
export interface Setup extends Pack, Published {
  engine: EngineId;
  gpu: string;
  n: number;
  /** Bytes of 8-bit context a token. */
  kv?: number;
  /** Its speed is `chat` where its author has that, else `prose`. */
  prose?: number;
  low?: number;
  url: string;
  by: string;
  /** The longest context it was built for, where that is less than the model's. */
  ctx?: number;
  /** Its quality loss is our estimate, not its author's. */
  est?: boolean;
}
/** A speed test by the maker of an engine or a setup. */
export interface Bench extends Published {
  engine: EngineId;
  model: string;
  gpu: string;
  n?: number;
  draft?: boolean;
  tier?: Tier;
  q?: string;
  chat: number;
  plain?: number;
  low?: number;
  high?: number;
  /** Published file size in GB, if different from our nearest listed version. */
  gb?: number;
  /** Part of the model was in system RAM. */
  spill?: boolean;
  /** GB of system RAM it says it needs, where that is more than the size of the file suggests. */
  ram?: number;
  url: string;
}
export interface LongRun {
  engine: EngineId;
  how: string;
  note?: string;
  rows: [length: string, tps: number][];
  url: string;
}
export interface EnginesFile {
  updated: string;
  engines: Record<EngineId, Engine>;
  packs: Partial<Record<string, Pack[]>>;
  context: Partial<Record<string, number>>;
  formats: Partial<Record<string, KvBits[]>>;
  long: Partial<Record<string, LongRun[]>>;
  bench: Bench[];
  setups: Partial<Record<string, Setup[]>>;
  /** Lookup tables that can stay outside VRAM. */
  table: Partial<Record<string, { text: string }>>;
  /** Context that can leave VRAM, on one engine. `keep`: the share of the speed that is left. */
  kv: Partial<Record<string, { engine?: EngineId; keep?: number; text: string; url: string }>>;
}

// ---- data/calibration.json, measured.json and quality-loss.json ----

export interface CardSpeed {
  /** Share of the rated bandwidth reached. */
  eff: number;
  /** Seconds a word on top, for ordinary models and for mixtures of experts. */
  dense: number;
  moe: number;
  setups?: number;
}
export interface Misses {
  setups: number;
  people: number;
  typical: number;
  range: Span;
}
/** What the speed and memory maths learnt from real runs. */
export interface Calibration {
  overhead: { base: number; perGpu: number };
  usable: Record<'llama.cpp' | 'vllm' | 'apple' | 'unified', number>;
  /** GB of system RAM the rest of the computer keeps. */
  osRam: number;
  speed: Partial<Record<string, CardSpeed>>;
  ramEff: number;
  ssdEff: number;
  handoff: number;
}
export interface CalibrationFile extends Calibration {
  error: Record<string, (Misses & { bias: number; within25: number }) | null>;
  source: {
    runsRead: number;
    runsUsed: number;
    setups: number;
    people: number;
    droppedTooFast: number;
    fit: number;
    fitOf: number;
    date: string;
    method: string;
  };
  /** VRAM people saw in use, as a share of our figure. */
  memory: { people: number; runs: number; typical: number; range: Span; half: Span };
}
/** Real runs of one model on one machine and engine, put together. */
export interface Run {
  model: string;
  gpu: string;
  n: number;
  engine: EngineId;
  draft: boolean;
  tier: Tier;
  spill: boolean;
  tps: number;
  lo: number;
  hi: number;
  people: number;
  runs: number;
  /** Where to read it, when it rests on one person. */
  url?: string;
  prose?: number;
  structured?: number;
  /** Set when only the maker of the engine or the setup ran it. */
  by?: string;
  /** How many people published a changed build of the engine for this, when nobody ran the ordinary one. */
  recipes?: number;
}
/** How much faster an engine is than plain llama.cpp (log), and how many people that rests on. */
export type Factor = [log: number, votes: number];
export interface Factors {
  any: Partial<Record<string, Factor>>;
  engine: Partial<Record<string, Factor>>;
  cards: Partial<Record<string, Factor>>;
  model: Partial<Record<string, Factor>>;
}
export interface MeasuredFile {
  updated: string;
  people: number;
  runs: number;
  learned: { people: number; runs: number };
  spread: Span;
  factors: Factors;
  error: Partial<Record<string, Misses>>;
  rows: Run[];
}
/** Points lost. `tested`: on this very model. `measured`: on models like it. */
export type LossRow = [
  low: number,
  mid: number,
  high: number,
  basis: 'tested' | 'measured' | 'estimated',
];
export type Tiers = Partial<Record<Tier, LossRow>>;
export interface TestedLoss {
  /** The versions someone tested. */
  files: string[];
  tiers: Tiers;
}
export interface LossFile {
  unit: string;
  slope: number;
  method: string;
  sizes: {
    name: string;
    maxB: number;
    tiers: Partial<Record<string, LossRow>> & { Q2: LossRow };
  }[];
  evidence: { what: string; url: string }[];
}
/** data/quality-tests.json, from benchmarks run on the compressed files themselves. */
export interface QualityFile {
  page: string;
  read: string;
  /** How fast those benchmarks move with ability, by Epoch. */
  slope: number;
  /** Mixtures of experts that nobody tested. */
  moe: Tiers;
  models: Partial<Record<string, TestedLoss>>;
}
/** Everything known about the cost of compression. */
export type LossTable = Pick<LossFile, 'slope' | 'sizes'> & { tests: QualityFile };

// ---- data/by-hand.json ----

/** A run read by hand from a public post. People are numbers, never names. */
export interface HandRow {
  model: string;
  gpu: string;
  mem?: number;
  n?: number;
  engine?: EngineId;
  q: string;
  draft?: boolean;
  off?: boolean;
  tps: number;
  prompt?: number;
  person?: number;
  /** Runs on a changed build of the engine that its author published, so it counts as a maker's figure. */
  recipe?: boolean;
  at: string;
  url: string;
  note?: string;
}
export interface HandFile {
  about: string;
  rows: HandRow[];
  skip: { url: string; why: string }[];
}

// ---- What run.ts works with ----

/** A machine to run on: up to four cards in a computer, or up to four linked computers with shared memory. */
export interface Machine {
  id: string;
  name: string;
  vendor: Vendor;
  vram: number;
  bw: number;
  count?: number;
  unified?: boolean;
  old?: boolean;
  laptop?: boolean;
  link?: boolean;
  /** System RAM in GB, its bandwidth and that of the SSD. */
  ram?: number;
  ramBw?: number | null;
  ssdBw?: number;
  label?: string;
}
/** A machine with a known price. */
export interface Offer extends Machine {
  count: number;
  label: string;
  usd: number;
}
/** A version of a model on any engine: a GGUF, vLLM or MLX file, a Basalt pack, or a TensorFold or Hyperflare setup. */
export interface Version extends Partial<Omit<ModelFile, 'q' | 'gb'>> {
  q: string;
  gb: number;
  tier?: Tier;
  vram?: number;
  work?: number;
  kv?: number;
  ctx?: number;
  est?: boolean;
  needs?: string;
}
/** Memory a version takes, in GB. */
export interface Fit {
  /** In VRAM. */
  need: number;
  /** With the whole context in VRAM. */
  full: number;
  /** What the machine can use. */
  cap: number;
  kv: number;
  /** Parts of the file that stay outside. */
  out: number;
  /** The longest context that fits. */
  room: number;
  no: boolean;
  /** Context that streams from RAM. */
  kvOut?: number;
}
export interface Loss {
  low: number;
  mid: number;
  high: number;
  basis: 'native' | LossRow[3];
}
/** What a speed rests on: people's runs, runs of another version, a maker's test, or our maths. */
export type Basis = 'measured' | 'near' | 'bench' | 'estimate';
export interface Pace {
  tps: number;
  lo: number;
  hi: number;
  basis: Basis;
  people?: number;
  runs?: number;
  test?: Published;
  url?: string;
}
interface Way extends Pace {
  e: EngineId;
  name: string;
  draft: boolean;
  v: Version;
  loss: Loss;
  /** Share of the full model's hard tasks it still solves. */
  kept: number;
  score: number | null;
}
/** One way to run a model with all of it in VRAM. */
export interface InVram extends Way {
  f: Fit;
  cards: number;
  ram?: undefined;
}
/** One way to run a model with a part of it in system RAM. */
export interface InRam extends Way {
  f?: undefined;
  cards: number;
  ram: number;
}
export type Option = InVram | InRam;
/** What someone wants. Zero means any; `eng` is an engine, a group of them, or nothing for llama.cpp first. */
export interface Limits {
  score: number;
  tps: number;
  ctx: number;
  gb: number;
}
export type LimitKey = keyof Limits;
export type EngineChoice = EngineId | 'common' | 'fast';
/** What someone has, as picked in the form. `gpu` is an id, 'custom' or 'none'; `mem` counts for shared memory, `vram` and `bw` for a card typed in by hand. */
export interface Have {
  gpu: string;
  n: number;
  mem: number;
  vram: number;
  bw: number;
  ram: number;
  eng: EngineChoice | 'any';
}
export interface Target extends Limits {
  eng?: EngineChoice | null;
}
/** Why a model is not on the list, and the figure that says by how much. */
export type Miss =
  | { what: 'memory'; value: number | null; cap?: number }
  | { what: 'ctx' | 'score' | 'tps' | 'gb'; value: number }
  | { what: 'engine' | 'unscored' | 'price' };
/** How far a figure can be trusted. */
export type ProofKind = 'verified' | 'published' | 'calculated' | 'estimate';
