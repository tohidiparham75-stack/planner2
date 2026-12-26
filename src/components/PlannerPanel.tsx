import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  Award,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  JELLY_COLOR_LIST,
  JELLY_PALETTE,
  MATERIAL_META,
  MATERIAL_ORDER,
  normalizeColorId,
  normalizeMaterialId,
  SHAPE_META,
  SHAPE_ORDER,
} from '../palette';
import { formatPersianDate, formatShortCodeDate, WeeklyProgressInfo } from '../storage';
import { DayData, DayKey, JellyColorId, JellyMaterialId, PlannerTask, ShapeKind } from '../types';
import { ShapeIcon } from './ShapeIcon';

interface PlannerPanelProps {
  activeDay: DayKey;
  onChangeDay: (day: DayKey) => void;
  dayData: DayData;
  todayCount: number;
  tomorrowCount: number;
  historyCount: number;
  weeklyProgress: WeeklyProgressInfo;
  rewardsEarned: number;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onAddTask: (payload: {
    title: string;
    shape: ShapeKind;
    color: JellyColorId;
    material: JellyMaterialId;
    time?: string;
  }) => void;
  onUpdateTask: (
    taskId: string,
    patch: Partial<Pick<PlannerTask, 'title' | 'shape' | 'color' | 'material' | 'time'>>
  ) => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onMoveTaskToOtherDay: (taskId: string) => void;
  onThrowTask: (task: PlannerTask) => void;
  onLaunchReward: () => void;
  onAdjustGoal: (shape: ShapeKind, delta: number) => void;
  onSpawnBonus: (shape: ShapeKind, color: JellyColorId, material: JellyMaterialId) => void;
  onResetDayScore: () => void;
  onOpenHistory: () => void;
  onCollapse: () => void;
  panelExpanded: boolean;
  onToggleExpand: () => void;
}

type FilterMode = 'all' | 'todo' | 'done';

export const PlannerPanel: React.FC<PlannerPanelProps> = ({
  activeDay,
  onChangeDay,
  dayData,
  todayCount,
  tomorrowCount,
  historyCount,
  weeklyProgress,
  rewardsEarned,
  selectedTaskId,
  onSelectTask,
  onAddTask,
  onUpdateTask,
  onToggleTask,
  onDeleteTask,
  onMoveTaskToOtherDay,
  onThrowTask,
  onLaunchReward,
  onAdjustGoal,
  onSpawnBonus,
  onResetDayScore,
  onOpenHistory,
  onCollapse,
  panelExpanded,
  onToggleExpand,
}) => {
  const [title, setTitle] = useState('');
  const [shape, setShape] = useState<ShapeKind>('circle');
  const [color, setColor] = useState<JellyColorId>('aqua');
  const [material, setMaterial] = useState<JellyMaterialId>('matte');
  const [time, setTime] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [showGoalEditor, setShowGoalEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTime, setEditTime] = useState('');

  const handleShapePick = (nextShape: ShapeKind) => {
    setShape(nextShape);
    setColor(SHAPE_META[nextShape].defaultColor);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    onAddTask({
      title: cleaned,
      shape,
      color,
      material,
      time: time.trim() || undefined,
    });
    setTitle('');
    setTime('');
    if (filter === 'done') setFilter('all');
  };

  const startEdit = (task: PlannerTask) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditTime(task.time || '');
  };

  const commitEdit = (taskId: string) => {
    const cleaned = editTitle.trim();
    if (cleaned) {
      onUpdateTask(taskId, { title: cleaned, time: editTime.trim() || undefined });
    }
    setEditingId(null);
  };

  const sortedTasks = useMemo(() => {
    const filtered = dayData.tasks.filter((t) => {
      if (filter === 'todo') return !t.done;
      if (filter === 'done') return t.done;
      return true;
    });
    return filtered.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time) return -1;
      if (b.time) return 1;
      return a.createdAt - b.createdAt;
    });
  }, [dayData.tasks, filter]);

  const otherDayLabel = activeDay === 'today' ? 'فردا' : 'امروز';
  const totalGoal = dayData.goals.circle + dayData.goals.triangle + dayData.goals.square;
  const totalScored =
    Math.min(dayData.scored.circle, dayData.goals.circle) +
    Math.min(dayData.scored.triangle, dayData.goals.triangle) +
    Math.min(dayData.scored.square, dayData.goals.square);
  const doneCount = dayData.tasks.filter((t) => t.done).length;
  const taskTotal = dayData.tasks.length;
  const taskPct = taskTotal > 0 ? Math.round((doneCount / taskTotal) * 100) : 0;

  return (
    <aside
      className={`vista-window planner-window ${panelExpanded ? 'mobile-expanded' : ''}`}
      aria-label="برنامه‌ریز امروز و فردا"
    >
      {/* Clean Header Title Bar */}
      <div className="vista-titlebar">
        <div className="vista-title-left">
          <span className="vista-title-text vista-title-fa">برنامه‌ریز</span>
          <span className="vista-ver">{formatShortCodeDate(dayData.dateIso)}</span>
        </div>
        <div className="vista-title-actions">
          <button
            type="button"
            className="vista-ctrl-btn mobile-expand-btn"
            onClick={onToggleExpand}
            title={panelExpanded ? 'کوچک کردن پنل' : 'بزرگ کردن پنل'}
            aria-label={panelExpanded ? 'کوچک کردن پنل' : 'بزرگ کردن پنل'}
          >
            {panelExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
          <button
            type="button"
            className="vista-ctrl-btn history-mini-btn"
            onClick={onOpenHistory}
            title="سطل سابقه"
            aria-label="سطل سابقه"
          >
            <Archive size={13} />
            <span>{historyCount}</span>
          </button>
          <button
            type="button"
            className="vista-ctrl-btn"
            onClick={onCollapse}
            title="جمع کردن پنل"
            aria-label="جمع کردن پنل"
          >
            <ChevronLeft size={15} />
          </button>
        </div>
      </div>

      {/* Scrollable Inner Body so mobile & short screens never clip the task list */}
      <div className="vista-scroll-body">
      {/* Nostalgic Black WMP LCD Display Ticker */}
      <div className="wmp-lcd">
        <span className="wmp-lcd-play">▶</span>
        <span className="wmp-lcd-text">
          {activeDay === 'today' ? 'TODAY' : 'TMRW'}: {doneCount}/{taskTotal} کار تکمیل • هدف {totalScored}/{totalGoal}
        </span>
        <span className="wmp-lcd-time">{String(taskPct).padStart(2, '0')}%</span>
      </div>

      {/* Mini Vista Glossy Progress Bar */}
      <div className="panel-progress-wrap">
        <div className="vista-progress-track thin">
          <div className="vista-progress-fill" style={{ width: `${taskPct}%` }}>
            <span className="vista-progress-thumb" />
          </div>
        </div>
      </div>

      {/* Weekly 70% On-Time Reward Banner */}
      <div className={`weekly-reward-card ${weeklyProgress.rewardAvailable ? 'ready' : ''}`}>
        <div className="weekly-reward-top">
          <div className="weekly-reward-title">
            <Award size={14} />
            <span>جایزه هفتگی (۷۰٪ به موقع)</span>
          </div>
          <span className="weekly-reward-pct">
            {weeklyProgress.pct}% ({weeklyProgress.doneOnTime}/{weeklyProgress.total})
          </span>
        </div>
        <div className="weekly-reward-track">
          <div
            className="weekly-reward-fill"
            style={{ width: `${Math.min(100, weeklyProgress.pct)}%` }}
          />
          <span className="weekly-reward-mark" title="هدف ۷۰٪" />
        </div>
        {weeklyProgress.rewardAvailable ? (
          <button type="button" className="reward-launch-btn" onClick={onLaunchReward}>
            <Sparkles size={13} />
            <span>جایزه طلایی آماده است! بنداز توی سبد</span>
          </button>
        ) : weeklyProgress.claimedThisWeek ? (
          <span className="weekly-reward-note claimed">
            جایزه این هفته دریافت شد • مجموع جوایز: {rewardsEarned}
          </span>
        ) : (
          <span className="weekly-reward-note">
            با انجام ۷۰٪ کارهای ۷ روز گذشته، ژله طلایی جایزه می‌گیری!
          </span>
        )}
      </div>

      {/* Day Switcher Tabs */}
      <div className="panel-section day-tabs-wrap">
        <div className="day-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeDay === 'today'}
            className={`day-tab ${activeDay === 'today' ? 'active' : ''}`}
            onClick={() => onChangeDay('today')}
          >
            <span>امروز</span>
            <span className="tab-pill-count">{todayCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeDay === 'tomorrow'}
            className={`day-tab ${activeDay === 'tomorrow' ? 'active' : ''}`}
            onClick={() => onChangeDay('tomorrow')}
          >
            <span>فردا</span>
            <span className="tab-pill-count">{tomorrowCount}</span>
          </button>
        </div>

        <div className="day-subtitle-row">
          <span className="day-persian-date">{formatPersianDate(dayData.dateIso)}</span>
          <button
            type="button"
            className={`aero-chip ${showGoalEditor ? 'active' : ''}`}
            onClick={() => setShowGoalEditor((v) => !v)}
          >
            <Sparkles size={11} />
            <span>هدف ({totalScored}/{totalGoal})</span>
          </button>
        </div>

        {showGoalEditor && (
          <div className="goal-editor-box">
            <div className="goal-editor-header">
              <span>تعداد ژله‌های لازم برای هدف {activeDay === 'today' ? 'امروز' : 'فردا'}</span>
              <button
                type="button"
                className="link-reset-btn"
                onClick={onResetDayScore}
                title="صفر کردن امتیاز پرتاب امروز"
              >
                <RotateCcw size={12} />
                ریست
              </button>
            </div>
            <div className="goal-editor-grid">
              {SHAPE_ORDER.map((s) => (
                <div key={s} className="goal-step-card">
                  <ShapeIcon shape={s} color={SHAPE_META[s].defaultColor} size={22} />
                  <span className="goal-step-name">{SHAPE_META[s].shortFa}</span>
                  <div className="goal-stepper">
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => onAdjustGoal(s, -1)}
                      aria-label={`کم کردن هدف ${SHAPE_META[s].shortFa}`}
                    >
                      <Minus size={11} />
                    </button>
                    <span className="stepper-val">{dayData.goals[s]}</span>
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => onAdjustGoal(s, 1)}
                      aria-label={`زیاد کردن هدف ${SHAPE_META[s].shortFa}`}
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Add Task Composer */}
      <form className="composer-card" onSubmit={handleSubmit}>
        <div className="composer-input-row">
          <input
            type="text"
            className="vista-input"
            placeholder={`یه کار برای ${activeDay === 'today' ? 'امروز' : 'فردا'} بنویس...`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={90}
          />
          <button type="submit" className="vista-add-btn" disabled={!title.trim()} aria-label="افزودن کار">
            <Plus size={19} strokeWidth={2.75} />
          </button>
        </div>

        <div className="composer-options-row">
          <div className="shape-picker" role="group" aria-label="انتخاب شکل ژله‌ای">
            {SHAPE_ORDER.map((s) => (
              <button
                key={s}
                type="button"
                className={`shape-pick-btn ${shape === s ? 'active' : ''}`}
                onClick={() => handleShapePick(s)}
                title={SHAPE_META[s].labelFa}
              >
                <ShapeIcon
                  shape={s}
                  color={shape === s ? color : SHAPE_META[s].defaultColor}
                  material={material}
                  size={18}
                />
                <span>{SHAPE_META[s].shortFa}</span>
              </button>
            ))}
          </div>

          <label className="time-pill" title="ساعت اختیاری">
            <Clock size={12} />
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label="ساعت کار"
            />
          </label>
        </div>

        <div className="material-picker-row" role="group" aria-label="انتخاب متریال شی">
          <span className="picker-mini-label">جنس:</span>
          {MATERIAL_ORDER.map((m) => (
            <button
              key={m}
              type="button"
              className={`material-pick-btn ${material === m ? 'active' : ''}`}
              onClick={() => setMaterial(m)}
              title={MATERIAL_META[m].descFa}
            >
              {MATERIAL_META[m].labelFa}
            </button>
          ))}
        </div>

        <div className="color-row" role="group" aria-label="رنگ ژله">
          {JELLY_COLOR_LIST.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`color-swatch ${color === c.id ? 'active' : ''}`}
              style={{ background: c.uiBg, borderColor: c.uiBorder }}
              onClick={() => setColor(c.id)}
              title={c.nameFa}
              aria-label={c.nameFa}
            />
          ))}
        </div>
      </form>

      {/* Filter Row */}
      <div className="panel-section filter-bar">
        <div className="filter-pills">
          {(
            [
              ['all', `همه (${dayData.tasks.length})`],
              ['todo', `مانده (${dayData.tasks.length - doneCount})`],
              ['done', `انجام‌شده (${doneCount})`],
            ] as [FilterMode, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`aero-chip ${filter === key ? 'active' : ''}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Task List */}
      <div className="task-list" role="list">
        {sortedTasks.length === 0 ? (
          <div className="empty-state">
            <Sparkles size={20} className="aero-spark" />
            <p>هنوز کاری اینجا نیست!</p>
            <span>یک تسک اضافه کن تا ژله‌اش بیاد توی زمین</span>
          </div>
        ) : (
          sortedTasks.map((task) => {
            const pal = JELLY_PALETTE[normalizeColorId(task.color)] || JELLY_PALETTE.aqua;
            const isSelected = selectedTaskId === task.id;
            const isEditing = editingId === task.id;

            return (
              <div
                key={task.id}
                role="listitem"
                className={`task-card ${task.done ? 'done' : ''} ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectTask(isSelected ? null : task.id)}
              >
                <button
                  type="button"
                  className={`task-check ${task.done ? 'checked' : ''}`}
                  style={
                    task.done
                      ? { background: pal.uiBg, borderColor: pal.uiBorder, color: pal.uiText }
                      : { borderColor: pal.uiBorder }
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleTask(task.id);
                  }}
                  aria-label={task.done ? 'برگرداندن کار' : 'تکمیل و پرتاب به تور'}
                >
                  {task.done && <Check size={13} strokeWidth={3} />}
                </button>

                <div className="task-body">
                  {isEditing ? (
                    <div className="task-edit-form" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        className="vista-input small"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit(task.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                      />
                      <div className="task-edit-actions">
                        <input
                          type="time"
                          className="edit-time-input"
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                        />
                        <button type="button" className="mini-action save" onClick={() => commitEdit(task.id)}>
                          <Check size={12} /> ذخیره
                        </button>
                        <button type="button" className="mini-action" onClick={() => setEditingId(null)}>
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="task-title-line">
                        <ShapeIcon shape={task.shape} color={task.color} material={task.material} size={19} />
                        <span className="task-title">{task.title}</span>
                      </div>
                      <div className="task-meta-line">
                        <span
                          className="task-badge"
                          style={{
                            color: pal.shadowHex,
                            borderColor: `${pal.baseHex}88`,
                            background: `${pal.tipHex}e6`,
                          }}
                        >
                          {SHAPE_META[task.shape].shortFa} • {MATERIAL_META[normalizeMaterialId(task.material)].labelFa}
                        </span>
                        {task.time && (
                          <span className="task-time">
                            <Clock size={10} /> {task.time}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="task-actions" onClick={(e) => e.stopPropagation()}>
                    {!task.done && (
                      <button
                        type="button"
                        className="throw-btn"
                        style={{ background: pal.uiBg, color: pal.uiText, borderColor: pal.uiBorder }}
                        onClick={() => onThrowTask(task)}
                        title="پرتاب ژله به تور بسکتبال!"
                      >
                        پرتاب!
                      </button>
                    )}
                    <button
                      type="button"
                      className="subtle-icon-btn"
                      onClick={() => onMoveTaskToOtherDay(task.id)}
                      title={`انتقال به ${otherDayLabel}`}
                      aria-label={`انتقال به ${otherDayLabel}`}
                    >
                      <ArrowLeftRight size={13} />
                    </button>
                    <button
                      type="button"
                      className="subtle-icon-btn"
                      onClick={() => startEdit(task)}
                      title="ویرایش"
                      aria-label="ویرایش"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="subtle-icon-btn danger"
                      onClick={() => onDeleteTask(task.id)}
                      title="حذف"
                      aria-label="حذف"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      </div>

      {/* Bottom Quick-Launch Jelly Dock */}
      <div className="panel-footer">
        <span className="footer-label">پرتاب آزاد ژله:</span>
        <div className="quick-launch-row">
          {SHAPE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              className="quick-jelly-btn"
              onClick={() => onSpawnBonus(s, SHAPE_META[s].defaultColor, material)}
              title={`پرتاب آزاد ${SHAPE_META[s].labelFa} (${MATERIAL_META[material].labelFa})`}
            >
              <ShapeIcon shape={s} color={SHAPE_META[s].defaultColor} material={material} size={18} />
              <span>+{SHAPE_META[s].shortFa}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
