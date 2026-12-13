import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  BookOpen,
  HelpCircle,
  Layers,
  RotateCcw,
  LogIn,
  LogOut,
  CheckCircle2,
  GraduationCap,
  Bookmark,
  Gamepad2,
  Lock
} from 'lucide-react';
import { levels, topicById } from './data/vocabData';
import type { LevelKey, StudyMode, TopicData, VocabularyWord } from './data/types';
import { useAuth } from './services/useAuth';
import {
  getLocalMasteredIds,
  saveLocalMasteredIds,
  getLocalImportantIds,
  subscribeToCloudProgress,
  syncWordRemembered,
  syncWordImportant,
  clearUserImportantWords,
  recordQuizResult,
  resetAllUserProgress,
} from './services/progressService';
import { AuthModal } from './components/AuthModal';
import { StatsDashboard } from './components/StatsDashboard';
import { TopicSelector } from './components/TopicSelector';
import { TopicView } from './components/TopicView';
import { FlashcardDeck } from './components/FlashcardDeck';
import { QuizMode } from './components/QuizMode';
import { ImportantWordsView } from './components/ImportantWordsView';
import { TopicQuizGame } from './components/TopicQuizGame';
import './App.css';

function App() {
  const { user, openAuthModal, logout, pendingWordId, clearPendingWord } = useAuth();
  const isLoggedIn = Boolean(user);

  // Active level: Beginner (A1-A2) or Intermediate (B1-B2)
  const [levelKey, setLevelKey] = useState<LevelKey>(() => {
    const saved = localStorage.getItem('german_level_key');
    return saved === 'b1_b2' ? 'b1_b2' : 'a1_a2';
  });

  const currentLevelInfo = levels[levelKey];

  // Active topic inside the level
  const [selectedTopicId, setSelectedTopicId] = useState<number | 'all'>(() => {
    return currentLevelInfo.topics[0]?.id || 1;
  });

  // Study mode
  const [mode, setMode] = useState<StudyMode>('cards');
  const [gameUseImportant, setGameUseImportant] = useState(false);

  // Translation direction
  const [isReverse, setIsReverse] = useState<boolean>(() => {
    return localStorage.getItem('german_vocab_reverse') === 'true';
  });

  // Mastered words & important words (separated cleanly between guest and logged-in user)
  const [guestMasteredIds, setGuestMasteredIds] = useState<Set<string>>(() => getLocalMasteredIds(null));
  const [cloudMasteredIds, setCloudMasteredIds] = useState<Set<string>>(new Set());
  const [cloudImportantIds, setCloudImportantIds] = useState<Set<string>>(new Set());

  const masteredIds = user ? cloudMasteredIds : guestMasteredIds;
  const importantIds = useMemo(
    () => (user ? cloudImportantIds : new Set<string>()),
    [user, cloudImportantIds]
  );

  // Save level and reverse direction preferences
  useEffect(() => {
    localStorage.setItem('german_level_key', levelKey);
  }, [levelKey]);

  useEffect(() => {
    localStorage.setItem('german_vocab_reverse', String(isReverse));
  }, [isReverse]);

  // Subscribe to Firebase Firestore progress when user is logged in
  useEffect(() => {
    if (!user) return;

    // Seed immediately from this user's local cache via microtask, then subscribe to live Firestore updates
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setCloudMasteredIds(getLocalMasteredIds(user.uid));
        setCloudImportantIds(getLocalImportantIds(user.uid));
      }
    });

    const unsubscribe = subscribeToCloudProgress(user.uid, (cloudMastered, _reviews, cloudImportant) => {
      if (!cancelled) {
        setCloudMasteredIds(new Set(cloudMastered));
        setCloudImportantIds(new Set(cloudImportant));
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user]);

  // Toggle master status (works both offline/guest and logged in)
  const handleToggleMaster = useCallback(async (wordId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    const currentSet = user ? cloudMasteredIds : guestMasteredIds;
    const isCurrentlyRemembered = currentSet.has(wordId);
    const updated = await syncWordRemembered(
      user ? user.uid : null,
      wordId,
      !isCurrentlyRemembered,
      currentSet
    );
    if (user) {
      setCloudMasteredIds(updated);
    } else {
      setGuestMasteredIds(updated);
    }
  }, [user, cloudMasteredIds, guestMasteredIds]);

  // Toggle important word status (strictly for logged-in users)
  const handleToggleImportant = useCallback(async (wordId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    if (!user) {
      openAuthModal('Sign in to mark and save important words for later revision!', wordId);
      return;
    }

    const isCurrentlyImportant = cloudImportantIds.has(wordId);
    const updated = await syncWordImportant(
      user.uid,
      wordId,
      !isCurrentlyImportant,
      cloudImportantIds
    );
    setCloudImportantIds(updated);
  }, [user, cloudImportantIds, openAuthModal]);

  // Handle pending important word bookmark after authentication
  useEffect(() => {
    if (user && pendingWordId) {
      const targetId = pendingWordId;
      clearPendingWord();
      const timer = setTimeout(() => {
        if (!cloudImportantIds.has(targetId)) {
          syncWordImportant(user.uid, targetId, true, cloudImportantIds).then(setCloudImportantIds);
        }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [user, pendingWordId, cloudImportantIds, clearPendingWord]);

  // Switch level
  const handleSelectLevel = (newLevel: LevelKey) => {
    setLevelKey(newLevel);
    setSelectedTopicId(levels[newLevel].topics[0]?.id || 'all');
  };

  // Get active topic
  const activeTopic: TopicData | null = useMemo(() => {
    if (selectedTopicId === 'all') return null;
    return topicById.get(selectedTopicId) || currentLevelInfo.topics[0] || null;
  }, [selectedTopicId, currentLevelInfo]);

  // Words list for current selection (topic or whole level)
  const activeVocabList: VocabularyWord[] = useMemo(() => {
    if (activeTopic) return activeTopic.words;
    return currentLevelInfo.words;
  }, [activeTopic, currentLevelInfo]);

  // Mastered count in active level
  const masteredInCurrentLevel = useMemo(() => {
    return currentLevelInfo.words.filter(w => masteredIds.has(w.id)).length;
  }, [currentLevelInfo, masteredIds]);

  // Mark a word as remembered (e.g. from Quiz or Flashcards)
  const handleRememberWord = async (wordId: string) => {
    if (!masteredIds.has(wordId)) {
      const updated = await syncWordRemembered(user ? user.uid : null, wordId, true, masteredIds);
      if (user) {
        setCloudMasteredIds(updated);
      } else {
        setGuestMasteredIds(updated);
      }
    }
  };

  // Unmark a word if missed in retention test
  const handleUnrememberWord = async (wordId: string) => {
    if (masteredIds.has(wordId)) {
      const updated = await syncWordRemembered(user ? user.uid : null, wordId, false, masteredIds);
      if (user) {
        setCloudMasteredIds(updated);
      } else {
        setGuestMasteredIds(updated);
      }
    }
  };

  // Record quiz test result
  const handleRecordQuizResult = async (wordId: string, passed: boolean) => {
    await recordQuizResult(user ? user.uid : null, wordId, passed);
  };

  // Reset all mastered progress
  const handleResetProgress = async () => {
    if (window.confirm('Reset all remembered words? This will clear your progress across all topics.')) {
      await resetAllUserProgress(user ? user.uid : null);
      if (user) {
        setCloudMasteredIds(new Set());
      } else {
        setGuestMasteredIds(new Set());
      }
    }
  };

  const handleClearAllImportant = async () => {
    if (!user) return;
    await clearUserImportantWords(user.uid);
    setCloudImportantIds(new Set());
  };

  const handleLogout = async () => {
    if (user) {
      saveLocalMasteredIds(cloudMasteredIds, user.uid);
    }
    await logout();
    setCloudMasteredIds(new Set());
    setCloudImportantIds(new Set());
    setGuestMasteredIds(getLocalMasteredIds(null));
  };

  return (
    <div className="app-viewport">
      <div className="glow-spot glow-spot-1" />
      <div className="glow-spot glow-spot-2" />

      {/* Firebase Auth Modal */}
      <AuthModal />

      <div className="app-container">
        {/* App Top Navigation Bar */}
        <header className="app-header-nav">
          <div className="header-brand">
            <div className="brand-icon-wrap">
              <GraduationCap size={28} />
            </div>
            <div>
              <h1 className="brand-title">DeutschPro Vocab</h1>
              <p className="brand-tagline">
                Master 2,425+ German words with topic structures & Perfekt tense
              </p>
            </div>
          </div>

          {/* User Account / Sync status */}
          <div className="header-user-panel">
            {user ? (
              <div className="user-logged-box">
                <div className="user-info-text">
                  <span className="user-email-text">{user.email || 'Guest User'}</span>
                  <span className="user-cloud-badge">
                    <CheckCircle2 size={12} /> Cloud Synced
                  </span>
                </div>
                <button
                  type="button"
                  className="user-logout-btn"
                  onClick={handleLogout}
                  title="Sign Out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="header-auth-trigger"
                onClick={() => openAuthModal('Sign in to sync your progress to Firebase Firestore!')}
              >
                <LogIn size={16} />
                <span>Sign In / Register</span>
              </button>
            )}
          </div>
        </header>

        {/* Level Switcher (Beginner A1-A2 vs Intermediate B1-B2) */}
        <div className="level-switcher-bar">
          <div className="level-switcher-pills">
            <button
              type="button"
              className={`level-pill-btn ${levelKey === 'a1_a2' ? 'active' : ''}`}
              onClick={() => handleSelectLevel('a1_a2')}
            >
              <div className="level-pill-title">
                <span className="level-badge-code">A1 – A2</span>
                <span className="level-name">Beginner</span>
              </div>
              <span className="level-pill-count">
                {levels.a1_a2.wordCount} words • 40 topics
              </span>
            </button>

            <button
              type="button"
              className={`level-pill-btn ${levelKey === 'b1_b2' ? 'active' : ''}`}
              onClick={() => handleSelectLevel('b1_b2')}
            >
              <div className="level-pill-title">
                <span className="level-badge-code">B1 – B2</span>
                <span className="level-name">Intermediate</span>
              </div>
              <span className="level-pill-count">
                {levels.b1_b2.wordCount} words • 43 topics
              </span>
            </button>
          </div>

          {/* Translation Direction */}
          <div className="direction-toggle">
            <button
              type="button"
              className={`direction-btn ${!isReverse ? 'active' : ''}`}
              onClick={() => setIsReverse(false)}
              title="German to English"
            >
              DE ➔ EN
            </button>
            <button
              type="button"
              className={`direction-btn ${isReverse ? 'active' : ''}`}
              onClick={() => setIsReverse(true)}
              title="English to German"
            >
              EN ➔ DE
            </button>
          </div>
        </div>

        {/* Stats Dashboard */}
        <StatsDashboard
          currentLevel={currentLevelInfo}
          currentTopic={activeTopic}
          masteredCount={masteredInCurrentLevel}
          totalCount={currentLevelInfo.wordCount}
          onOpenAuth={() => openAuthModal()}
        />

        {/* Study Mode Selector & Controls */}
        <div className="controls-panel">
          <div className="mode-selectors">
            <button
              type="button"
              className={`mode-btn ${mode === 'cards' ? 'active' : ''}`}
              onClick={() => setMode('cards')}
            >
              <Layers size={18} />
              <span>Learn by Topic</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${mode === 'flashcards' ? 'active' : ''}`}
              onClick={() => setMode('flashcards')}
            >
              <BookOpen size={18} />
              <span>Flashcards</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${mode === 'quiz' ? 'active' : ''}`}
              onClick={() => setMode('quiz')}
            >
              <HelpCircle size={18} />
              <span>Test & Retention</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${mode === 'game' ? 'active' : ''}`}
              onClick={() => {
                setGameUseImportant(false);
                setMode('game');
              }}
            >
              <Gamepad2 size={18} />
              <span>Quiz Game (5s)</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${mode === 'important' ? 'active' : ''}`}
              onClick={() => setMode('important')}
              title={isLoggedIn ? 'Revise your saved important words' : 'Sign in to use Saved Important Words'}
            >
              {isLoggedIn ? <Bookmark size={17} /> : <Lock size={16} />}
              <span>
                Saved Words{isLoggedIn ? ` (${importantIds.size})` : ''}
              </span>
            </button>

            {masteredIds.size > 0 && (
              <button
                type="button"
                className="mode-btn reset-btn"
                onClick={handleResetProgress}
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Topic Selector (for single-topic study modes) */}
        {(mode === 'cards' || mode === 'flashcards' || mode === 'quiz') && (
          <TopicSelector
            topics={currentLevelInfo.topics}
            selectedTopicId={selectedTopicId}
            onSelectTopic={(id) => setSelectedTopicId(id)}
            masteredIds={masteredIds}
          />
        )}

        {/* Main Content Area */}
        <main className="main-content">
          {mode === 'cards' && (
            <>
              {activeTopic ? (
                <TopicView
                  key={`topic_${levelKey}_${selectedTopicId}`}
                  topic={activeTopic}
                  masteredIds={masteredIds}
                  importantIds={importantIds}
                  isLoggedIn={isLoggedIn}
                  onToggleMaster={handleToggleMaster}
                  onToggleImportant={handleToggleImportant}
                  isReverse={isReverse}
                  onOpenFlashcards={() => setMode('flashcards')}
                  onOpenTest={() => setMode('quiz')}
                />
              ) : (
                <div className="all-topics-view">
                  <div className="all-topics-banner">
                    <h2>All Topics in {currentLevelInfo.badge} ({currentLevelInfo.topics.length} Topics)</h2>
                    <p>Select any topic above to explore its structured vocabulary by part of speech.</p>
                  </div>
                </div>
              )}
            </>
          )}

          {mode === 'flashcards' && (
            <FlashcardDeck
              key={`deck_${levelKey}_${selectedTopicId}`}
              vocabList={activeVocabList}
              masteredIds={masteredIds}
              importantIds={importantIds}
              isLoggedIn={isLoggedIn}
              onToggleMaster={handleToggleMaster}
              onToggleImportant={handleToggleImportant}
              onRequireAuth={(reason) => openAuthModal(reason)}
              isReverse={isReverse}
            />
          )}

          {mode === 'quiz' && (
            <QuizMode
              key={`quiz_${levelKey}_${selectedTopicId}`}
              vocabList={activeVocabList}
              masteredIds={masteredIds}
              importantIds={importantIds}
              isLoggedIn={isLoggedIn}
              isReverse={isReverse}
              onRemember={handleRememberWord}
              onUnremember={handleUnrememberWord}
              onRecordResult={handleRecordQuizResult}
              onRequireAuth={(reason) => openAuthModal(reason)}
            />
          )}

          {mode === 'game' && (
            <TopicQuizGame
              key={`game_${levelKey}_${gameUseImportant ? 'imp' : 'topics'}`}
              currentLevel={currentLevelInfo}
              initialTopicId={selectedTopicId}
              isReverse={isReverse}
              isLoggedIn={isLoggedIn}
              importantIds={importantIds}
              onToggleImportant={handleToggleImportant}
              onRecordResult={handleRecordQuizResult}
              initialUseImportant={gameUseImportant}
            />
          )}

          {mode === 'important' && (
            <ImportantWordsView
              isLoggedIn={isLoggedIn}
              activeLevel={levelKey}
              importantIds={importantIds}
              masteredIds={masteredIds}
              isReverse={isReverse}
              onToggleMaster={handleToggleMaster}
              onToggleImportant={handleToggleImportant}
              onClearAllImportant={handleClearAllImportant}
              onRequireAuth={(reason) => openAuthModal(reason)}
              onStartImportantQuizGame={() => {
                setGameUseImportant(true);
                setMode('game');
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
