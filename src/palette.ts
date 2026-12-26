import { JellyColorId, JellyMaterialId, ShapeKind, ThemeMode } from './types';

export interface JellyPaletteEntry {
  id: JellyColorId;
  nameFa: string;
  baseHex: string;
  tipHex: string;
  shiftHex: string;
  shadowHex: string;
  rimHex: string;
  attenuationHex: string;
  uiBg: string;
  uiText: string;
  uiBorder: string;
}

export const JELLY_PALETTE: Record<JellyColorId, JellyPaletteEntry> = {
  aqua: {
    id: 'aqua',
    nameFa: 'آکوای فیروزه‌ای',
    baseHex: '#00c8ff',
    tipHex: '#c8f8ff',
    shiftHex: '#2ef5d8',
    shadowHex: '#005b8a',
    rimHex: '#e6fdff',
    attenuationHex: '#00a2d9',
    uiBg: 'linear-gradient(145deg, #9cf2ff 0%, #00c2f5 48%, #0082c4 100%)',
    uiText: '#00243d',
    uiBorder: '#006a9e',
  },
  teal: {
    id: 'teal',
    nameFa: 'اقیانوسی سبزآبی',
    baseHex: '#0eb8b8',
    tipHex: '#b3fff8',
    shiftHex: '#2e8eff',
    shadowHex: '#064f5c',
    rimHex: '#dcfffb',
    attenuationHex: '#08969e',
    uiBg: 'linear-gradient(145deg, #8ff7eb 0%, #0eb5b5 50%, #076c80 100%)',
    uiText: '#022a33',
    uiBorder: '#065d6e',
  },
  sapphire: {
    id: 'sapphire',
    nameFa: 'یاقوت آبی',
    baseHex: '#2b6eff',
    tipHex: '#bfd6ff',
    shiftHex: '#00e0ff',
    shadowHex: '#102b8a',
    rimHex: '#deecff',
    attenuationHex: '#1c53e0',
    uiBg: 'linear-gradient(145deg, #8eb8ff 0%, #2b6eff 50%, #153ec2 100%)',
    uiText: '#ffffff',
    uiBorder: '#1233a3',
  },
  ice: {
    id: 'ice',
    nameFa: 'آبی یخی شفاف',
    baseHex: '#7cc6ff',
    tipHex: '#f0faff',
    shiftHex: '#b89eff',
    shadowHex: '#2d6196',
    rimHex: '#ffffff',
    attenuationHex: '#5caee8',
    uiBg: 'linear-gradient(145deg, #f2faff 0%, #99d4ff 52%, #529ce0 100%)',
    uiText: '#0c2c4d',
    uiBorder: '#3e7bb8',
  },
  mint: {
    id: 'mint',
    nameFa: 'نعنایی دریایی',
    baseHex: '#24e0b8',
    tipHex: '#ccfff2',
    shiftHex: '#33b8ff',
    shadowHex: '#086e60',
    rimHex: '#e6fffa',
    attenuationHex: '#12bfa0',
    uiBg: 'linear-gradient(145deg, #a8ffea 0%, #22dbb3 50%, #0a8f82 100%)',
    uiText: '#04332c',
    uiBorder: '#08756a',
  },
  violet: {
    id: 'violet',
    nameFa: 'بنفش کهکشانی',
    baseHex: '#8d52ff',
    tipHex: '#e4d1ff',
    shiftHex: '#ff52d9',
    shadowHex: '#3b158a',
    rimHex: '#f3e8ff',
    attenuationHex: '#7438eb',
    uiBg: 'linear-gradient(145deg, #cca8ff 0%, #8d52ff 50%, #5724c7 100%)',
    uiText: '#ffffff',
    uiBorder: '#471ba8',
  },
  grape: {
    id: 'grape',
    nameFa: 'نیلی کریستالی',
    baseHex: '#5947ff',
    tipHex: '#d4ceff',
    shiftHex: '#00d9ff',
    shadowHex: '#23167a',
    rimHex: '#ebe8ff',
    attenuationHex: '#4330e6',
    uiBg: 'linear-gradient(145deg, #aea6ff 0%, #5947ff 50%, #3222b8 100%)',
    uiText: '#ffffff',
    uiBorder: '#281a99',
  },
  berry: {
    id: 'berry',
    nameFa: 'تمشکی درخشان',
    baseHex: '#ff3d9e',
    tipHex: '#ffcce6',
    shiftHex: '#ff8a3d',
    shadowHex: '#8f1152',
    rimHex: '#ffe6f3',
    attenuationHex: '#e62284',
    uiBg: 'linear-gradient(145deg, #ff99cc 0%, #ff3d9e 50%, #bf176b 100%)',
    uiText: '#ffffff',
    uiBorder: '#991255',
  },
  coral: {
    id: 'coral',
    nameFa: 'مرجانی پاپ',
    baseHex: '#ff5e6c',
    tipHex: '#ffd1d6',
    shiftHex: '#ffbe3d',
    shadowHex: '#961e2e',
    rimHex: '#ffe8eb',
    attenuationHex: '#e84152',
    uiBg: 'linear-gradient(145deg, #ffa8b0 0%, #ff5e6c 50%, #c9283b 100%)',
    uiText: '#ffffff',
    uiBorder: '#a11f2e',
  },
  amber: {
    id: 'amber',
    nameFa: 'انبه‌ای طلایی',
    baseHex: '#ff9624',
    tipHex: '#ffe4b8',
    shiftHex: '#ff4da6',
    shadowHex: '#994200',
    rimHex: '#fff3de',
    attenuationHex: '#eb7a00',
    uiBg: 'linear-gradient(145deg, #ffd28a 0%, #ff9624 50%, #cc5e00 100%)',
    uiText: '#3b1900',
    uiBorder: '#a34c00',
  },
  lemon: {
    id: 'lemon',
    nameFa: 'لیمو نئونی',
    baseHex: '#ffd426',
    tipHex: '#fff6bd',
    shiftHex: '#2ef5d8',
    shadowHex: '#8f6900',
    rimHex: '#fffbe0',
    attenuationHex: '#e6b800',
    uiBg: 'linear-gradient(145deg, #fff099 0%, #ffd426 52%, #d49800 100%)',
    uiText: '#3d2a00',
    uiBorder: '#a67700',
  },
  rose: {
    id: 'rose',
    nameFa: 'رزگلد شیشه‌ای',
    baseHex: '#ff75b8',
    tipHex: '#ffe0f0',
    shiftHex: '#99b8ff',
    shadowHex: '#8f295c',
    rimHex: '#fff0f7',
    attenuationHex: '#e8569f',
    uiBg: 'linear-gradient(145deg, #ffc2e0 0%, #ff75b8 50%, #c74284 100%)',
    uiText: '#3d0824',
    uiBorder: '#9c2f65',
  },
};

export const JELLY_COLOR_LIST: JellyPaletteEntry[] = Object.values(JELLY_PALETTE);

const LEGACY_COLOR_MAP: Record<string, JellyColorId> = {
  bubblegum: 'berry',
  lime: 'mint',
  emerald: 'mint',
  cyan: 'aqua',
  lavender: 'violet',
  tangerine: 'amber',
  pearl: 'ice',
  crystal: 'ice',
};

export function normalizeColorId(id: string | undefined): JellyColorId {
  if (!id) return 'aqua';
  if (id in JELLY_PALETTE) return id as JellyColorId;
  return LEGACY_COLOR_MAP[id] || 'aqua';
}

export const SHAPE_META: Record<
  ShapeKind,
  {
    labelFa: string;
    shortFa: string;
    code: string;
    defaultColor: JellyColorId;
    symbol: string;
  }
> = {
  circle: {
    labelFa: 'کره ژله‌ای',
    shortFa: 'دایره',
    code: 'ORB',
    defaultColor: 'aqua',
    symbol: '●',
  },
  triangle: {
    labelFa: 'مثلث ژله‌ای',
    shortFa: 'مثلث',
    code: 'TRI',
    defaultColor: 'violet',
    symbol: '▲',
  },
  square: {
    labelFa: 'مکعب ژله‌ای',
    shortFa: 'مربع',
    code: 'CUB',
    defaultColor: 'coral',
    symbol: '■',
  },
};

export const SHAPE_ORDER: ShapeKind[] = ['circle', 'triangle', 'square'];

export const MATERIAL_META: Record<JellyMaterialId, { id: JellyMaterialId; labelFa: string; descFa: string }> = {
  matte: { id: 'matte', labelFa: 'مات', descFa: 'مخملی و نرم' },
  glossy: { id: 'glossy', labelFa: 'براق', descFa: 'آبنباتی درخشان' },
  jelly: { id: 'jelly', labelFa: 'ژله‌ای', descFa: 'شفاف و لطیف' },
  metallic: { id: 'metallic', labelFa: 'متالیک', descFa: 'فلزی و صیقلی' },
};

export const MATERIAL_ORDER: JellyMaterialId[] = ['matte', 'glossy', 'jelly', 'metallic'];

export function normalizeMaterialId(id: string | undefined): JellyMaterialId {
  if (id === 'glossy' || id === 'jelly' || id === 'metallic' || id === 'matte') return id;
  return 'matte';
}

export const THEME_OPTIONS: { id: ThemeMode; labelFa: string; swatch: string; border: string }[] = [
  { id: 'light', labelFa: 'تم روز', swatch: 'linear-gradient(135deg, #ffffff 0%, #c8eaf7 100%)', border: '#4e9bbd' },
  { id: 'dark', labelFa: 'تم شب', swatch: 'linear-gradient(135deg, #0b3252 0%, #030a18 100%)', border: '#2f82b8' },
  { id: 'sunset', labelFa: 'تم غروب', swatch: 'linear-gradient(135deg, #ffbfa0 0%, #e06d88 55%, #5b3a70 100%)', border: '#c95c78' },
  { id: 'forest', labelFa: 'تم جنگل', swatch: 'linear-gradient(135deg, #dff5e6 0%, #4ba87c 55%, #194d3b 100%)', border: '#2e7d5d' },
];
