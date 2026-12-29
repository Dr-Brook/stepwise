// Types shared by the Worker (src/worker) and the app (src/app).

export const BRAND = 'Stepwise'
export const TRACK = 'USMLE Step 1'

// 'review' is a round drawn from the whole library rather than from one deck.
export type StudyMode = 'flashcards' | 'learn' | 'match' | 'review'

export interface Deck {
  id: string
  title: string
  description: string | null
  // Book filing: section (I, II, III), chapter and topic. Null on decks the
  // learner creates themselves.
  section: string | null
  chapter: string | null
  topic: string | null
  hue: number
  cardCount: number
  mastered: number
  mastery: number
  // Cards studied before whose review has come round. Cards never studied are
  // counted apart, in newCount.
  dueCount: number
  newCount: number
  lastAccessedAt: number | null
  lastStudiedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface Card {
  id: string
  deckId: string
  term: string
  definition: string
  hasImage: boolean
  position: number
  progress: { correct: number; incorrect: number; streak: number; mastery: number; nextDue: number | null; lastSeen: number | null }
}

export interface Session {
  id: string
  deckId: string
  deckTitle?: string
  mode: StudyMode
  score: number
  total: number
  accuracy: number
  durationMs: number
  createdAt: number
}

export interface StudySettings {
  examDate: string | null
  newPerDay: number
}

/** What the daily mixed review holds: one sitting of cards, and the full counts. */
export interface StudyQueue {
  cards: Card[]
  due: number
  unseen: number
  newToday: number
}

export interface Me {
  user: { sub: string; name?: string; email?: string; picture?: string }
  streak: number
  seeded: boolean
  settings: StudySettings
  newLeftToday: number
  capabilities: { database: boolean; files: boolean; auth: 'freebuff' | 'development' | 'session'; tutor: boolean }
}

export interface Stats {
  streak: number
  longestStreak: number
  sessions: number
  cardsMastered: number
  cardsTotal: number
  minutes: number
  days: { date: string; sessions: number; accuracy: number | null }[]
  recent: Session[]
  missed: Card[]
  decks: { id: string; title: string; hue: number; mastery: number; cardCount: number }[]
}

export interface SessionResult {
  cardId: string
  correct: boolean
}

// The AI tutor: the browser keeps the conversation, the server keeps the key.
type TutorRole = 'user' | 'assistant'

export interface TutorMessage {
  role: TutorRole
  content: string
}

export interface TutorReply {
  reply: string
  model: string
  used: { day: string; count: number; limit: number }
  grounding: { decks: number; cards: number }
}

// A whole library in one file, for moving between deployments (the Freebuff site
// and the cPanel one have separate databases). Card images travel base64-encoded
// until an export gets too large, at which point they are counted as skipped.
export interface BackupImage {
  type: string
  data: string
}

export interface LibraryBackup {
  version: 1
  exportedAt: number
  decks: {
    id: string
    title: string
    description: string | null
    section: string | null
    chapter: string | null
    topic: string | null
    hue: number
    createdAt: number
    updatedAt: number
    lastAccessedAt: number | null
    lastStudiedAt: number | null
  }[]
  cards: {
    id: string
    deckId: string
    term: string
    definition: string
    position: number
    createdAt: number
    image?: BackupImage
  }[]
  progress: {
    cardId: string
    deckId: string
    correct: number
    incorrect: number
    streak: number
    mastery: number
    nextDue: number | null
    lastSeen: number | null
  }[]
  sessions: {
    id: string
    deckId: string
    mode: StudyMode
    score: number
    total: number
    durationMs: number
    createdAt: number
  }[]
  imagesSkipped?: number
}

export interface BackupRestoreResult {
  decks: number
  cards: number
  progress: number
  sessions: number
  images: number
  skippedCards: number
}
