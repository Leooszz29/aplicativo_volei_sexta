import { describe, expect, it } from 'vitest'
import {
  changeCaptain, changePoints, createMatch, createPlayer, finishSet, generateTeams,
  normalizePlayerName, resetMatch, resetPoints, swapPlayers, toggleSides,
} from './domain'
import { type Player, type Team } from './types'

function makePlayers(skills: number[]): Player[] {
  return skills.map((skill, index) => ({
    id: `player-${index + 1}`,
    name: `Jogador ${index + 1}`,
    skill,
    position: 'Geral',
    present: true,
  }))
}

function makeTeams(): Team[] {
  return [
    { id: 'team-A', name: 'Time A', playerIds: ['player-1', 'player-2'], captainId: 'player-1' },
    { id: 'team-B', name: 'Time B', playerIds: ['player-3', 'player-4'], captainId: 'player-3' },
  ]
}

describe('sorteio e times', () => {
  it('sorteia sem duplicatas e envia excedentes para a fila', () => {
    const players = makePlayers([1, 2, 3, 4, 5, 3, 2, 1, 4])
    const { teams, waitingPlayerIds } = generateTeams(players, 4, 'random', () => 0.5)
    const selected = teams.flatMap((team) => team.playerIds)

    expect(teams).toHaveLength(2)
    expect(teams.every((team) => team.playerIds.length === 4)).toBe(true)
    expect(new Set(selected).size).toBe(8)
    expect(waitingPlayerIds).toHaveLength(1)
    expect(new Set([...selected, ...waitingPlayerIds]).size).toBe(9)
  })

  it('equilibra níveis e ignora quem não está presente', () => {
    const players = makePlayers([5, 5, 4, 4, 2, 2, 1, 1, 5])
    players[8]!.present = false
    const { teams, waitingPlayerIds } = generateTeams(players, 2, 'balanced', () => 0.4)
    const teamTotals = teams.map((team) => team.playerIds.reduce(
      (sum, id) => sum + players.find((player) => player.id === id)!.skill,
      0,
    ))

    expect(teams).toHaveLength(4)
    expect(Math.max(...teamTotals) - Math.min(...teamTotals)).toBeLessThanOrEqual(2)
    expect(waitingPlayerIds).toEqual([])
    expect(teams.flatMap((team) => team.playerIds)).not.toContain('player-9')
  })

  it('recusa sorteio com menos de dois times', () => {
    expect(() => generateTeams(makePlayers([4, 2, 1]), 2, 'random')).toThrow(/pelo menos 4/)
  })

  it('elege capitão e permite trocar a braçadeira', () => {
    const teams = generateTeams(makePlayers([1, 5, 2, 3]), 2, 'balanced', () => 0.5).teams
    expect(teams[0]!.playerIds).toContain(teams[0]!.captainId)
    const captain = teams[0]!.playerIds[1]!
    expect(changeCaptain(teams, teams[0]!.id, captain)[0]!.captainId).toBe(captain)
    expect(() => changeCaptain(teams, teams[0]!.id, 'not-in-team')).toThrow(/pertencer/)
  })

  it('troca jogadores de times diferentes e mantém capitão coerente', () => {
    const swapped = swapPlayers(makeTeams(), 'player-1', 'player-3')
    expect(swapped[0]!.playerIds).toEqual(['player-3', 'player-2'])
    expect(swapped[0]!.captainId).toBe('player-3')
    expect(swapped[1]!.captainId).toBe('player-1')
    expect(() => swapPlayers(makeTeams(), 'player-1', 'player-2')).toThrow(/times diferentes/)
  })
})

describe('placar e partida', () => {
  it('soma pontos e nunca permite placar negativo', () => {
    const match = createMatch(makeTeams())!
    const withPoint = changePoints(match, 'team-A', 1)
    expect(withPoint.points['team-A']).toBe(1)
    expect(withPoint.servingTeamId).toBe('team-A')
    expect(changePoints(withPoint, 'team-A', -1).points['team-A']).toBe(0)
    expect(changePoints(match, 'team-B', -1).points['team-B']).toBe(0)
  })

  it('muda o saque quando o outro time marca e preserva ao desfazer ponto', () => {
    const match = createMatch(makeTeams())!
    const otherTeamScores = changePoints(match, 'team-B', 1)
    expect(otherTeamScores.servingTeamId).toBe('team-B')
    expect(changePoints(otherTeamScores, 'team-B', -1).servingTeamId).toBe('team-B')
  })

  it('encerra set, soma ao vencedor e limpa os pontos', () => {
    const match = createMatch(makeTeams())!
    const scored = changePoints(changePoints(match, 'team-A', 1), 'team-A', 1)
    const nextSet = finishSet(scored, 1234)
    expect(nextSet.sets['team-A']).toBe(1)
    expect(nextSet.sets['team-B']).toBe(0)
    expect(nextSet.points).toEqual({ 'team-A': 0, 'team-B': 0 })
    expect(nextSet.servingTeamId).toBe('team-A')
    expect(nextSet.timerStartedAt).toBe(1234)
    expect(() => finishSet(match)).toThrow(/vencedor/)
  })

  it('reinicia só os pontos sem apagar sets', () => {
    const match = createMatch(makeTeams())!
    const current = {
      ...match,
      points: { 'team-A': 8, 'team-B': 6 },
      sets: { 'team-A': 2, 'team-B': 1 },
      elapsedSeconds: 480,
    }
    const restarted = resetPoints(current, 500)
    expect(restarted.points).toEqual({ 'team-A': 0, 'team-B': 0 })
    expect(restarted.sets).toEqual({ 'team-A': 2, 'team-B': 1 })
    expect(restarted.elapsedSeconds).toBe(0)
    expect(restarted.timerStartedAt).toBe(500)
  })

  it('inverte lados sem trocar pontos ou resets da partida', () => {
    const match = createMatch(makeTeams())!
    const withScore = changePoints(match, 'team-B', 1)
    const reversed = toggleSides(withScore)
    expect(reversed.sidesReversed).toBe(true)
    expect(reversed.points).toEqual(withScore.points)
    expect(reversed.teams.map((team) => team.id)).toEqual(withScore.teams.map((team) => team.id))
    const restarted = resetMatch(makeTeams())!
    expect(restarted.points).toEqual({ 'team-A': 0, 'team-B': 0 })
    expect(restarted.sets).toEqual({ 'team-A': 0, 'team-B': 0 })
  })
})

describe('validação de nomes', () => {
  it('normaliza payloads HTML e limita nomes a 25 caracteres', () => {
    const player = createPlayer('  <script>onerror=alert(1)</script> Marina   Silva  ', 4, 'Atacante')
    expect(player.name).not.toMatch(/[<>]/)
    expect(player.name.length).toBeLessThanOrEqual(25)
    expect(normalizePlayerName('  Joana\n  Lima ')).toBe('Joana Lima')
    expect(() => createPlayer('   ', 3, 'Geral')).toThrow(/nome válido/)
  })
})
