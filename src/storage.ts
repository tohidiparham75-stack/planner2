import { normalizeColorId } from './palette';
import { DayData, DayKey, HistoryEntry, PersistedState, ShapeCounts } from './types';

const STORAGE_KEY = 'aero_jelly_hoop_planner_v2';
const LEGACY_KEY = 'pashmalo_hoop_planner_v1';

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayIso(day: DayKey): string {
  const d = new Date();
  if (day === 'tomorrow') {
    d.setDate(d.getDate() + 1);
  }
  return toLocalIsoDate(d);
}

export function formatPersianDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(date);
  } catch {
    return iso;
  }
}

export function formatPersianTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function formatPersianDateTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function formatShortCodeDate(iso: string): string {
  return iso.replace(/-/g, '.');
}

export function emptyCounts(): ShapeCounts {
  return { circle: 0, triangle: 0, square: 0 };
}

export function createEmptyDay(dateIso: string): DayData {
  return {
    dateIso,
    tasks: [],
    goals: { circle: 2, triangle: 2, square: 2 },
    scored: emptyCounts(),
  };
}

export function uid(prefix = 't'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getCurrentWeekKey(now = new Date()): string {
  // Week starts on Saturday in Persian calendar (JS getDay(): Sat=6, Sun=0..Fri=5)
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysSinceSat = (d.getDay() + 1) % 7;
  d.setDate(d.getDate() - daysSinceSat);
  return toLocalIsoDate(d);
}

export interface WeeklyProgressInfo {
  total: number;
  doneOnTime: number;
  pct: number;
  weekKey: string;
  isEligible: boolean;
  claimedThisWeek: boolean;
  rewardAvailable: boolean;
}

export function computeWeeklyProgress(state: PersistedState): WeeklyProgressInfo {
  const weekKey = getCurrentWeekKey();
  const today = new Date();
  let total = 0;
  let doneOnTime = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    d.setDate(d.getDate() - i);
    const iso = toLocalIsoDate(d);
    const day = state.days[iso];
    if (!day) continue;
    for (const task of day.tasks) {
      total++;
      if (task.done) {
        if (!task.completedAt) {
          doneOnTime++;
        } else {
          const completedIso = toLocalIsoDate(new Date(task.completedAt));
          if (completedIso <= iso) {
            doneOnTime++;
          }
        }
      }
    }
  }

  const pct = total > 0 ? Math.round((doneOnTime / total) * 100) : 0;
  const isEligible = total > 0 && pct >= 70;
  const claimedThisWeek = state.lastRewardClaimedWeek === weekKey;
  return {
    total,
    doneOnTime,
    pct,
    weekKey,
    isEligible,
    claimedThisWeek,
    rewardAvailable: isEligible && !claimedThisWeek,
  };
}

export function createStarterState(): PersistedState {
  const todayIso = getDayIso('today');
  const tomorrowIso = getDayIso('tomorrow');
  const yDate = new Date();
  yDate.setDate(yDate.getDate() - 1);
  const yesterdayIso = toLocalIsoDate(yDate);
  const now = Date.now();

  const starterHistory: HistoryEntry[] = [
    {
      id: uid('hist'),
      title: 'نوشیدن دو لیوان آب صبحگاهی',
      shape: 'circle',
      color: 'aqua',
      dateIso: yesterdayIso,
      completedAt: now - 86400000 + 3600000,
      isSwish: true,
    },
    {
      id: uid('hist'),
      title: 'مرتب‌سازی دسکتاپ و پوشه‌ها',
      shape: 'square',
      color: 'sapphire',
      dateIso: yesterdayIso,
      completedAt: now - 86400000 + 10800000,
    },
    {
      id: uid('hist'),
      title: '۲۰ دقیقه مطالعه قبل خواب',
      shape: 'triangle',
      color: 'violet',
      dateIso: yesterdayIso,
      completedAt: now - 86400000 + 25200000,
      isSwish: true,
    },
    {
      id: uid('hist'),
      title: 'بررسی ایمیل‌های مهم هفته',
      shape: 'circle',
      color: 'coral',
      dateIso: todayIso,
      completedAt: now - 7200000,
    },
    {
      id: uid('hist'),
      title: 'پخش موزیک Y2K و شارژ انرژی',
      shape: 'triangle',
      color: 'lemon',
      dateIso: todayIso,
      completedAt: now - 3600000,
      isSwish: true,
    },
  ];

  return {
    version: 3,
    totalScore: 0,
    streak: 1,
    rewardsEarned: 0,
    lastRewardClaimedWeek: undefined,
    soundEnabled: true,
    theme: 'light',
    lastActiveDate: todayIso,
    history: starterHistory,
    days: {
      [todayIso]: {
        dateIso: todayIso,
        goals: { circle: 2, triangle: 2, square: 2 },
        scored: { circle: 1, triangle: 0, square: 0 },
        tasks: [
          {
            id: uid('td'),
            title: 'مرور پیام‌ها و اولویت‌بندی صبح',
            shape: 'circle',
            color: 'aqua',
            time: '09:30',
            done: false,
            createdAt: now - 5000,
          },
          {
            id: uid('td'),
            title: '۴۵ دقیقه تمرکز روی پروژه اصلی',
            shape: 'triangle',
            color: 'violet',
            time: '11:00',
            done: false,
            createdAt: now - 4000,
          },
          {
            id: uid('td'),
            title: 'مرتب‌سازی میز و فایل‌های امروز',
            shape: 'square',
            color: 'coral',
            time: '14:00',
            done: false,
            createdAt: now - 3000,
          },
          {
            id: uid('td'),
            title: 'پیاده‌روی عصرانه یا کشش بدن',
            shape: 'circle',
            color: 'mint',
            time: '17:30',
            done: false,
            createdAt: now - 2000,
          },
          {
            id: uid('td'),
            title: 'ثبت ایده‌ها در دفترچه',
            shape: 'triangle',
            color: 'amber',
            time: '19:30',
            done: false,
            createdAt: now - 1000,
          },
          {
            id: uid('td'),
            title: 'آماده‌سازی برنامه فردا شب',
            shape: 'square',
            color: 'rose',
            time: '21:30',
            done: false,
            createdAt: now - 500,
          },
        ],
      },
      [tomorrowIso]: {
        dateIso: tomorrowIso,
        goals: { circle: 2, triangle: 1, square: 2 },
        scored: { circle: 0, triangle: 0, square: 0 },
        tasks: [
          {
            id: uid('tm'),
            title: 'شروع پرانرژی با نوشیدنی صبح',
            shape: 'circle',
            color: 'teal',
            time: '09:00',
            done: false,
            createdAt: now - 300,
          },
          {
            id: uid('tm'),
            title: 'اتمام کار مهم باقی‌مانده',
            shape: 'triangle',
            color: 'lemon',
            time: '11:30',
            done: false,
            createdAt: now - 200,
          },
          {
            id: uid('tm'),
            title: 'خرید خوراکی و نیازهای خانه',
            shape: 'square',
            color: 'grape',
            time: '16:00',
            done: false,
            createdAt: now - 100,
          },
        ],
      },
    },
  };
}

function migrateState(raw: PersistedState): PersistedState {
  const todayIso = getDayIso('today');
  const tomorrowIso = getDayIso('tomorrow');

  const migratedDays: Record<string, DayData> = {};
  for (const [iso, d] of Object.entries(raw.days || {})) {
    migratedDays[iso] = {
      ...d,
      dateIso: d.dateIso || iso,
      goals: d.goals || { circle: 2, triangle: 2, square: 2 },
      scored: d.scored || emptyCounts(),
      tasks: (d.tasks || []).map((t) => ({
        ...t,
        color: normalizeColorId(t.color),
      })),
    };
  }

  if (!migratedDays[todayIso]) migratedDays[todayIso] = createEmptyDay(todayIso);
  if (!migratedDays[tomorrowIso]) migratedDays[tomorrowIso] = createEmptyDay(tomorrowIso);

  let history: HistoryEntry[] = Array.isArray(raw.history)
    ? raw.history.map((h) => ({ ...h, color: normalizeColorId(h.color) }))
    : [];

  // Pull any completed tasks from legacy state into history bucket
  if (history.length === 0) {
    Object.values(migratedDays).forEach((d) => {
      d.tasks
        .filter((t) => t.done)
        .forEach((t) => {
          history.push({
            id: uid('hist'),
            taskId: t.id,
            title: t.title,
            shape: t.shape,
            color: normalizeColorId(t.color),
            dateIso: d.dateIso,
            completedAt: t.completedAt || t.createdAt || Date.now(),
          });
        });
    });
  }

  const validTheme =
    raw.theme === 'dark' || raw.theme === 'sunset' || raw.theme === 'forest' ? raw.theme : 'light';

  return {
    version: 3,
    days: migratedDays,
    history,
    totalScore: typeof raw.totalScore === 'number' ? raw.totalScore : 0,
    streak: typeof raw.streak === 'number' ? raw.streak : 1,
    rewardsEarned: typeof raw.rewardsEarned === 'number' ? raw.rewardsEarned : 0,
    lastRewardClaimedWeek: raw.lastRewardClaimedWeek,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : true,
    theme: validTheme,
    lastActiveDate: todayIso,
  };
}

export function loadState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_KEY);
    if (!raw) {
      return createStarterState();
    }
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || typeof parsed !== 'object' || !parsed.days) {
      return createStarterState();
    }
    return migrateState(parsed);
  } catch {
    return createStarterState();
  }
}

export function saveState(state: PersistedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
