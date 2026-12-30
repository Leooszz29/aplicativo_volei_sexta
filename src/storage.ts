import { createInitialData, DATA_VERSION, POSITIONS, STORAGE_KEY, type AppData, type Player, type Team } from './types'

interface Envelope {
  version: number
  data: AppData
  checksum: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function describeError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.message) return error.message
  return fallback
}

function hasExactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}

function checksum(value: unknown): string {
  const text = JSON.stringify(value)
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function isValidPlayer(value: unknown): value is Player {
  if (!isRecord(value) || !hasExactKeys(value, ['id', 'name', 'skill', 'position', 'present'])) return false
  return typeof value.id === 'string' && /^[\w-]{1,80}$/.test(value.id)
    && typeof value.name === 'string' && value.name.length > 0 && value.name.length <= 25
    && !/[<>\p{Cc}]/u.test(value.name)
    && Number.isInteger(value.skill) && Number(value.skill) >= 1 && Number(value.skill) <= 5
    && typeof value.position === 'string' && (POSITIONS as readonly string[]).includes(value.position)
    && typeof value.present === 'boolean'
}

function isValidTeam(value: unknown, playerIds: Set<string>): value is Team {
  if (!isRecord(value) || !hasExactKeys(value, ['id', 'name', 'playerIds', 'captainId'])) return false
  if (typeof value.id !== 'string' || !/^[\w-]{1,80}$/.test(value.id)
    || typeof value.name !== 'string' || value.name.length < 1 || value.name.length > 40
    || typeof value.captainId !== 'string' || !Array.isArray(value.playerIds)
    || value.playerIds.length < 1 || !value.playerIds.every((id) => typeof id === 'string' && playerIds.has(id))) return false
  return new Set(value.playerIds).size === value.playerIds.length && value.playerIds.includes(value.captainId)
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0
}

function isValidMatch(value: unknown, playerIds: Set<string>): value is NonNullable<AppData['match']> {
  if (value === null) return true
  if (!isRecord(value) || !hasExactKeys(value, [
    'teams', 'points', 'sets', 'servingTeamId', 'sidesReversed', 'elapsedSeconds', 'timerStartedAt',
  ]) || !Array.isArray(value.teams) || value.teams.length !== 2) return false
  if (!value.teams.every((team) => isValidTeam(team, playerIds))) return false
  const teams = value.teams as Team[]
  const ids = teams.map((team) => team.id)
  const scoreMapsValid = (map: unknown): boolean => isRecord(map)
    && Object.keys(map).length === 2
    && ids.every((id) => isNonNegativeInteger(map[id]))
  return new Set(ids).size === 2
    && scoreMapsValid(value.points)
    && scoreMapsValid(value.sets)
    && typeof value.servingTeamId === 'string' && ids.includes(value.servingTeamId)
    && typeof value.sidesReversed === 'boolean'
    && isNonNegativeInteger(value.elapsedSeconds)
    && (value.timerStartedAt === null || isNonNegativeInteger(value.timerStartedAt))
}

export function isValidAppData(value: unknown): value is AppData {
  if (!isRecord(value) || !hasExactKeys(value, [
    'players', 'teams', 'waitingPlayerIds', 'teamSize', 'drawMode', 'match',
  ]) || !Array.isArray(value.players) || !value.players.every(isValidPlayer)) return false
  const playerIds = new Set((value.players as Player[]).map((player) => player.id))
  if (playerIds.size !== value.players.length || !Array.isArray(value.teams)
    || !value.teams.every((team) => isValidTeam(team, playerIds))) return false
  const teamIds = (value.teams as Team[]).map((team) => team.id)
  if (new Set(teamIds).size !== teamIds.length
    || !Array.isArray(value.waitingPlayerIds)
    || !value.waitingPlayerIds.every((id) => typeof id === 'string' && playerIds.has(id))
    || new Set(value.waitingPlayerIds).size !== value.waitingPlayerIds.length
    || !Number.isInteger(value.teamSize) || Number(value.teamSize) < 1 || Number(value.teamSize) > 12
    || (value.drawMode !== 'random' && value.drawMode !== 'balanced')
    || !isValidMatch(value.match, playerIds)) return false

  const assigned = [...(value.teams as Team[]).flatMap((team) => team.playerIds), ...value.waitingPlayerIds]
  if (new Set(assigned).size !== assigned.length) return false
  if (value.match !== null && !(value.match as NonNullable<AppData['match']>).teams.every((team) => teamIds.includes(team.id))) return false
  return true
}

function migrate(value: unknown): unknown {
  if (!isRecord(value)) throw new Error('Formato de dados inválido.')
  if (value.version === 1 && hasExactKeys(value, ['version', 'data', 'checksum'])) return value
  if (value.version === 0 && hasExactKeys(value, ['version', 'players', 'teamSize'])
    && Array.isArray(value.players) && value.players.every(isValidPlayer)
    && Number.isInteger(value.teamSize) && Number(value.teamSize) >= 1 && Number(value.teamSize) <= 12) {
    const data: AppData = { ...createInitialData(), players: value.players, teamSize: Number(value.teamSize) }
    return {
      version: DATA_VERSION,
      data,
      checksum: checksum(data),
    }
  }
  throw new Error('Versão ou formato de dados incompatível.')
}

export function encodeBackup(data: AppData): string {
  if (!isValidAppData(data)) throw new Error('Os dados atuais não passaram na validação.')
  const envelope: Envelope = { version: DATA_VERSION, data, checksum: checksum(data) }
  return JSON.stringify(envelope, null, 2)
}

export function decodeBackup(json: string): AppData {
  let raw: unknown
  try {
    raw = JSON.parse(json) as unknown
  } catch {
    throw new Error('O arquivo não contém JSON válido.')
  }
  const migrated = migrate(raw)
  if (!isRecord(migrated) || migrated.version !== DATA_VERSION
    || !hasExactKeys(migrated, ['version', 'data', 'checksum'])
    || !isValidAppData(migrated.data)) throw new Error('O backup não corresponde ao formato esperado.')
  if (migrated.checksum !== checksum(migrated.data)) throw new Error('Checksum inválido: o backup pode estar corrompido.')
  return migrated.data
}

export function loadAppData(storage?: Pick<Storage, 'getItem'>): { data: AppData; warning: string | null } {
  try {
    const raw = (storage ?? window.localStorage).getItem(STORAGE_KEY)
    if (raw === null) return { data: createInitialData(), warning: null }
    return { data: decodeBackup(raw), warning: null }
  } catch (error) {
    const warning = describeError(error, 'Não foi possível ler os dados locais.')
    return { data: createInitialData(), warning: `${warning} Os dados foram reiniciados neste dispositivo.` }
  }
}

export function saveAppData(data: AppData, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? window.localStorage).setItem(STORAGE_KEY, encodeBackup(data))
  } catch (error) {
    const message = describeError(error, 'Erro desconhecido')
    throw new Error(`Não foi possível salvar os dados locais: ${message}`, { cause: error })
  }
}
