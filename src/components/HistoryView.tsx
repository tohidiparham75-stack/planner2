import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Sparkles, Trash2, Undo2, ArrowRight } from 'lucide-react';
import { JELLY_PALETTE, normalizeColorId, SHAPE_META, SHAPE_ORDER } from '../palette';
import { HistoryBucketScene } from '../scene/HistoryBucketScene';
import { sound } from '../sound';
import { formatPersianDateTime } from '../storage';
import { HistoryEntry, ShapeKind, ThemeMode } from '../types';
import { ShapeIcon } from './ShapeIcon';

interface HistoryViewProps {
  history: HistoryEntry[];
  theme: ThemeMode;
  onBackToCourt: () => void;
  onDeleteEntry: (id: string) => void;
  onRestoreEntry: (entry: HistoryEntry) => void;
  onClearHistory: () => void;
  panelExpanded: boolean;
  onToggleExpand: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  theme,
  onBackToCourt,
  onDeleteEntry,
  onRestoreEntry,
  onClearHistory,
  panelExpanded,
  onToggleExpand,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HistoryBucketScene | null>(null);
  const isFirstEntriesEffect = useRef(true);
  const [filterShape, setFilterShape] = useState<'all' | ShapeKind>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visibleHistory = useMemo(() => {
    const filtered =
      filterShape === 'all' ? history : history.filter((h) => h.shape === filterShape);
    return [...filtered].sort((a, b) => b.completedAt - a.completedAt);
  }, [history, filterShape]);

  const shapeCounts = useMemo(() => {
    const c = { circle: 0, triangle: 0, square: 0 };
    history.forEach((h) => {
      c[h.shape] = (c[h.shape] || 0) + 1;
    });
    return c;
  }, [history]);

  useEffect(() => {
    if (!hostRef.current) return;
    const bucket = new HistoryBucketScene(
      hostRef.current,
      {
        onSelectEntry: (entryId) => setSelectedId(entryId),
      },
      theme
    );
    sceneRef.current = bucket;
    bucket.setEntries(visibleHistory, true);

    return () => {
      bucket.dispose();
      sceneRef.current = null;
    };
    // Mount once; updates handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (isFirstEntriesEffect.current) {
      isFirstEntriesEffect.current = false;
      return;
    }
    sceneRef.current?.setEntries(visibleHistory, false);
  }, [visibleHistory]);

  useEffect(() => {
    sceneRef.current?.setSelectedEntryId(selectedId);
  }, [selectedId]);

  const handleReplay = () => {
    sound.playThrow(0.8);
    sceneRef.current?.setEntries(visibleHistory, true);
  };

  return (
    <div className="history-shell">
      {/* Fullscreen Interactive 3D Transparent Bucket Stage */}
      <div className="canvas-stage" ref={hostRef} />

      {/* Bottom Floating Controls for the 3D Bucket */}
      <div className={`bucket-stage-controls ${panelExpanded ? 'hidden-mobile' : ''}`}>
        <div className="aero-hint-pill">
          <Sparkles size={14} className="aero-spark" />
          <span>برای چرخاندن سطل شفاف بکش • روی هر ژله کلیک کن!</span>
        </div>
        <button type="button" className="vista-gloss-btn emerald" onClick={handleReplay}>
          <RotateCcw size={15} />
          <span>ریختن دوباره</span>
        </button>
      </div>

      {/* Right-Side Vista Aero History Glass Window */}
      <aside
        className={`vista-window history-window ${panelExpanded ? 'mobile-expanded' : ''}`}
        aria-label="سابقه کارهای انجام شده"
      >
        <div className="vista-titlebar">
          <div className="vista-title-left">
            <span className="vista-orb-mini" aria-hidden="true" />
            <span className="vista-title-text">HISTORY.BIN</span>
            <span className="vista-ver">سطل سابقه</span>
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
              className="vista-ctrl-btn"
              onClick={() => {
                sound.playClick(580);
                onBackToCourt();
              }}
              title="بازگشت به زمین پرتاب"
              aria-label="بازگشت به زمین پرتاب"
            >
              <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* Scrollable body so mobile sheet never hides history entries */}
        <div className="vista-scroll-body">
        {/* Classic Black WMP LCD Display */}
        <div className="wmp-lcd">
          <span className="wmp-lcd-play">▶</span>
          <span className="wmp-lcd-text">
            {history.length > 0
              ? `BIN: ${history.length} ژله انجام‌شده در سطل`
              : 'سطل فعلاً خالی است...'}
          </span>
          <span className="wmp-lcd-time">{String(history.length).padStart(2, '0')}</span>
        </div>

        {/* Summary Shape Chips */}
        <div className="history-summary-grid">
          {SHAPE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              className={`history-stat-card ${filterShape === s ? 'active' : ''}`}
              onClick={() => {
                sound.playClick(700);
                setFilterShape(filterShape === s ? 'all' : s);
              }}
            >
              <ShapeIcon shape={s} color={SHAPE_META[s].defaultColor} size={22} />
              <div className="history-stat-info">
                <strong>{shapeCounts[s]}</strong>
                <span>{SHAPE_META[s].shortFa}</span>
              </div>
            </button>
          ))}
        </div>

        {/* Filter & Clear Row */}
        <div className="history-toolbar">
          <button
            type="button"
            className={`aero-chip ${filterShape === 'all' ? 'active' : ''}`}
            onClick={() => setFilterShape('all')}
          >
            همه ({history.length})
          </button>
          {history.length > 0 && (
            <button
              type="button"
              className="aero-chip danger"
              onClick={() => {
                sound.playClick(360);
                onClearHistory();
              }}
              title="خالی کردن سطل سابقه"
            >
              <Trash2 size={12} />
              <span>خالی کردن سطل</span>
            </button>
          )}
        </div>

        {/* Scrollable History List synced with 3D bucket */}
        <div className="task-list history-list">
          {visibleHistory.length === 0 ? (
            <div className="empty-state">
              <Sparkles size={22} className="aero-spark" />
              <p>هیچ ژله‌ای اینجا نیست!</p>
              <span>وقتی کارهات رو انجام بدی، خودکار میریزن توی سطل شفاف سه‌بعدی</span>
            </div>
          ) : (
            visibleHistory.map((item) => {
              const pal = JELLY_PALETTE[normalizeColorId(item.color)] || JELLY_PALETTE.aqua;
              const isSelected = selectedId === item.id;
              return (
                <div
                  key={item.id}
                  className={`task-card history-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    sound.playClick(760);
                    setSelectedId(isSelected ? null : item.id);
                  }}
                >
                  <ShapeIcon shape={item.shape} color={item.color} material={item.material} isReward={item.isReward} size={26} />
                  <div className="task-body">
                    <div className="task-title-line">
                      <span className="task-title">{item.title}</span>
                    </div>
                    <div className="task-meta-line">
                      <span
                        className="task-badge"
                        style={{
                          borderColor: item.isReward ? '#d49400' : pal.uiBorder,
                          color: item.isReward ? '#593600' : pal.shadowHex,
                          background: item.isReward ? '#ffe899' : `${pal.tipHex}e6`,
                        }}
                      >
                        {item.isReward ? '🏆 جایزه هفته' : item.isSwish ? '★ سویش' : SHAPE_META[item.shape].shortFa}
                      </span>
                      <span className="history-date">{formatPersianDateTime(item.completedAt)}</span>
                    </div>
                  </div>
                  <div className="task-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="subtle-icon-btn"
                      onClick={() => {
                        sound.playClick(640);
                        onRestoreEntry(item);
                      }}
                      title="برگرداندن به لیست امروز"
                    >
                      <Undo2 size={13} />
                    </button>
                    <button
                      type="button"
                      className="subtle-icon-btn danger"
                      onClick={() => {
                        sound.playClick(340);
                        onDeleteEntry(item.id);
                      }}
                      title="حذف از سطل"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        </div>

        {/* Footer Back Button */}
        <div className="panel-footer">
          <button
            type="button"
            className="vista-gloss-btn blue full-w"
            onClick={() => {
              sound.playClick(680);
              onBackToCourt();
            }}
          >
            <ArrowRight size={15} />
            <span>بازگشت به زمین پرتاب بسکتبال</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
