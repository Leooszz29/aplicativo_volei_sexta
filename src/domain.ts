import { createId, POSITIONS, type AppData, type DrawMode, type Player, type Position, type Team } from './types'

export function normalizePlayerName(value: string): string {
  return value
    .replace(/[<>]/g, '')
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 25)
}

export function createPlayer(name: string, skill: number, position: Position): Player {
  const normalizedName = normalizePlayerName(name)
  if (!normalizedName) throw new Error('Informe um nome válido.')
  if (!Number.isInteger(skill) || skill < 1 || skill > 5) throw new Error('O nível deve estar entre 1 e 5.')
  if (!(POSITIONS as readonly string[]).includes(position)) throw new Error('Posição inválida.')
  return { id: createId(), name: normalizedName, skill, position, present: true }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1))
    ;[result[index], result[target]] = [result[target]!, result[index]!]
  }
  return result
}

export function generateTeams(
  players: Player[],
  teamSize: number,
  mode: DrawMode,
  random: () => number = Math.random,
): { teams: Team[]; waitingPlayerIds: string[] } {
  if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 12) throw new Error('Tamanho de time inválido.')
  const present = players.filter((player) => player.present)
  const teamCount = Math.floor(present.length / teamSize)
  if (teamCount < 2) throw new Error(`São necessários pelo menos ${teamSize * 2} jogadores presentes.`)

  const playingCount = teamCount * teamSize
  const active = mode === 'balanced'
    ? shuffle(present, random).sort((a, b) => b.skill - a.skill)
    : shuffle(present, random)
  const groups: Player[][] = Array.from({ length: teamCount }, () => [])

  if (mode === 'balanced') {
    active.slice(0, playingCount).forEach((player, index) => {
      const round = Math.floor(index / teamCount)
      const position = index % teamCount
      const teamIndex = round % 2 === 0 ? position : teamCount - position - 1
      groups[teamIndex]!.push(player)
    })
  } else {
    active.slice(0, playingCount).forEach((player, index) => groups[index % teamCount]!.push(player))
  }

  const teams = groups.map((group, index): Team => {
    const suffix = teamSuffix(index)
    const captain = group.reduce((best, player) => player.skill > best.skill ? player : best)
    return {
      id: `team-${suffix}`,
      name: `Time ${suffix}`,
      playerIds: group.map((player) => player.id),
      captainId: captain.id,
    }
  })

  return {
    teams,
    waitingPlayerIds: active.slice(playingCount).map((player) => player.id),
  }
}

function teamSuffix(index: number): string {
  let number = index
  let suffix = ''
  while (number >= 0) {
    suffix = String.fromCharCode(65 + (number % 26)) + suffix
    number = Math.floor(number / 26) - 1
  }
  return suffix
}

export function changeCaptain(teams: Team[], teamId: string, playerId: string): Team[] {
  const team = teams.find((item) => item.id === teamId)
  if (!team || !team.playerIds.includes(playerId)) throw new Error('O capitão deve pertencer ao time.')
  return teams.map((item) => item.id === teamId ? { ...item, captainId: playerId } : item)
}

export function swapPlayers(teams: Team[], firstId: string, secondId: string): Team[] {
  const firstTeam = teams.find((team) => team.playerIds.includes(firstId))
  const secondTeam = teams.find((team) => team.playerIds.includes(secondId))
  if (!firstTeam || !secondTeam || firstTeam.id === secondTeam.id) {
    throw new Error('Selecione jogadores de dois times diferentes.')
  }
  return teams.map((team) => {
    if (team.id !== firstTeam.id && team.id !== secondTeam.id) return team
    const playerIds = team.playerIds.map((id) => id === firstId ? secondId : id === secondId ? firstId : id)
    const captainId = team.captainId === firstId ? secondId : team.captainId === secondId ? firstId : team.captainId
    return { ...team, playerIds, captainId }
  })
}

export function createMatch(teams: Team[]): AppData['match'] {
  if (teams.length < 2) throw new Error('É necessário sortear pelo menos dois times.')
  const playingTeams = teams.slice(0, 2)
  return {
    teams: playingTeams,
    points: Object.fromEntries(playingTeams.map((team) => [team.id, 0])),
    sets: Object.fromEntries(playingTeams.map((team) => [team.id, 0])),
    servingTeamId: playingTeams[0]!.id,
    sidesReversed: false,
    elapsedSeconds: 0,
    timerStartedAt: Date.now(),
  }
}

export function changePoints(
  match: NonNullable<AppData['match']>,
  teamId: string,
  delta: 1 | -1,
): NonNullable<AppData['match']> {
  if (!match.teams.some((team) => team.id === teamId)) throw new Error('Time inválido.')
  const current = match.points[teamId]
  if (!Number.isInteger(current) || current === undefined) throw new Error('Placar inválido.')
  const points = { ...match.points, [teamId]: Math.max(0, current + delta) }
  const servingTeamId = delta === 1 && match.servingTeamId !== teamId ? teamId : match.servingTeamId
  return { ...match, points, servingTeamId }
}

export function finishSet(
  match: NonNullable<AppData['match']>,
  now = Date.now(),
): NonNullable<AppData['match']> {
  const [first, second] = match.teams
  if (!first || !second) throw new Error('Partida inválida.')
  const firstScore = match.points[first.id] ?? 0
  const secondScore = match.points[second.id] ?? 0
  if (firstScore === secondScore) throw new Error('O set precisa ter um vencedor.')
  const winner = firstScore > secondScore ? first : second
  return {
    ...match,
    points: Object.fromEntries(match.teams.map((team) => [team.id, 0])),
    sets: { ...match.sets, [winner.id]: (match.sets[winner.id] ?? 0) + 1 },
    servingTeamId: winner.id,
    elapsedSeconds: 0,
    timerStartedAt: now,
  }
}

export function resetPoints(match: NonNullable<AppData['match']>, now = Date.now()): NonNullable<AppData['match']> {
  return {
    ...match,
    points: Object.fromEntries(match.teams.map((team) => [team.id, 0])),
    elapsedSeconds: 0,
    timerStartedAt: now,
  }
}

export function resetMatch(teams: Team[]): AppData['match'] {
  return teams.length >= 2 ? createMatch(teams) : null
}

export function toggleSides(match: NonNullable<AppData['match']>): NonNullable<AppData['match']> {
  return { ...match, sidesReversed: !match.sidesReversed }
}

export function positionLabel(position: Position): string {
  return position
}
