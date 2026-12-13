import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Gamepad2,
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

interface ImportantWordsViewProps {
  isLoggedIn: boolean;
  activeLevel: LevelKey;
  importantIds: Set<string>;
  masteredIds: Set<string>;
  isReverse: boolean;
  onToggleMaster: (wordId: string, e: React.MouseEvent) => void;
  onToggleImportant: (wordId: string, e: React.MouseEvent) => void;
  onClearAllImportant: () => void;
  onRequireAuth: (reason?: string) => void;
  onStartImportantQuizGame: () => void;
}

export const ImportantWordsView: React.FC<ImportantWordsViewProps> = ({
  isLoggedIn,
  activeLevel,
  importantIds,
  masteredIds,
  isReverse,
  onToggleMaster,
  onToggleImportant,
  onClearAllImportant,
  onRequireAuth,
  onStartImportantQuizGame,
}) => {
  const [subView, setSubView] = useState<'list' | 'flashcards'>('list');
  const [scope, setScope] = useState<'all_levels' | 'current_level'>('all_levels');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');

  const savedWords: VocabularyWord[] = useMemo(() => {
    if (!isLoggedIn) return [];
    const list: VocabularyWord[] = [];
    importantIds.forEach((id) => {
      const w = wordById.get(id);
      if (w) list.push(w);
    });
    return list;
  }, [isLoggedIn, importantIds]);

  const scopedWords = useMemo(() => {
    if (scope === 'current_level') {
      return savedWords.filter((w) => w.level === activeLevel);
    }
    return savedWords;
  }, [savedWords, scope, activeLevel]);

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedWords.filter((w) => {
      if (category === 'noun' && w.pos !== 'noun') return false;
      if (category === 'verb' && w.pos !== 'verb') return false;
      if (category === 'adjective' && w.pos !== 'adjective') return false;
      if (category === 'other' && ['noun', 'verb', 'adjective'].includes(w.pos)) return false;

      if (!q) return true;
      return (
        w.de.toLowerCase().includes(q) ||
        w.en.toLowerCase().includes(q) ||
        w.topicName.toLowerCase().includes(q) ||
        w.sentence.toLowerCase().includes(q)
      );
    });
  }, [scopedWords, category, search]);

  if (!isLoggedIn) {
    return (
      <div className="important-locked-card">
        <div className="important-locked-icon">
          <Lock size={34} />
        </div>
        <h2>Saved Important Words (Sign-In Required)</h2>
        <p>
          Mark difficult or high-priority words while studying and revise only your saved list later.
          This feature syncs to your personal account and is available only for logged-in users.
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
            <Bookmark size={14} fill="currentColor" /> Personal Revision List
          </div>
          <h2 className="topic-main-title">Saved Important Words</h2>
          <p className="topic-sub-info">
            {savedWords.length} {savedWords.length === 1 ? 'word' : 'words'} marked for focused revision across your topics
          </p>
        </div>

        <div className="important-banner-actions">
          <button
            type="button"
            className={`topic-action-btn ${subView === 'list' ? 'flashcards-btn' : ''}`}
            onClick={() => setSubView('list')}
            disabled={savedWords.length === 0}
          >
            <Layers size={16} /> Cards ({scopedWords.length})
          </button>
          <button
            type="button"
            className={`topic-action-btn ${subView === 'flashcards' ? 'flashcards-btn' : ''}`}
            onClick={() => setSubView('flashcards')}
            disabled={scopedWords.length === 0}
          >
            <BookOpen size={16} /> Revise Flashcards
          </button>
          <button
            type="button"
            className="topic-action-btn test-btn"
            onClick={onStartImportantQuizGame}
            disabled={savedWords.length === 0}
            title="Play 5-second Quiz Game on your saved important words"
          >
            <Gamepad2 size={16} /> 5s Quiz Game
          </button>
          {savedWords.length > 0 && (
            <button
              type="button"
              className="important-clear-btn"
              onClick={() => {
                if (window.confirm('Clear all saved important words from your revision list?')) {
                  onClearAllImportant();
                }
              }}
              title="Clear all saved words"
            >
              <Trash2 size={15} /> Clear
            </button>
          )}
        </div>
      </div>

      {savedWords.length === 0 ? (
        <div className="quiz-empty-state">
          <Bookmark size={42} />
          <h3>No important words saved yet</h3>
          <p>
            Tap the bookmark icon on any vocabulary card or flashcard to save important words here for quick revision.
          </p>
        </div>
      ) : (
        <>
          <div className="important-controls-row">
            <div className="important-scope-pills">
              <button
                type="button"
                className={`cat-pill ${scope === 'all_levels' ? 'active' : ''}`}
                onClick={() => setScope('all_levels')}
              >
                All Levels ({savedWords.length})
              </button>
              <button
                type="button"
                className={`cat-pill ${scope === 'current_level' ? 'active' : ''}`}
                onClick={() => setScope('current_level')}
              >
                {activeLevel === 'a1_a2' ? 'A1–A2 Only' : 'B1–B2 Only'} (
                {savedWords.filter((w) => w.level === activeLevel).length})
              </button>
            </div>

            {subView === 'list' && (
              <div className="topic-search-box">
                <Search size={16} />
                <input
                  type="text"
                  placeholder="Search saved words..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="topic-search-input"
                />
                {search && (
                  <button
                    type="button"
                    className="clear-search-btn"
                    onClick={() => setSearch('')}
                  >
                    ×
                  </button>
                )}
              </div>
            )}
          </div>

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
                  <p>Try clearing the search or switching level/category filters.</p>
                </div>
              ) : (
                <div className="vocab-cards-grid">
                  {filteredWords.map((w) => (
                    <VocabularyCard
                      key={w.id}
                      item={w}
                      isMastered={masteredIds.has(w.id)}
                      isImportant={true}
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
              key={`imp_deck_${scope}_${scopedWords.length}`}
              vocabList={scopedWords}
              masteredIds={masteredIds}
              importantIds={importantIds}
              isLoggedIn={isLoggedIn}
              onToggleMaster={onToggleMaster}
              onToggleImportant={onToggleImportant}
              onRequireAuth={onRequireAuth}
              isReverse={isReverse}
            />
          )}
        </>
      )}
    </div>
  );
};
