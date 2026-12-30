export const POSITIONS = ['Levantador', 'Atacante', 'Líbero', 'Geral'] as const
export type Position = (typeof POSITIONS)[number]
export type DrawMode = 'random' | 'balanced'

export interface Player {
  id: string
  name: string
  skill: number
  position: Position
  present: boolean
}

export interface Team {
  id: string
  name: string
  playerIds: string[]
  captainId: string
}

export interface MatchState {
  teams: Team[]
  points: Record<string, number>
  sets: Record<string, number>
  servingTeamId: string
  sidesReversed: boolean
  elapsedSeconds: number
  timerStartedAt: number | null
}

export interface AppData {
  players: Player[]
  teams: Team[]
  waitingPlayerIds: string[]
  teamSize: number
  drawMode: DrawMode
  match: MatchState | null
}

export const STORAGE_KEY = 'volei-de-sexta:data'
export const DATA_VERSION = 1

export function createInitialData(): AppData {
  return {
    players: [],
    teams: [],
    waitingPlayerIds: [],
    teamSize: 4,
    drawMode: 'balanced',
    match: null,
  }
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}
