import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  CheckCircle2,
  Clock,
  Gamepad2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Volume2,
  XCircle,
  Zap,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import type { LevelInfo, LevelKey, TopicData, VocabularyWord } from '../data/types';
import { getDistractors, getGermanDistractors, wordById } from '../data/vocabData';
import { parseGermanWord, speakGerman } from '../utils/vocab';

interface TopicQuizGameProps {
  currentLevel: LevelInfo;
  initialTopicId: number | 'all';
  isReverse: boolean;
  isLoggedIn: boolean;
  importantIds: Set<string>;
  onToggleImportant: (wordId: string, e?: React.MouseEvent) => void;
  onRecordResult?: (wordId: string, passed: boolean) => void;
  initialUseImportant?: boolean;
  importantScope?: LevelKey | 'all';
}

type QuestionOutcome = 'correct' | 'wrong' | 'missed';

interface GameQuestion {
  word: VocabularyWord;
  options: string[];
  correctAnswer: string;
}

interface QuestionLog {
  word: VocabularyWord;
  outcome: QuestionOutcome;
  delta: number;
  chosenOption: string | null;
  correctAnswer: string;
}

const QUESTION_TIME_MS = 5000;
const AUTO_ADVANCE_CORRECT_MS = 750;
const AUTO_ADVANCE_REVIEW_MS = 1200;

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export const TopicQuizGame: React.FC<TopicQuizGameProps> = ({
  currentLevel,
  initialTopicId,
  isReverse,
  isLoggedIn,
  importantIds,
  onToggleImportant,
  onRecordResult,
  initialUseImportant = false,
  importantScope,
}) => {
  const activeImportantScope = importantScope ?? currentLevel.key;
  const [phase, setPhase] = useState<'setup' | 'playing' | 'finished'>('setup');
  const [topicSearch, setTopicSearch] = useState('');
  const [useImportantOnly, setUseImportantOnly] = useState(
    initialUseImportant && isLoggedIn && importantIds.size > 0
  );
  const [selectedTopicIds, setSelectedTopicIds] = useState<Set<number>>(() => {
    if (initialTopicId === 'all') {
      return new Set(currentLevel.topics.slice(0, 3).map((t) => t.id));
    }
    const exists = currentLevel.topics.some((t) => t.id === initialTopicId);
    return new Set(exists ? [initialTopicId] : currentLevel.topics.slice(0, 1).map((t) => t.id));
  });
  const [questionLimit, setQuestionLimit] = useState<number | 'all'>(15);

  // Active game state
  const [questions, setQuestions] = useState<GameQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingMs, setRemainingMs] = useState(QUESTION_TIME_MS);
  const [outcome, setOutcome] = useState<QuestionOutcome | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [missedCount, setMissedCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [history, setHistory] = useState<QuestionLog[]>([]);

  const deadlineRef = useRef<number>(0);
  const resolvedRef = useRef<boolean>(false);

  const savedImportantWords = useMemo(() => {
    if (!isLoggedIn) return [];
    const list: VocabularyWord[] = [];
    importantIds.forEach((id) => {
      const w = wordById.get(id);
      if (w && (activeImportantScope === 'all' || w.level === activeImportantScope)) {
        list.push(w);
      }
    });
    return list;
  }, [isLoggedIn, importantIds, activeImportantScope]);

  const filteredTopics: TopicData[] = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    if (!q) return currentLevel.topics;
    return currentLevel.topics.filter(
      (t) => t.topic.toLowerCase().includes(q) || String(t.id).includes(q)
    );
  }, [currentLevel.topics, topicSearch]);

  const pooledWords: VocabularyWord[] = useMemo(() => {
    if (useImportantOnly && isLoggedIn) {
      return savedImportantWords;
    }
    return currentLevel.topics
      .filter((t) => selectedTopicIds.has(t.id))
      .flatMap((t) => t.words);
  }, [useImportantOnly, isLoggedIn, savedImportantWords, currentLevel.topics, selectedTopicIds]);

  const toggleTopic = (topicId: number) => {
    setUseImportantOnly(false);
    setSelectedTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) {
        next.delete(topicId);
      } else {
        next.add(topicId);
      }
      return next;
    });
  };

  const handleSelectAllTopics = () => {
    setUseImportantOnly(false);
    setSelectedTopicIds(new Set(currentLevel.topics.map((t) => t.id)));
  };

  const handleClearTopics = () => {
    setUseImportantOnly(false);
    setSelectedTopicIds(new Set());
  };

  const buildAndStartGame = () => {
    if (pooledWords.length === 0) return;

    const shuffledWords = shuffleArray(pooledWords);
    const chosenWords =
      questionLimit === 'all' ? shuffledWords : shuffledWords.slice(0, questionLimit);

    const built: GameQuestion[] = chosenWords.map((word) => {
      const correctAnswer = isReverse ? word.de : word.en;
      const distractors = isReverse
        ? getGermanDistractors(word, 3)
        : getDistractors(word, 3);
      return {
        word,
        correctAnswer,
        options: shuffleArray([correctAnswer, ...distractors]),
      };
    });

    resolvedRef.current = false;
    deadlineRef.current = Date.now() + QUESTION_TIME_MS;

    setQuestions(built);
    setCurrentIndex(0);
    setRemainingMs(QUESTION_TIME_MS);
    setOutcome(null);
    setSelectedOption(null);
    setScore(0);
    setCorrectCount(0);
    setWrongCount(0);
    setMissedCount(0);
    setStreak(0);
    setBestStreak(0);
    setHistory([]);
    setPhase('playing');
  };

  const currentQuestion = questions[currentIndex];

  // Countdown timer effect during active unanswered question
  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion || outcome !== null) {
      return;
    }

    resolvedRef.current = false;
    deadlineRef.current = Date.now() + QUESTION_TIME_MS;

    const timerId = window.setInterval(() => {
      const left = Math.max(0, deadlineRef.current - Date.now());
      setRemainingMs(left);

      if (left <= 0 && !resolvedRef.current) {
        resolvedRef.current = true;
        window.clearInterval(timerId);
        setOutcome('missed');
        setSelectedOption(null);
        setScore((s) => s - 1);
        setMissedCount((m) => m + 1);
        setStreak(0);
        setHistory((prev) => [
          ...prev,
          {
            word: currentQuestion.word,
            outcome: 'missed',
            delta: -1,
            chosenOption: null,
            correctAnswer: currentQuestion.correctAnswer,
          },
        ]);
        onRecordResult?.(currentQuestion.word.id, false);
      }
    }, 50);

    return () => window.clearInterval(timerId);
  }, [phase, currentIndex, outcome, currentQuestion, onRecordResult]);

  const handleSelectChoice = (choice: string) => {
    if (phase !== 'playing' || !currentQuestion || outcome !== null || resolvedRef.current) {
      return;
    }
    resolvedRef.current = true;

    const isCorrect =
      choice.trim().toLowerCase() === currentQuestion.correctAnswer.trim().toLowerCase();

    setSelectedOption(choice);

    if (isCorrect) {
      setOutcome('correct');
      setScore((s) => s + 1);
      setCorrectCount((c) => c + 1);
      setStreak((prev) => {
        const next = prev + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
      speakGerman(currentQuestion.word.de);
      onRecordResult?.(currentQuestion.word.id, true);
      setHistory((prev) => [
        ...prev,
        {
          word: currentQuestion.word,
          outcome: 'correct',
          delta: 1,
          chosenOption: choice,
          correctAnswer: currentQuestion.correctAnswer,
        },
      ]);
    } else {
      setOutcome('wrong');
      setWrongCount((w) => w + 1);
      setStreak(0);
      onRecordResult?.(currentQuestion.word.id, false);
      setHistory((prev) => [
        ...prev,
        {
          word: currentQuestion.word,
          outcome: 'wrong',
          delta: 0,
          chosenOption: choice,
          correctAnswer: currentQuestion.correctAnswer,
        },
      ]);
    }
  };

  const handleNextQuestion = () => {
    if (currentIndex + 1 >= questions.length) {
      setPhase('finished');
      return;
    }
    resolvedRef.current = false;
    setOutcome(null);
    setSelectedOption(null);
    setRemainingMs(QUESTION_TIME_MS);
    setCurrentIndex((prev) => prev + 1);
  };

  // Automatically advance to the next question after answer or timeout
  useEffect(() => {
    if (phase !== 'playing' || outcome === null) {
      return;
    }

    const delay =
      outcome === 'correct' ? AUTO_ADVANCE_CORRECT_MS : AUTO_ADVANCE_REVIEW_MS;

    const timeoutId = window.setTimeout(() => {
      if (currentIndex + 1 >= questions.length) {
        setPhase('finished');
      } else {
        resolvedRef.current = false;
        setOutcome(null);
        setSelectedOption(null);
        setRemainingMs(QUESTION_TIME_MS);
        setCurrentIndex((prev) => prev + 1);
      }
    }, delay);

    return () => window.clearTimeout(timeoutId);
  }, [phase, outcome, currentIndex, questions.length]);

  // Keyboard shortcuts (1-4 / A-D to answer, Enter / Space for next)
  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (outcome === null) {
        const keyMap: Record<string, number> = {
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
        };
        const idx = keyMap[e.key.toLowerCase()];
        if (idx !== undefined && currentQuestion.options[idx]) {
          e.preventDefault();
          handleSelectChoice(currentQuestion.options[idx]);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleNextQuestion();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // SETUP SCREEN
  if (phase === 'setup') {
    const plannedCount =
      questionLimit === 'all' ? pooledWords.length : Math.min(questionLimit, pooledWords.length);

    return (
      <div className="quiz-game-setup">
        <div className="game-setup-header">
          <div className="game-setup-title-block">
            <div className="game-badge-pill">
              <Gamepad2 size={15} /> Timed Quiz Game
            </div>
            <h2 className="topic-main-title">5-Second Topic Challenge</h2>
            <p className="topic-sub-info">
              Pick one or multiple topics below. Words are randomly shuffled into a fast-paced timed quiz.
            </p>
          </div>

          <div className="game-rules-card">
            <div className="game-rule-item">
              <Clock size={16} className="rule-icon time" />
              <span><strong>5s</strong> per question</span>
            </div>
            <div className="game-rule-item">
              <CheckCircle2 size={16} className="rule-icon plus" />
              <span>Correct: <strong>+1 mark</strong></span>
            </div>
            <div className="game-rule-item">
              <XCircle size={16} className="rule-icon zero" />
              <span>Wrong answer: <strong>0 marks</strong></span>
            </div>
            <div className="game-rule-item">
              <Timer size={16} className="rule-icon minus" />
              <span>Missed / Time up: <strong>-1 mark</strong></span>
            </div>
          </div>
        </div>

        {/* Topic Picker Toolbar */}
        <div className="game-topic-toolbar">
          <div className="topic-search-box" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={16} />
            <input
              type="text"
              placeholder={`Search ${currentLevel.badge} topics...`}
              value={topicSearch}
              onChange={(e) => setTopicSearch(e.target.value)}
              className="topic-search-input"
            />
            {topicSearch && (
              <button
                type="button"
                className="clear-search-btn"
                onClick={() => setTopicSearch('')}
              >
                ×
              </button>
            )}
          </div>

          <div className="game-topic-quick-actions">
            {isLoggedIn && savedImportantWords.length > 0 && (
              <button
                type="button"
                className={`cat-pill cat-important ${useImportantOnly ? 'active' : ''}`}
                onClick={() => setUseImportantOnly((v) => !v)}
              >
                <Bookmark size={13} fill={useImportantOnly ? 'currentColor' : 'none'} />
                Saved {activeImportantScope === 'all' ? 'All Levels' : currentLevel.badge} ({savedImportantWords.length})
              </button>
            )}
            <button type="button" className="cat-pill" onClick={handleSelectAllTopics}>
              Select All ({currentLevel.topics.length})
            </button>
            <button type="button" className="cat-pill" onClick={handleClearTopics}>
              Clear
            </button>
          </div>
        </div>

        {/* Multi-Topic Grid */}
        {!useImportantOnly && (
          <div className="game-topics-grid">
            {filteredTopics.map((topic) => {
              const isSelected = selectedTopicIds.has(topic.id);
              return (
                <button
                  key={topic.id}
                  type="button"
                  className={`game-topic-chip ${isSelected ? 'selected' : ''}`}
                  onClick={() => toggleTopic(topic.id)}
                >
                  <div className="game-topic-chip-top">
                    <span className="topic-tile-id">#{topic.id}</span>
                    <span className="game-topic-count">{topic.words.length} words</span>
                  </div>
                  <span className="game-topic-name">{topic.topic}</span>
                </button>
              );
            })}
          </div>
        )}

        {useImportantOnly && (
          <div className="game-important-banner">
            <Bookmark size={20} fill="currentColor" />
            <div>
              <strong>
                Playing with your {activeImportantScope === 'all' ? 'All Levels' : currentLevel.badge} Saved Words
              </strong>
              <p>
                {savedImportantWords.length} saved words across{' '}
                {activeImportantScope === 'all' ? 'all levels' : `${currentLevel.badge} topics`} will be randomly quizzed.
              </p>
            </div>
          </div>
        )}

        {/* Question Count & Start Bar */}
        <div className="game-start-footer">
          <div className="game-count-selector">
            <span className="game-count-label">
              <SlidersHorizontal size={15} /> Questions:
            </span>
            {([10, 15, 25, 'all'] as const).map((limit) => (
              <button
                key={String(limit)}
                type="button"
                className={`fc-filter-btn ${questionLimit === limit ? 'active' : ''}`}
                onClick={() => setQuestionLimit(limit)}
              >
                {limit === 'all' ? `All (${pooledWords.length})` : limit}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="game-start-btn"
            disabled={pooledWords.length === 0}
            onClick={buildAndStartGame}
          >
            <Play size={18} fill="currentColor" />
            <span>
              Start Quiz Game ({plannedCount} {plannedCount === 1 ? 'word' : 'words'})
            </span>
          </button>
        </div>
      </div>
    );
  }

  // FINISHED SCREEN
  if (phase === 'finished') {
    const maxScore = questions.length;
    const accuracy = Math.round((correctCount / Math.max(1, questions.length)) * 100);

    return (
      <div className="game-result-container">
        <div className="quiz-result-card game-result-card">
          <div className="quiz-result-icon">
            {accuracy >= 80 ? (
              <Award size={52} color="#10b981" />
            ) : (
              <Sparkles size={52} color="#6366f1" />
            )}
          </div>
          <h2 className="quiz-result-title">Quiz Game Complete!</h2>
          <p className="quiz-result-sub">
            Final Score: <strong>{score}</strong> / {maxScore} marks ({accuracy}% accuracy)
          </p>

          <div className="game-result-breakdown">
            <div className="quiz-stat-box stat-plus">
              <span className="quiz-stat-label">Correct (+1)</span>
              <span className="quiz-stat-value">{correctCount}</span>
              <span className="game-stat-pts">+{correctCount} pts</span>
            </div>
            <div className="quiz-stat-box stat-zero">
              <span className="quiz-stat-label">Wrong (0)</span>
              <span className="quiz-stat-value">{wrongCount}</span>
              <span className="game-stat-pts">0 pts</span>
            </div>
            <div className="quiz-stat-box stat-minus">
              <span className="quiz-stat-label">Missed (-1)</span>
              <span className="quiz-stat-value">{missedCount}</span>
              <span className="game-stat-pts">{missedCount > 0 ? `-${missedCount}` : '0'} pts</span>
            </div>
            <div className="quiz-stat-box">
              <span className="quiz-stat-label">Best Streak</span>
              <span className="quiz-stat-value">{bestStreak}</span>
              <span className="game-stat-pts">in a row</span>
            </div>
          </div>

          <div className="game-result-actions">
            <button
              type="button"
              className="quiz-action-btn primary"
              onClick={buildAndStartGame}
            >
              <RotateCcw size={18} /> Play Again (Reshuffle)
            </button>
            <button
              type="button"
              className="game-secondary-btn"
              onClick={() => setPhase('setup')}
            >
              Select Different Topics
            </button>
          </div>
        </div>

        {/* Round Breakdown / Review */}
        {history.length > 0 && (
          <div className="game-history-card">
            <h3 className="game-history-title">Question Review</h3>
            <div className="game-history-list">
              {history.map((entry, idx) => {
                const isImp = isLoggedIn && importantIds.has(entry.word.id);
                return (
                  <div key={`${entry.word.id}_${idx}`} className={`game-history-row ${entry.outcome}`}>
                    <div className="game-history-word">
                      <span className="history-index">#{idx + 1}</span>
                      <div>
                        <div className="history-de">{entry.word.de}</div>
                        <div className="history-en">
                          {entry.word.en} • <span>{entry.word.topicName}</span>
                        </div>
                      </div>
                    </div>

                    <div className="game-history-right">
                      <span className={`history-delta-badge ${entry.outcome}`}>
                        {entry.outcome === 'correct'
                          ? '+1 Correct'
                          : entry.outcome === 'wrong'
                          ? '0 Wrong'
                          : '-1 Missed'}
                      </span>
                      <button
                        type="button"
                        className={`important-btn ${isImp ? 'is-important' : ''}`}
                        onClick={(e) => onToggleImportant(entry.word.id, e)}
                        title={
                          isLoggedIn
                            ? isImp
                              ? 'Saved in Important list'
                              : 'Save as Important for later revision'
                            : 'Sign in to save important words'
                        }
                      >
                        <Bookmark size={14} fill={isImp ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // PLAYING SCREEN
  if (!currentQuestion) return null;

  const { word, options, correctAnswer } = currentQuestion;
  const { article, rest, gender } = parseGermanWord(word.de, word.pos);
  const secondsDisplay = Math.ceil(remainingMs / 1000);
  const timerPercent = Math.max(0, Math.min(100, (remainingMs / QUESTION_TIME_MS) * 100));
  const timerState =
    remainingMs <= 1500 ? 'critical' : remainingMs <= 3000 ? 'warning' : 'safe';

  return (
    <div className="quiz-container game-playing-container">
      {/* Top HUD */}
      <div className="quiz-header-bar game-hud-bar">
        <div className="quiz-counter">
          Question {currentIndex + 1} / {questions.length}
        </div>

        <div className="game-hud-pills">
          <div className="quiz-streak-badge">
            <Zap size={15} /> {streak}
          </div>
          <div className={`game-score-pill ${score < 0 ? 'negative' : ''}`}>
            Score: <strong>{score}</strong>
          </div>
          <button
            type="button"
            className="game-quit-btn"
            onClick={() => setPhase('setup')}
            title="Exit to topic selection"
          >
            Change Topics
          </button>
        </div>
      </div>

      {/* 5-Second Timer Bar */}
      <div className="game-timer-panel">
        <div className="game-timer-label-row">
          <span className={`game-timer-text ${timerState}`}>
            <Clock size={16} />
            {outcome === null
              ? `${secondsDisplay}s remaining`
              : outcome === 'missed'
              ? 'Time expired (0s)'
              : 'Answered in time'}
          </span>
          <span className="game-mini-counts">
            <span className="plus">+{correctCount}</span> •{' '}
            <span className="zero">0×{wrongCount}</span> •{' '}
            <span className="minus">-{missedCount}</span>
          </span>
        </div>
        <div className="game-timer-track">
          <div
            className={`game-timer-fill ${timerState}`}
            style={{ width: `${outcome === null ? timerPercent : 0}%` }}
          />
        </div>
      </div>

      {/* Question Card */}
      <div className="quiz-question-card">
        <div className="quiz-question-meta">
          <span className={`pos-tag pos-${word.pos}`}>{word.pos}</span>
          <span className="quiz-topic-chip">{word.topicName}</span>
        </div>

        <div className="quiz-prompt-area">
          <span className="quiz-prompt-lang">
            {isReverse ? 'Select the German translation:' : 'Select the English translation:'}
          </span>
          <div className="quiz-prompt-word-row">
            <h2 className="quiz-prompt-word">
              {isReverse ? (
                word.en
              ) : (
                <>
                  {article && <span className={`article-prefix ${gender}`}>{article} </span>}
                  {rest}
                </>
              )}
            </h2>
            {!isReverse && (
              <button
                type="button"
                className="quiz-audio-btn"
                onClick={() => speakGerman(word.de)}
                title="Pronounce"
              >
                <Volume2 size={20} />
              </button>
            )}
          </div>
        </div>

        <div className="quiz-options-grid">
          {options.map((opt, idx) => {
            const isSelected = selectedOption === opt;
            const isThisCorrect =
              opt.trim().toLowerCase() === correctAnswer.trim().toLowerCase();

            let optClass = 'quiz-option-btn';
            if (outcome !== null) {
              if (isThisCorrect) {
                optClass += ' correct';
              } else if (isSelected) {
                optClass += ' wrong';
              } else {
                optClass += ' dimmed';
              }
            }

            return (
              <button
                key={`${opt}_${idx}`}
                type="button"
                className={optClass}
                onClick={() => handleSelectChoice(opt)}
                disabled={outcome !== null}
              >
                <span className="option-index-badge">{String.fromCharCode(65 + idx)}</span>
                <span className="option-text">{opt}</span>
                {outcome !== null && isThisCorrect && (
                  <CheckCircle2 size={18} className="option-feedback-icon" />
                )}
                {outcome !== null && isSelected && !isThisCorrect && (
                  <XCircle size={18} className="option-feedback-icon" />
                )}
              </button>
            );
          })}
        </div>

        {/* Feedback after answer or 5s timeout */}
        {outcome !== null && (
          <div
            className={`quiz-feedback-box ${
              outcome === 'correct' ? 'correct' : 'wrong'
            }`}
          >
            <div className="feedback-header">
              {outcome === 'correct' && (
                <>
                  <CheckCircle2 size={20} color="#10b981" />
                  <span className="feedback-title">Correct! +1 mark</span>
                </>
              )}
              {outcome === 'wrong' && (
                <>
                  <XCircle size={20} color="#ef4444" />
                  <span className="feedback-title">
                    Wrong solution (0 marks). Answer: <strong>{correctAnswer}</strong>
                  </span>
                </>
              )}
              {outcome === 'missed' && (
                <>
                  <Timer size={20} color="#f59e0b" />
                  <span className="feedback-title">
                    Time&apos;s up! Missed (-1 mark). Answer: <strong>{correctAnswer}</strong>
                  </span>
                </>
              )}
            </div>

            <div className="feedback-details">
              <p className="feedback-sentence">
                <strong>Example:</strong> &quot;{word.sentence}&quot;
              </p>
            </div>

            <div className="feedback-actions">
              <span className="game-auto-advance-hint">
                {currentIndex + 1 >= questions.length
                  ? 'Finishing game...'
                  : 'Next question automatically...'}
              </span>

              <button
                type="button"
                className={`important-btn ${isLoggedIn && importantIds.has(word.id) ? 'is-important' : ''}`}
                onClick={(e) => onToggleImportant(word.id, e)}
                title={
                  isLoggedIn
                    ? importantIds.has(word.id)
                      ? 'Saved as Important'
                      : 'Save word as Important for later revision'
                    : 'Sign in to save important words'
                }
              >
                <Bookmark
                  size={15}
                  fill={isLoggedIn && importantIds.has(word.id) ? 'currentColor' : 'none'}
                />
                <span style={{ marginLeft: '5px', fontSize: '0.8rem' }}>
                  {isLoggedIn && importantIds.has(word.id) ? 'Saved' : 'Save Imp'}
                </span>
              </button>

              <button
                type="button"
                className="next-question-btn"
                onClick={handleNextQuestion}
              >
                <span>{currentIndex + 1 >= questions.length ? 'Finish Now' : 'Skip'}</span>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
