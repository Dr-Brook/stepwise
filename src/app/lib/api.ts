import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import type { Card, Deck, Me, Session, SessionResult, Stats, StudyMode, StudyQueue, StudySettings, TutorMessage, TutorReply } from '../../shared/types'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public hint?: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...rest,
    headers: { accept: 'application/json', ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  if (!response.ok) {
    let message = response.statusText
    let code: string | undefined
    let hint: string | undefined
    try {
      const body = (await response.json()) as { error?: string; message?: string; hint?: string }
      message = body.message ?? body.error ?? message
      code = body.error
      hint = body.hint
    } catch {
      /* no body */
    }
    throw new ApiError(response.status, message, code, hint)
  }
  return (await response.json()) as T
}

/** Local midnight: the server only knows UTC, and a day's new cards are the learner's. */
const dayStart = () => new Date().setHours(0, 0, 0, 0)

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>(`/me?dayStart=${dayStart()}`), retry: false, staleTime: 60_000 })
export const useDecks = () => useQuery({ queryKey: ['decks'], queryFn: () => api<{ items: Deck[] }>('/decks') })
/**
 * Loads a deck and records that it is the last one opened. The write is best
 * effort: a failed access ping must never block the study screen.
 */
export function useDeck(id: string | undefined) {
  const client = useQueryClient()
  useEffect(() => {
    if (!id) return
    void api(`/decks/${id}/access`, { method: 'POST' })
      .then(() => client.invalidateQueries({ queryKey: ['decks'] }))
      .catch(() => {
        /* Access tracking is not worth an error on the study screen. */
      })
  }, [id, client])
  return useQuery({
    queryKey: ['deck', id],
    queryFn: () => api<{ deck: Deck; cards: Card[]; sessions: Session[] }>(`/decks/${id}`),
    enabled: Boolean(id),
  })
}
export const useStats = () => useQuery({ queryKey: ['stats'], queryFn: () => api<Stats>('/stats') })

export function useInvalidate() {
  const client = useQueryClient()
  return (...keys: string[]) => Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: [key] })))
}

export function useApiMutation<TInput, TResult>(run: (input: TInput) => Promise<TResult>, invalidates: string[], options?: { onSuccess?: (result: TResult, input: TInput) => void }) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: run,
    onSuccess: async (result, input) => {
      await invalidate(...invalidates)
      options?.onSuccess?.(result, input)
    },
  })
}

// A round is drawn from these, so each visit asks again rather than using a copy
// from before the last round.
const FRESH = { staleTime: 0, gcTime: 0 }
export const useToday = (enabled = true) => useQuery({ queryKey: ['study', 'today'], queryFn: () => api<StudyQueue>(`/study/today?dayStart=${dayStart()}`), enabled, ...FRESH })
export const useMissed = (enabled = true) => useQuery({ queryKey: ['study', 'missed'], queryFn: () => api<{ cards: Card[] }>('/study/missed'), enabled, ...FRESH })
export const saveSettings = (settings: StudySettings) => api<StudySettings>('/study/settings', { method: 'PATCH', json: settings })

/** Sends some of a round's answers. `offset` is how many came before them. A null deck is a mixed round. */
export function recordAnswers(id: string, deckId: string | null, mode: StudyMode, results: SessionResult[], offset: number, durationMs: number) {
  return api<{ session: { id: string; score: number; total: number; accuracy: number } }>(deckId === null ? '/study/sessions' : `/decks/${deckId}/sessions`, {
    method: 'POST',
    json: { id, mode, results, offset, durationMs },
    // Lets an answer given just before the tab closes still arrive.
    keepalive: results.length < 100,
  })
}

export function sendTutorMessage(messages: TutorMessage[]) {
  return api<TutorReply>('/tutor/chat', { method: 'POST', json: { messages } })
}

export async function uploadCardImage(deckId: string, cardId: string, file: File) {
  const form = new FormData()
  form.set('file', file)
  await api(`/decks/${deckId}/cards/${cardId}/image`, { method: 'PUT', body: form })
}
