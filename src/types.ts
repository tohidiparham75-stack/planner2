export type ShapeKind = 'circle' | 'triangle' | 'square';

export type DayKey = 'today' | 'tomorrow';

export type ThemeMode = 'light' | 'dark' | 'sunset' | 'forest';

export type JellyMaterialId = 'matte' | 'glossy' | 'jelly' | 'metallic';

export type AppView = 'court' | 'history';

export type JellyColorId =
  | 'aqua'
  | 'teal'
  | 'sapphire'
  | 'ice'
  | 'mint'
  | 'violet'
  | 'grape'
  | 'berry'
  | 'coral'
  | 'amber'
  | 'lemon'
  | 'rose';

/** @deprecated Kept as alias for compatibility */
export type FluffyColorId = JellyColorId;

export interface PlannerTask {
  id: string;
  title: string;
  shape: ShapeKind;
  color: JellyColorId;
  material?: JellyMaterialId;
  time?: string;
  note?: string;
  done: boolean;
  createdAt: number;
  completedAt?: number;
  awardedPoints?: number;
}

export interface HistoryEntry {
  id: string;
  taskId?: string;
  title: string;
  shape: ShapeKind;
  color: JellyColorId;
  material?: JellyMaterialId;
  dateIso: string;
  completedAt: number;
  isSwish?: boolean;
  isBonus?: boolean;
  isReward?: boolean;
}

export type ShapeCounts = Record<ShapeKind, number>;

export interface DayData {
  dateIso: string;
  tasks: PlannerTask[];
  goals: ShapeCounts;
  scored: ShapeCounts;
}

export interface PersistedState {
  version: number;
  days: Record<string, DayData>;
  history: HistoryEntry[];
  totalScore: number;
  streak: number;
  rewardsEarned: number;
  lastRewardClaimedWeek?: string;
  soundEnabled: boolean;
  theme: ThemeMode;
  lastActiveDate: string;
  lastGoalDate?: string;
}

export interface ScoreEvent {
  shape: ShapeKind;
  color: JellyColorId;
  material?: JellyMaterialId;
  taskId?: string;
  isSwish: boolean;
  isBankShot: boolean;
  isReward?: boolean;
  worldPosition: { x: number; y: number; z: number };
}

export interface LaunchableJelly {
  id: string;
  shape: ShapeKind;
  color: JellyColorId;
  material?: JellyMaterialId;
  taskId?: string;
  label?: string;
  isBonus?: boolean;
  isReward?: boolean;
}
