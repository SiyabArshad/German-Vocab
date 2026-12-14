import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Gamepad2,
  HelpCircle,
  Lock,
  LogIn,
  Search,
  Trash2,
  Layers,
} from 'lucide-react';
import type { CategoryFilter, LevelKey, VocabularyWord } from '../data/types';
import { wordById } from '../data/vocabData';
import { VocabularyCard } from './VocabularyCard';
import { FlashcardDeck } from './FlashcardDeck';
import { QuizMode } from './QuizMode';

interface ImportantWordsViewProps {
  isLoggedIn: boolean;
  activeLevel: LevelKey;
  onSelectLevel: (level: LevelKey) => void;
  importantIds: Set<string>;
  masteredIds: Set<string>;
  isReverse: boolean;
  onToggleMaster: (wordId: string, e: React.MouseEvent) => void;
  onToggleImportant: (wordId: string, e: React.MouseEvent) => void;
  onRemember: (wordId: string) => void;
  onUnremember: (wordId: string) => void;
  onRecordQuizResult: (wordId: string, passed: boolean) => void;
  onClearImportantScope: (target: LevelKey | 'all') => void;
  onRequireAuth: (reason?: string) => void;
  onStartImportantQuizGame: (quizScope: LevelKey | 'all') => void;
}

export const ImportantWordsView: React.FC<ImportantWordsViewProps> = ({
  isLoggedIn,
  activeLevel,
  onSelectLevel,
  importantIds,
  masteredIds,
  isReverse,
  onToggleMaster,
  onToggleImportant,
  onRemember,
  onUnremember,
  onRecordQuizResult,
  onClearImportantScope,
  onRequireAuth,
  onStartImportantQuizGame,
}) => {
  const [subView, setSubView] = useState<'list' | 'flashcards' | 'quiz'>('list');
  const [scope, setScope] = useState<'current_level' | 'all_levels'>('current_level');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [topicFilter, setTopicFilter] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');

  const savedWords: VocabularyWord[] = useMemo(() => {
    if (!isLoggedIn) return [];
    const list: VocabularyWord[] = [];
    importantIds.forEach((id) => {
      const w = wordById.get(id);
      if (w) list.push(w);
    });
    // Keep deterministic order by level and topicId for clean revision across topics
    return list.sort((a, b) => {
      if (a.level !== b.level) return a.level === 'a1_a2' ? -1 : 1;
      return a.topicId - b.topicId;
    });
  }, [isLoggedIn, importantIds]);

  const a1Count = useMemo(
    () => savedWords.filter((w) => w.level === 'a1_a2').length,
    [savedWords]
  );
  const b1Count = useMemo(
    () => savedWords.filter((w) => w.level === 'b1_b2').length,
    [savedWords]
  );

  const scopedWords = useMemo(() => {
    if (scope === 'current_level') {
      return savedWords.filter((w) => w.level === activeLevel);
    }
    return savedWords;
  }, [savedWords, scope, activeLevel]);

  // Topics represented in the current scoped saved words
  const topicOptions = useMemo(() => {
    const map = new Map<number, { id: number; name: string; level: LevelKey; count: number }>();
    scopedWords.forEach((w) => {
      const existing = map.get(w.topicId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(w.topicId, {
          id: w.topicId,
          name: w.topicName,
          level: w.level,
          count: 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.id - b.id);
  }, [scopedWords]);

  const activeTopicFilter =
    topicFilter !== 'all' && topicOptions.some((t) => t.id === topicFilter)
      ? topicFilter
      : 'all';

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedWords.filter((w) => {
      if (activeTopicFilter !== 'all' && w.topicId !== activeTopicFilter) return false;
      if (category === 'noun' && w.pos !== 'noun') return false;
      if (category === 'verb' && w.pos !== 'verb') return false;
      if (category === 'adjective' && w.pos !== 'adjective') return false;
      if (category === 'other' && ['noun', 'verb', 'adjective'].includes(w.pos)) return false;

      if (!q) return true;
      return (
        w.de.toLowerCase().includes(q) ||
        w.en.toLowerCase().includes(q) ||
        w.topicName.toLowerCase().includes(q) ||
        w.sentence.toLowerCase().includes(q) ||
        (w.perfekt ? w.perfekt.toLowerCase().includes(q) : false)
      );
    });
  }, [scopedWords, activeTopicFilter, category, search]);

  const currentLevelLabel = activeLevel === 'a1_a2' ? 'A1 – A2' : 'B1 – B2';
  const scopeLabel = scope === 'all_levels' ? 'All Levels' : currentLevelLabel;
  const quizScope: LevelKey | 'all' = scope === 'all_levels' ? 'all' : activeLevel;

  const handleSelectLevelPill = (lvl: LevelKey) => {
    setScope('current_level');
    setTopicFilter('all');
    if (lvl !== activeLevel) {
      onSelectLevel(lvl);
    }
  };

  if (!isLoggedIn) {
    return (
      <div className="important-locked-card">
        <div className="important-locked-icon">
          <Lock size={34} />
        </div>
        <h2>Saved Important Words (Sign-In Required)</h2>
        <p>
          Mark difficult or high-priority words while studying any topic and revise all saved words
          for A1–A2 or B1–B2 in one place.
        </p>
        <button
          type="button"
          className="quiz-action-btn primary"
          onClick={() => onRequireAuth('Sign in to save important words for later revision!')}
        >
          <LogIn size={18} />
          <span>Sign In / Register</span>
        </button>
      </div>
    );
  }

  return (
    <div className="important-view-container">
      <div className="important-header-banner">
        <div className="important-title-area">
          <div className="important-badge-pill">
            <Bookmark size={14} fill="currentColor" /> {scopeLabel} Revision Hub
          </div>
          <h2 className="topic-main-title">
            Saved Words — {scopeLabel}
          </h2>
          <p className="topic-sub-info">
            {scopedWords.length} {scopedWords.length === 1 ? 'word' : 'words'} saved across{' '}
            {topicOptions.length} {topicOptions.length === 1 ? 'topic' : 'topics'} in {scopeLabel} for one-place revision
          </p>
        </div>

        <div className="important-banner-actions">
          <button
            type="button"
            className={`topic-action-btn ${subView === 'list' ? 'flashcards-btn' : ''}`}
            onClick={() => setSubView('list')}
            disabled={scopedWords.length === 0}
          >
            <Layers size={16} /> Cards ({scopedWords.length})
          </button>
          <button
            type="button"
            className={`topic-action-btn ${subView === 'flashcards' ? 'flashcards-btn' : ''}`}
            onClick={() => setSubView('flashcards')}
            disabled={scopedWords.length === 0}
          >
            <BookOpen size={16} /> Flashcards
          </button>
          <button
            type="button"
            className={`topic-action-btn ${subView === 'quiz' ? 'flashcards-btn' : ''}`}
            onClick={() => setSubView('quiz')}
            disabled={scopedWords.length === 0}
          >
            <HelpCircle size={16} /> Test & Retention
          </button>
          <button
            type="button"
            className="topic-action-btn test-btn"
            onClick={() => onStartImportantQuizGame(quizScope)}
            disabled={scopedWords.length === 0}
            title={`Play 5-second Quiz Game on your ${scopeLabel} saved words`}
          >
            <Gamepad2 size={16} /> 5s Quiz Game
          </button>
          {scopedWords.length > 0 && (
            <button
              type="button"
              className="important-clear-btn"
              onClick={() => {
                const confirmMsg =
                  scope === 'all_levels'
                    ? `Clear all ${scopedWords.length} saved important words across all levels?`
                    : `Clear all ${scopedWords.length} saved important words in ${currentLevelLabel}?`;
                if (window.confirm(confirmMsg)) {
                  onClearImportantScope(quizScope);
                }
              }}
              title={`Clear saved words in ${scopeLabel}`}
            >
              <Trash2 size={15} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Level Scope Switcher (always visible so user can jump between A1-A2 and B1-B2 saved lists) */}
      <div className="important-controls-row">
        <div className="important-scope-pills" role="group" aria-label="Saved words level filter">
          <button
            type="button"
            className={`cat-pill ${scope === 'current_level' && activeLevel === 'a1_a2' ? 'active' : ''}`}
            aria-pressed={scope === 'current_level' && activeLevel === 'a1_a2'}
            onClick={() => handleSelectLevelPill('a1_a2')}
          >
            A1 – A2 ({a1Count})
          </button>
          <button
            type="button"
            className={`cat-pill ${scope === 'current_level' && activeLevel === 'b1_b2' ? 'active' : ''}`}
            aria-pressed={scope === 'current_level' && activeLevel === 'b1_b2'}
            onClick={() => handleSelectLevelPill('b1_b2')}
          >
            B1 – B2 ({b1Count})
          </button>
          <button
            type="button"
            className={`cat-pill ${scope === 'all_levels' ? 'active' : ''}`}
            aria-pressed={scope === 'all_levels'}
            onClick={() => {
              setScope('all_levels');
              setTopicFilter('all');
            }}
          >
            All Levels ({savedWords.length})
          </button>
        </div>

        {subView === 'list' && scopedWords.length > 0 && (
          <div className="important-list-filters">
            {topicOptions.length > 1 && (
              <select
                className="important-topic-select"
                aria-label="Filter saved words by topic"
                value={activeTopicFilter === 'all' ? 'all' : String(activeTopicFilter)}
                onChange={(e) => {
                  const val = e.target.value;
                  setTopicFilter(val === 'all' ? 'all' : Number(val));
                }}
              >
                <option value="all">All Topics ({scopedWords.length})</option>
                {topicOptions.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    #{t.id} {t.name} ({t.count})
                  </option>
                ))}
              </select>
            )}

            <div className="topic-search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder={`Search ${scopeLabel} saved words...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="topic-search-input"
              />
              {search && (
                <button
                  type="button"
                  className="clear-search-btn"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {scopedWords.length === 0 ? (
        <div className="quiz-empty-state">
          <Bookmark size={42} />
          <h3>
            {savedWords.length === 0
              ? 'No important words saved yet'
              : `No saved words in ${currentLevelLabel} yet`}
          </h3>
          <p>
            {savedWords.length === 0
              ? 'Tap the bookmark icon on any vocabulary card or flashcard across any topic, and all your saved words for A1–A2 and B1–B2 will appear here.'
              : `Bookmark words in any ${currentLevelLabel} topic and they will all be collected here for quick revision without jumping between topics.`}
          </p>
          {scope === 'current_level' && activeLevel === 'a1_a2' && b1Count > 0 && (
            <button
              type="button"
              className="mode-btn active"
              style={{ marginTop: '14px' }}
              onClick={() => handleSelectLevelPill('b1_b2')}
            >
              View B1 – B2 Saved Words ({b1Count})
            </button>
          )}
          {scope === 'current_level' && activeLevel === 'b1_b2' && a1Count > 0 && (
            <button
              type="button"
              className="mode-btn active"
              style={{ marginTop: '14px' }}
              onClick={() => handleSelectLevelPill('a1_a2')}
            >
              View A1 – A2 Saved Words ({a1Count})
            </button>
          )}
        </div>
      ) : (
        <>
          {subView === 'list' && (
            <>
              <div className="category-filter-pills" style={{ marginBottom: '4px' }}>
                {(['all', 'noun', 'verb', 'adjective', 'other'] as CategoryFilter[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`cat-pill ${cat !== 'all' ? `cat-${cat}` : ''} ${category === cat ? 'active' : ''}`}
                    onClick={() => setCategory(cat)}
                  >
                    {cat === 'all'
                      ? 'All Types'
                      : cat === 'noun'
                      ? 'Nouns'
                      : cat === 'verb'
                      ? 'Verbs'
                      : cat === 'adjective'
                      ? 'Adjectives'
                      : 'Others'}
                  </button>
                ))}
              </div>

              {filteredWords.length === 0 ? (
                <div className="empty-state">
                  <Search size={36} />
                  <h3>No matching saved words</h3>
                  <p>Try clearing the search or switching topic/category filters.</p>
                </div>
              ) : (
                <div className="vocab-cards-grid">
                  {filteredWords.map((w) => (
                    <VocabularyCard
                      key={w.id}
                      item={w}
                      isMastered={masteredIds.has(w.id)}
                      isImportant={importantIds.has(w.id)}
                      isLoggedIn={isLoggedIn}
                      onToggleMaster={onToggleMaster}
                      onToggleImportant={onToggleImportant}
                      isReverse={isReverse}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {subView === 'flashcards' && (
            <FlashcardDeck
              key={`imp_deck_${scope}_${activeLevel}`}
              vocabList={scopedWords}
              masteredIds={masteredIds}
              importantIds={importantIds}
              isLoggedIn={isLoggedIn}
              onToggleMaster={onToggleMaster}
              onToggleImportant={onToggleImportant}
              onRequireAuth={onRequireAuth}
              isReverse={isReverse}
              hideImportantFilter={true}
            />
          )}

          {subView === 'quiz' && (
            <QuizMode
              key={`imp_quiz_${scope}_${activeLevel}`}
              vocabList={scopedWords}
              masteredIds={masteredIds}
              importantIds={importantIds}
              isLoggedIn={isLoggedIn}
              isReverse={isReverse}
              onRemember={onRemember}
              onUnremember={onUnremember}
              onRecordResult={onRecordQuizResult}
              onRequireAuth={onRequireAuth}
              hideImportantTab={true}
              initialTestMode="all"
            />
          )}
        </>
      )}
    </div>
  );
};
