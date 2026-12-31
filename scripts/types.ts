// The shapes the scripts work with: data/curation.json, data/scores.json, and what fetch-runs.ts saves in .cache/.
import type { EngineId, Model, Named, Quant, Score, Waiting } from '../src/lib/types.ts';

// ---- Models ----

/** A model as we picked it: where its files are, and how to recognise it in other people's lists. */
export interface Reference {
  id: string;
  name: string;
  maker: string;
  gguf: string;
  /** The changed llama.cpp its files need, until the official one opens them. */
  fork?: string;
  quants: string[];
  /** Version to repository. */
  vllm: Record<string, string>;
  mlx?: Record<string, string>;
  /** Matches its name in the sources, in lower case. */
  match: string;
  llamaperf?: string;
  ggml?: string;
  /** Older llama.cpp runs do not count: a later build fixed its speed. */
  since?: string;
  nativeQuant?: boolean | string[];
}
/** One of the models the site shows. */
export interface Listed extends Reference {
  released: string;
  updated?: string;
  supersededBy?: string;
  best: string;
  why: string;
  omlx: string;
  /** Its name in the Artificial Analysis index and in Epoch's. */
  aa: string | null;
  epoch: string | null;
  /** Its score in the previous version of the index. */
  older?: Omit<Score, 'other' | 'older'>;
}
export interface CurationFile {
  updated: string;
  rule: string;
  /** Well-known models that give the scores a scale. */
  anchors: string[];
  models: Listed[];
  /** No longer listed, but their runs still teach the speed maths. */
  reference: Reference[];
  /** Not ready for the list yet. */
  waiting: (Omit<Waiting, 'score'> & { aa: string | null })[];
}
/** .cache/models-full.json: listed and reference models, with every file found. */
export interface FullModel extends Omit<Model, 'released' | 'best' | 'why'> {
  released?: string;
  best?: string;
  why?: string;
  ref?: boolean;
  all: Record<string, Quant>;
}
export interface Scored {
  name: string;
  slug: string;
  released: string;
  index: number;
}
export interface ScoresFile {
  source: string;
  version: string;
  read: string;
  models: Record<string, Scored & { other: { name: string; index: number }[] }>;
  anchors: Named[];
}

// ---- Runs ----

/** One run, whatever its source. */
export interface RawRun {
  id: string | number;
  /** Who ran it, as far as the source tells people apart. Never published. */
  user: string;
  src?: string;
  /** The publisher of an open table. */
  from?: string;
  url?: string;
  at: string;
  status: string;
  /** Set when a maker tested what they make or sell. */
  maker?: string;

  /** Our id for the machine, where the source allows it. */
  hw?: string | null;
  cls: string;
  gpu?: string;
  chip?: string | null;
  /** GB of the card, or of the shared memory. */
  vram: number | null;
  uma?: number | null;
  /** How many cards or computers. */
  n: number;
  cpu?: string | null;
  ram?: number | null;

  /** Our id for the model, else its name in the source. */
  mid?: string;
  model?: string;
  name?: string | null;
  q: string;

  engine: string;
  ver: string | null;
  repo: string | null;
  flags: string;
  notes?: string;
  /** A second model guessed ahead. */
  spec: boolean;
  mtp?: boolean;
  /** Part of the model was in system RAM. */
  off: boolean;
  kv?: string | null;

  tps: number;
  prose?: number;
  structured?: number;
  /** Tokens. */
  prompt: number;
  out: number;
  ctx?: number | null;
  batch?: number | null;
  conc?: number | null;
  /** The most VRAM in use, in GB. */
  peak?: number | null;
}
/** A report on llamaperf. */
export interface Report {
  url: string;
  engine_slug: string;
  model: string;
  model_family_slug: string;
  parameters_b: number | null;
  hardware_slug: string;
  gpu_count: number;
  quant: string | null;
  run_kind: 'plain' | 'offloaded' | 'speculative' | 'unknown';
  off: boolean;
  prompt?: number;
  notes: string;
  generation_tokens_per_second: number;
  reported_on: string;
}
/** A setup on Basalt's own community list. */
export interface BasaltRun {
  sha?: string;
  path: string;
  submitter: string;
  date: string;
  model: string;
  quant: string;
  gpus: { name: string; vram_gib: number }[];
  decode_conv_tps: number | null;
  decode_prose_tps: number;
  decode_struct_tps: number;
}
/** A line of oMLX's public list. */
export interface OmlxRun {
  id: string;
  mid: string;
  hw: string;
  chip: string;
  mem: number;
  model: string;
  q: string;
  tps: number;
  how: string;
  at: string;
}
/** A run by the llama.cpp team. */
export interface TeamRun {
  model: string;
  chip: string;
  q: string;
  tps: number;
  build: string;
  at: string;
}
/** A run on llm-speed. */
export interface SignedRun {
  run_id: string;
  runtime: string;
  workload: string;
  model: string;
  quant: string;
  hardware: string;
  decode_tps: number;
  prompt_tokens: number;
  output_tokens: number;
  date: string;
}
/** A row of a table under an open licence. */
export interface OpenRow {
  id: string | number;
  src: string;
  page: string;
  user: string;
  url: string;
  model: string;
  /** The machine in the publisher's own words. */
  hw: string;
  mem?: number | null;
  n?: number | null;
  engine: string;
  q: string;
  tps: number;
  spec?: boolean | null;
  off?: boolean;
  prompt?: number | null;
  peak?: number | null;
  note: string;
  at?: string;
}
/** A machine on our list, found behind a name. */
export interface FoundMachine {
  id: string;
  unified: boolean;
  mem: number;
  n: number;
}
export type { EngineId };
