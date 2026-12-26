import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Award,
  Flame,
  PanelRightOpen,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatedScore } from './components/AnimatedScore';
import { HistoryView } from './components/HistoryView';
import { PlannerPanel } from './components/PlannerPanel';
import { SHAPE_META, SHAPE_ORDER, THEME_OPTIONS } from './palette';
import { HoopScene } from './scene/HoopScene';
import { sound } from './sound';
import { computeWeeklyProgress, createEmptyDay, getDayIso, loadState, saveState, uid } from './storage';
import {
  AppView,
  DayData,
  DayKey,
  HistoryEntry,
  JellyColorId,
  JellyMaterialId,
  LaunchableJelly,
  PersistedState,
  PlannerTask,
  ScoreEvent,
  ShapeKind,
  ThemeMode,
} from './types';

function AppLogoIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id="logoRim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#14c9c9" />
          <stop offset="100%" stopColor="#0b6fa6" />
        </linearGradient>
        <radialGradient id="logoBall" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fff4b8" />
          <stop offset="55%" stopColor="#ff7a3d" />
          <stop offset="100%" stopColor="#c92852" />
        </radialGradient>
      </defs>
      {/* Mini hoop backboard arc */}
      <rect x="4" y="3" width="24" height="16" rx="5" fill="rgba(255,255,255,0.62)" stroke="url(#logoRim)" strokeWidth="2.2" />
      {/* Mini jelly orb dipping into hoop */}
      <circle cx="16" cy="14" r="6.8" fill="url(#logoBall)" stroke="#7a1533" strokeWidth="1.2" />
      <circle cx="13.8" cy="13.2" r="1.1" fill="#0d1b2a" />
      <circle cx="18.2" cy="13.2" r="1.1" fill="#0d1b2a" />
      <circle cx="14.2" cy="12.7" r="0.45" fill="#ffffff" />
      <circle cx="18.6" cy="12.7" r="0.45" fill="#ffffff" />
      {/* Hoop rim & net lines */}
      <path d="M9 21 L23 21" stroke="url(#logoRim)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M10.5 22 L12.5 28 M16 22 L16 28.5 M21.5 22 L19.5 28 M11.5 25 L20.5 25" stroke="#0c7296" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

interface ToastBanner {
  id: number;
  text: string;
  sub?: string;
  tone: 'swish' | 'bank' | 'goal' | 'info';
}

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadState());
  const [activeDay, setActiveDay] = useState<DayKey>('today');
  const [view, setView] = useState<AppView>('court');
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastBanner | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HoopScene | null>(null);
  const activeDayRef = useRef<DayKey>(activeDay);
  const stateRef = useRef<PersistedState>(state);
  const toastTimerRef = useRef<number | null>(null);
  const autoLaunchedTaskIdsRef = useRef<Set<string>>(new Set());

  activeDayRef.current = activeDay;
  stateRef.current = state;

  // Apply theme attribute to document root & sync mobile browser theme-color bar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const colors: Record<ThemeMode, string> = {
        light: '#dff2f8',
        dark: '#061830',
        sunset: '#ffd8cb',
        forest: '#e3f4e8',
      };
      meta.setAttribute('content', colors[state.theme]);
    }
  }, [state.theme]);

  // Debounce localStorage persistence so rapid actions never stall the UI thread
  useEffect(() => {
    sound.enabled = state.soundEnabled;
    const timer = window.setTimeout(() => {
      saveState(state);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    const flush = () => saveState(stateRef.current);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      flush();
    };
  }, []);

  const showToast = useCallback(
    (text: string, tone: ToastBanner['tone'] = 'info', sub?: string) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), text, tone, sub });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, tone === 'goal' ? 3600 : 2000);
    },
    []
  );

  const getDayData = (s: PersistedState, key: DayKey): DayData => {
    const iso = getDayIso(key);
    return s.days[iso] || createEmptyDay(iso);
  };

  const handleScore = useCallback(
    (ev: ScoreEvent) => {
      const fallbackDayKey = activeDayRef.current;
      const fallbackIso = getDayIso(fallbackDayKey);
      let resolvedDayIso = fallbackIso;
      let hitGoalNow = false;
      let earnedPts = 0;
      const wasRewardShot = Boolean(ev.isReward);
      const wasAutoLaunchedTask = Boolean(
        ev.taskId && autoLaunchedTaskIdsRef.current.has(ev.taskId)
      );
      if (ev.taskId && wasAutoLaunchedTask) {
        autoLaunchedTaskIdsRef.current.delete(ev.taskId);
      }

      setState((prev) => {
        if (ev.isReward) {
          const weekInfo = computeWeeklyProgress(prev);
          if (prev.lastRewardClaimedWeek === weekInfo.weekKey) return prev;
          const rewardEntry: HistoryEntry = {
            id: uid('reward'),
            title: 'جایزه طلایی هفتگی (۷۰٪ به موقع)',
            shape: 'circle',
            color: 'lemon',
            material: 'metallic',
            dateIso: fallbackIso,
            completedAt: Date.now(),
            isSwish: ev.isSwish,
            isReward: true,
          };
          return {
            ...prev,
            rewardsEarned: prev.rewardsEarned + 1,
            lastRewardClaimedWeek: weekInfo.weekKey,
            history: [...prev.history, rewardEntry],
          };
        }

        // Match the task across all days in case user switched day tab mid-flight
        let targetIso = fallbackIso;
        let matchedTask: PlannerTask | undefined;
        if (ev.taskId) {
          for (const [dIso, dObj] of Object.entries(prev.days)) {
            const found = dObj.tasks.find((t) => t.id === ev.taskId);
            if (found) {
              targetIso = dIso;
              matchedTask = found;
              break;
            }
          }
        }
        resolvedDayIso = targetIso;

        const currentDay = prev.days[targetIso] || createEmptyDay(targetIso);
        const wasGoalDone =
          currentDay.scored.circle >= currentDay.goals.circle &&
          currentDay.scored.triangle >= currentDay.goals.triangle &&
          currentDay.scored.square >= currentDay.goals.square;

        const nextScored = {
          ...currentDay.scored,
          [ev.shape]: currentDay.scored[ev.shape] + 1,
        };

        // Only award points for planned tasks completed on schedule (not free/bonus throws!)
        const isFirstCompletionOfPlannedTask = Boolean(matchedTask && !matchedTask.done);
        if (isFirstCompletionOfPlannedTask) {
          earnedPts = ev.isSwish ? 20 : 12;
        }

        const nextTasks = currentDay.tasks.map((t) =>
          ev.taskId && t.id === ev.taskId && !t.done
            ? { ...t, done: true, completedAt: Date.now(), awardedPoints: earnedPts }
            : t
        );

        let nextHistory = prev.history;
        const alreadyLoggedTask =
          ev.taskId && prev.history.some((h) => h.taskId === ev.taskId);
        if (!alreadyLoggedTask) {
          const entry: HistoryEntry = {
            id: uid('hist'),
            taskId: ev.taskId,
            title: matchedTask ? matchedTask.title : `پرتاب آزاد ${SHAPE_META[ev.shape].labelFa}`,
            shape: ev.shape,
            color: ev.color,
            material: ev.material,
            dateIso: targetIso,
            completedAt: Date.now(),
            isSwish: ev.isSwish,
            isBonus: !matchedTask,
          };
          nextHistory = [...prev.history, entry];
        }

        const isGoalDoneNow =
          nextScored.circle >= currentDay.goals.circle &&
          nextScored.triangle >= currentDay.goals.triangle &&
          nextScored.square >= currentDay.goals.square;

        let nextStreak = prev.streak;
        let nextLastGoalDate = prev.lastGoalDate;
        if (!wasGoalDone && isGoalDoneNow) {
          hitGoalNow = true;
          if (prev.lastGoalDate !== targetIso) {
            nextStreak = prev.lastGoalDate ? prev.streak + 1 : Math.max(prev.streak, 1);
            nextLastGoalDate = targetIso;
          }
        }

        return {
          ...prev,
          totalScore: prev.totalScore + earnedPts,
          streak: nextStreak,
          lastGoalDate: nextLastGoalDate,
          history: nextHistory,
          days: {
            ...prev.days,
            [targetIso]: {
              ...currentDay,
              scored: nextScored,
              tasks: nextTasks,
            },
          },
        };
      });

      const isToday = resolvedDayIso === getDayIso('today');
      if (wasRewardShot) {
        sound.playGoalComplete();
        showToast(
          'آفرین! جایزه طلایی هفته وارد سبد شد 🏆',
          'goal',
          'بیشتر از ۷۰٪ کارهات رو به موقع انجام دادی!'
        );
      } else if (hitGoalNow) {
        sound.playGoalComplete();
        showToast(
          `هدف ${isToday ? 'امروز' : 'فردا'} کامل شد!! ✦`,
          'goal',
          earnedPts > 0 ? `+${earnedPts} امتیاز کار برنامه‌ریزی‌شده` : 'همه ژله‌ها ریختن توی سطل سابقه!'
        );
      } else if (earnedPts > 0) {
        showToast(
          ev.isSwish ? `کار انجام شد! سویش +${earnedPts}` : `کار انجام شد! +${earnedPts}`,
          'swish',
          SHAPE_META[ev.shape].labelFa
        );
      } else if (wasAutoLaunchedTask) {
        showToast(
          ev.isSwish ? 'سویش عالی! کار ثبت شد ★' : 'گل شد! کار ثبت شد',
          'swish',
          SHAPE_META[ev.shape].labelFa
        );
      } else if (ev.isSwish) {
        showToast('سویش! (پرتاب آزاد)', 'info', 'امتیاز فقط برای کارهای برنامه ثبت میشه');
      } else if (ev.isBankShot) {
        showToast('بَنک‌شات! (پرتاب آزاد)', 'bank', SHAPE_META[ev.shape].labelFa);
      } else {
        showToast('گل شد! (پرتاب آزاد)', 'info', SHAPE_META[ev.shape].labelFa);
      }
    },
    [showToast]
  );

  // Mount/unmount 3D Hoop Scene only when on 'court' view so GPU stays silky fast
  useEffect(() => {
    if (view !== 'court' || !canvasHostRef.current) return;
    const hoopScene = new HoopScene(
      canvasHostRef.current,
      {
        onScore: handleScore,
        onSelectPlushie: (tid) => {
          if (tid) setSelectedTaskId(tid);
        },
      },
      stateRef.current.theme
    );
    sceneRef.current = hoopScene;
    hoopScene.setPanelOpen(panelOpen);

    return () => {
      hoopScene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, handleScore]);

  useEffect(() => {
    sceneRef.current?.setTheme(state.theme);
  }, [state.theme]);

  useEffect(() => {
    sceneRef.current?.setPanelOpen(panelOpen);
  }, [panelOpen]);

  useEffect(() => {
    sceneRef.current?.setSelectedTaskId(selectedTaskId);
  }, [selectedTaskId]);

  const todayIso = getDayIso('today');
  const tomorrowIso = getDayIso('tomorrow');
  const activeIso = activeDay === 'today' ? todayIso : tomorrowIso;

  const todayData = useMemo(
    () => state.days[todayIso] || createEmptyDay(todayIso),
    [state.days, todayIso]
  );
  const tomorrowData = useMemo(
    () => state.days[tomorrowIso] || createEmptyDay(tomorrowIso),
    [state.days, tomorrowIso]
  );
  const currentDayData = activeIso === todayIso ? todayData : tomorrowData;
  const weeklyProgress = useMemo(() => computeWeeklyProgress(state), [state]);

  const dockJellies = useMemo<LaunchableJelly[]>(() => {
    const list: LaunchableJelly[] = [];

    // If user hit 70% weekly on-time completion, place the golden trophy jelly on the launch dock!
    if (weeklyProgress.rewardAvailable) {
      list.push({
        id: `weekly_reward_${weeklyProgress.weekKey}`,
        shape: 'circle',
        color: 'lemon',
        material: 'metallic',
        isReward: true,
        label: 'جایزه طلایی هفته',
      });
    }

    const pendingTasks = currentDayData.tasks.filter((t) => !t.done);
    pendingTasks.forEach((t) => {
      list.push({
        id: `task_${t.id}`,
        shape: t.shape,
        color: t.color,
        material: t.material,
        taskId: t.id,
        label: t.title,
      });
    });

    const taskCounts: Record<ShapeKind, number> = { circle: 0, triangle: 0, square: 0 };
    pendingTasks.forEach((t) => {
      taskCounts[t.shape]++;
    });

    SHAPE_ORDER.forEach((s) => {
      const remaining = currentDayData.goals[s] - currentDayData.scored[s] - taskCounts[s];
      for (let i = 0; i < Math.max(0, remaining); i++) {
        list.push({
          id: `goal_${currentDayData.dateIso}_${s}_${i}`,
          shape: s,
          color: SHAPE_META[s].defaultColor,
          isBonus: true,
        });
      }
    });

    return list;
  }, [currentDayData, weeklyProgress.rewardAvailable, weeklyProgress.weekKey]);

  useEffect(() => {
    sceneRef.current?.syncDockPlushies(dockJellies);
  }, [dockJellies, view]);

  // Task Mutations
  const handleAddTask = (payload: {
    title: string;
    shape: ShapeKind;
    color: JellyColorId;
    material: JellyMaterialId;
    time?: string;
  }) => {
    sound.playClick(760);
    const iso = getDayIso(activeDay);
    const newTask: PlannerTask = {
      id: uid('task'),
      title: payload.title,
      shape: payload.shape,
      color: payload.color,
      material: payload.material,
      time: payload.time,
      done: false,
      createdAt: Date.now(),
    };
    setState((prev) => {
      const day = prev.days[iso] || createEmptyDay(iso);
      return {
        ...prev,
        days: {
          ...prev.days,
          [iso]: {
            ...day,
            tasks: [...day.tasks, newTask],
          },
        },
      };
    });
    setSelectedTaskId(newTask.id);
  };

  const handleUpdateTask = (
    taskId: string,
    patch: Partial<Pick<PlannerTask, 'title' | 'shape' | 'color' | 'material' | 'time'>>
  ) => {
    const iso = getDayIso(activeDay);
    setState((prev) => {
      const day = prev.days[iso] || createEmptyDay(iso);
      return {
        ...prev,
        days: {
          ...prev.days,
          [iso]: {
            ...day,
            tasks: day.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
          },
        },
      };
    });
  };

  const handleToggleTask = (taskId: string) => {
    const iso = getDayIso(activeDay);
    const day = getDayData(stateRef.current, activeDay);
    const target = day.tasks.find((t) => t.id === taskId);
    if (!target) return;

    if (!target.done) {
      if (sceneRef.current) {
        autoLaunchedTaskIdsRef.current.add(target.id);
        sceneRef.current.launchTaskPlushie(target.id, target.shape, target.color, target.material);
      }
      setState((prev) => {
        const d = prev.days[iso] || createEmptyDay(iso);
        const alreadyInHistory = prev.history.some((h) => h.taskId === target.id);
        const nextHistory = alreadyInHistory
          ? prev.history
          : [
              ...prev.history,
              {
                id: uid('hist'),
                taskId: target.id,
                title: target.title,
                shape: target.shape,
                color: target.color,
                material: target.material,
                dateIso: iso,
                completedAt: Date.now(),
              },
            ];
        const pts = 12;
        return {
          ...prev,
          totalScore: prev.totalScore + pts,
          history: nextHistory,
          days: {
            ...prev.days,
            [iso]: {
              ...d,
              tasks: d.tasks.map((t) =>
                t.id === taskId ? { ...t, done: true, completedAt: Date.now(), awardedPoints: pts } : t
              ),
            },
          },
        };
      });
    } else {
      sound.playClick(440);
      autoLaunchedTaskIdsRef.current.delete(target.id);
      setState((prev) => {
        const d = prev.days[iso] || createEmptyDay(iso);
        const subtract = target.awardedPoints || 0;
        const nextScored = target.awardedPoints
          ? { ...d.scored, [target.shape]: Math.max(0, d.scored[target.shape] - 1) }
          : d.scored;
        return {
          ...prev,
          totalScore: Math.max(0, prev.totalScore - subtract),
          history: prev.history.filter((h) => h.taskId !== taskId),
          days: {
            ...prev.days,
            [iso]: {
              ...d,
              scored: nextScored,
              tasks: d.tasks.map((t) =>
                t.id === taskId ? { ...t, done: false, completedAt: undefined, awardedPoints: undefined } : t
              ),
            },
          },
        };
      });
    }
  };

  const handleThrowTask = (task: PlannerTask) => {
    sound.unlock();
    sceneRef.current?.launchTaskPlushie(task.id, task.shape, task.color, task.material);
    setSelectedTaskId(null);
  };

  const handleLaunchReward = () => {
    sound.unlock();
    sceneRef.current?.launchRewardJelly();
  };

  const handleDeleteTask = (taskId: string) => {
    sound.playClick(340);
    const iso = getDayIso(activeDay);
    setState((prev) => {
      const d = prev.days[iso] || createEmptyDay(iso);
      return {
        ...prev,
        days: {
          ...prev.days,
          [iso]: {
            ...d,
            tasks: d.tasks.filter((t) => t.id !== taskId),
          },
        },
      };
    });
    if (selectedTaskId === taskId) setSelectedTaskId(null);
  };

  const handleMoveTaskToOtherDay = (taskId: string) => {
    sound.playClick(620);
    const fromIso = getDayIso(activeDay);
    const toKey: DayKey = activeDay === 'today' ? 'tomorrow' : 'today';
    const toIso = getDayIso(toKey);

    setState((prev) => {
      const fromDay = prev.days[fromIso] || createEmptyDay(fromIso);
      const toDay = prev.days[toIso] || createEmptyDay(toIso);
      const moving = fromDay.tasks.find((t) => t.id === taskId);
      if (!moving) return prev;
      return {
        ...prev,
        days: {
          ...prev.days,
          [fromIso]: {
            ...fromDay,
            tasks: fromDay.tasks.filter((t) => t.id !== taskId),
          },
          [toIso]: {
            ...toDay,
            tasks: [...toDay.tasks, { ...moving, done: false, completedAt: undefined }],
          },
        },
      };
    });
    showToast(`منتقل شد به ${toKey === 'today' ? 'امروز' : 'فردا'} ✦`, 'info');
  };

  const handleAdjustGoal = (shape: ShapeKind, delta: number) => {
    sound.playClick(delta > 0 ? 780 : 520);
    const iso = getDayIso(activeDay);
    setState((prev) => {
      const d = prev.days[iso] || createEmptyDay(iso);
      const nextVal = Math.max(0, Math.min(12, d.goals[shape] + delta));
      return {
        ...prev,
        days: {
          ...prev.days,
          [iso]: {
            ...d,
            goals: { ...d.goals, [shape]: nextVal },
          },
        },
      };
    });
  };

  const handleResetDayScore = () => {
    sound.playClick(460);
    const iso = getDayIso(activeDay);
    setState((prev) => {
      const d = prev.days[iso] || createEmptyDay(iso);
      return {
        ...prev,
        days: {
          ...prev.days,
          [iso]: {
            ...d,
            scored: { circle: 0, triangle: 0, square: 0 },
          },
        },
      };
    });
  };

  const handleSpawnBonus = (shape: ShapeKind, color: JellyColorId, material?: JellyMaterialId) => {
    sound.unlock();
    sceneRef.current?.spawnAndLaunchBonus(shape, color, material);
  };

  const handleSelectTheme = (next: ThemeMode) => {
    sound.playClick(next === 'dark' ? 520 : 820);
    setState((prev) => ({ ...prev, theme: next }));
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setState((prev) => ({
      ...prev,
      history: prev.history.filter((h) => h.id !== id),
    }));
  };

  const handleRestoreHistoryEntry = (entry: HistoryEntry) => {
    const todayIso = getDayIso('today');
    const newTask: PlannerTask = {
      id: uid('task'),
      title: entry.title,
      shape: entry.shape,
      color: entry.color,
      material: entry.material,
      done: false,
      createdAt: Date.now(),
    };
    setState((prev) => {
      const d = prev.days[todayIso] || createEmptyDay(todayIso);
      return {
        ...prev,
        history: prev.history.filter((h) => h.id !== entry.id),
        days: {
          ...prev.days,
          [todayIso]: {
            ...d,
            tasks: [...d.tasks, newTask],
          },
        },
      };
    });
    showToast('برگردانده شد به لیست امروز!', 'info', entry.title);
  };

  const handleClearHistory = () => {
    setState((prev) => ({ ...prev, history: [] }));
  };

  return (
    <div className={`app-shell theme-${state.theme}`}>
      {/* Court View */}
      {view === 'court' && <div className="canvas-stage" ref={canvasHostRef} />}

      {/* History 3D Transparent Bucket View */}
      {view === 'history' && (
        <HistoryView
          history={state.history}
          theme={state.theme}
          onBackToCourt={() => setView('court')}
          onDeleteEntry={handleDeleteHistoryEntry}
          onRestoreEntry={handleRestoreHistoryEntry}
          onClearHistory={handleClearHistory}
          panelExpanded={panelExpanded}
          onToggleExpand={() => {
            sound.playClick(panelExpanded ? 540 : 720);
            setPanelExpanded((v) => !v);
          }}
        />
      )}

      {/* Top Windows Vista / Aero Glass Floating Bar */}
      <header
        className={`floating-hud ${
          view === 'history' || panelOpen ? 'with-panel' : 'full-court'
        }`}
      >
        {/* Clean App Brand Pill — Icon + Name only */}
        <button
          type="button"
          className="hud-glass-pill brand-pill"
          onClick={() => {
            sound.playClick(760);
            setView('court');
          }}
        >
          <AppLogoIcon />
          <strong className="brand-name-only">ژله هوپ</strong>
        </button>

        {/* Center Nav Switcher: Court vs History Bucket */}
        <nav className="hud-glass-pill nav-switch-pill" aria-label="بخش‌های برنامه">
          <button
            type="button"
            className={`nav-tab-btn ${view === 'court' ? 'active' : ''}`}
            onClick={() => {
              sound.playClick(690);
              setView('court');
            }}
          >
            <span>زمین پرتاب</span>
          </button>
          <button
            type="button"
            className={`nav-tab-btn ${view === 'history' ? 'active' : ''}`}
            onClick={() => {
              sound.playClick(820);
              setView('history');
            }}
          >
            <Archive size={13} />
            <span>سابقه</span>
            <span className="nav-badge">{state.history.length}</span>
          </button>
        </nav>

        {/* Utility Cluster: Planned Task Score, Rewards, Streak, 4-Theme Picker, Sound */}
        <div className="hud-utilities">
          <AnimatedScore
            value={state.totalScore}
            title="امتیاز کارهای انجام‌شده طبق برنامه"
          />

          {state.rewardsEarned > 0 && (
            <div className="hud-glass-pill reward-pill" title="جوایز هفتگی دریافت‌شده">
              <Award size={14} className="reward-icon" />
              <span className="score-val">{state.rewardsEarned}</span>
            </div>
          )}

          <div className="hud-glass-pill streak-pill" title="روزهای فعال">
            <Flame size={14} className="streak-icon" />
            <span className="score-val">{state.streak}</span>
          </div>

          <div className="hud-glass-pill theme-picker-pill" role="group" aria-label="انتخاب تم رنگی">
            {THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`theme-swatch-btn ${state.theme === t.id ? 'active' : ''}`}
                style={{ background: t.swatch, borderColor: t.border }}
                onClick={() => handleSelectTheme(t.id)}
                title={t.labelFa}
                aria-label={t.labelFa}
              />
            ))}
          </div>

          <button
            type="button"
            className="vista-orb-icon-btn"
            onClick={() => {
              const next = !state.soundEnabled;
              sound.enabled = next;
              if (next) sound.playClick(820);
              setState((prev) => ({ ...prev, soundEnabled: next }));
            }}
            title={state.soundEnabled ? 'خاموش کردن صدا' : 'روشن کردن صدا'}
            aria-label={state.soundEnabled ? 'خاموش کردن صدا' : 'روشن کردن صدا'}
          >
            {state.soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          {view === 'court' && !panelOpen && (
            <button
              type="button"
              className="vista-gloss-btn blue compact"
              onClick={() => {
                sound.playClick(640);
                setPanelOpen(true);
              }}
            >
              <PanelRightOpen size={14} />
              <span>برنامه</span>
            </button>
          )}
        </div>
      </header>

      {/* Floating Celebration Toast */}
      {toast && (
        <div
          key={toast.id}
          className={`aero-toast tone-${toast.tone} ${panelOpen || view === 'history' ? 'with-panel' : ''}`}
        >
          <strong>{toast.text}</strong>
          {toast.sub && <span>{toast.sub}</span>}
        </div>
      )}

      {/* Floating RTL Windows Vista Aero Planner Window */}
      {view === 'court' && panelOpen && (
        <PlannerPanel
          activeDay={activeDay}
          onChangeDay={(d) => {
            sound.playClick(d === 'today' ? 660 : 780);
            setActiveDay(d);
            setSelectedTaskId(null);
          }}
          dayData={currentDayData}
          todayCount={todayData.tasks.filter((t) => !t.done).length}
          tomorrowCount={tomorrowData.tasks.filter((t) => !t.done).length}
          historyCount={state.history.length}
          weeklyProgress={weeklyProgress}
          rewardsEarned={state.rewardsEarned}
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
          onAddTask={handleAddTask}
          onUpdateTask={handleUpdateTask}
          onToggleTask={handleToggleTask}
          onDeleteTask={handleDeleteTask}
          onMoveTaskToOtherDay={handleMoveTaskToOtherDay}
          onThrowTask={handleThrowTask}
          onLaunchReward={handleLaunchReward}
          onAdjustGoal={handleAdjustGoal}
          onSpawnBonus={handleSpawnBonus}
          onResetDayScore={handleResetDayScore}
          onOpenHistory={() => {
            sound.playClick(820);
            setView('history');
          }}
          onCollapse={() => {
            sound.playClick(480);
            setPanelOpen(false);
            setPanelExpanded(false);
          }}
          panelExpanded={panelExpanded}
          onToggleExpand={() => {
            sound.playClick(panelExpanded ? 540 : 720);
            setPanelExpanded((v) => !v);
          }}
        />
      )}
    </div>
  );
}
