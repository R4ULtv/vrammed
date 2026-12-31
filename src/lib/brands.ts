import type { EngineId, Machine, Model } from './types.ts';

interface Logo {
  file: string;
  dark?: boolean;
  tile?: boolean;
  plate?: boolean;
}
/** Logos in public/brands. `dark`: there is a second file for dark backgrounds. `tile`: a near-black tile, which needs an edge there. `plate`: thin dark lines, which need something light behind them there. */
export const BRANDS: Record<string, Logo> = {
  qwen: { file: 'qwen.svg', dark: true },
  meta: { file: 'meta.svg' },
  mistral: { file: 'mistral.svg' },
  deepseek: { file: 'deepseek.svg' },
  'thinking-machines': { file: 'thinking-machines.png' },
  tencent: { file: 'tencent.svg' },
  zai: { file: 'zai.svg', dark: true },
  kimi: { file: 'kimi.svg', dark: true },
  minimax: { file: 'minimax.svg' },
  ling: { file: 'ling.svg' },
  baidu: { file: 'baidu.svg' },
  xing: { file: 'xing.png' },
  nanbeige: { file: 'nanbeige.png', tile: true },
  openbmb: { file: 'openbmb.png' },
  nvidia: { file: 'nvidia.svg' },
  amd: { file: 'amd.svg', dark: true },
  intel: { file: 'intel.svg', dark: true },
  apple: { file: 'apple.svg', dark: true },
  llamacpp: { file: 'llamacpp.svg', dark: true },
  vllm: { file: 'vllm.svg' },
  sglang: { file: 'sglang.png', plate: true },
  basalt: { file: 'basalt.svg', tile: true },
  strata: { file: 'strata.png', tile: true },
  tensorfold: { file: 'tensorfold.png' },
};
const MAKER: Record<string, string> = {
  Alibaba: 'qwen',
  Meta: 'meta',
  'Mistral AI': 'mistral',
  DeepSeek: 'deepseek',
  'Thinking Machines': 'thinking-machines',
  Tencent: 'tencent',
  'Z.ai': 'zai',
  'Moonshot AI': 'kimi',
  MiniMax: 'minimax',
  InclusionAI: 'ling',
  Baidu: 'baidu',
  'China Telecom': 'xing',
  Nanbeige: 'nanbeige',
  OpenBMB: 'openbmb',
  NVIDIA: 'nvidia',
};
/** The logo for a model, by who made it. */
export const ofModel = (x: Pick<Model, 'maker'>): string | undefined => MAKER[x.maker];
/** The logo for an engine. MLX is Apple's, and its own logo is a word too wide to read at this size. Hyperflare is NVIDIA's and has only a banner. */
export const ofEngine = (e: EngineId): string =>
  ({ 'llama.cpp': 'llamacpp', mlx: 'apple', hyperflare: 'nvidia' })[e as string] ?? e;
/** The logo for a card or computer. Someone's own card, typed in by hand, has none. */
export const ofMachine = (m: Pick<Machine, 'id' | 'vendor'>): string | undefined =>
  m.id === 'custom' ? undefined : m.vendor.split('-')[0];
