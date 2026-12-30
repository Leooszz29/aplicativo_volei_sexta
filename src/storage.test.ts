import { describe, expect, it } from 'vitest'
import { createPlayer } from './domain'
import { decodeBackup, encodeBackup, isValidAppData, loadAppData } from './storage'
import { createInitialData, type AppData } from './types'

function sampleData(): AppData {
  const players = [
    createPlayer('Marina', 4, 'Atacante'),
    createPlayer('Rafa', 3, 'Levantador'),
  ]
  return {
    ...createInitialData(),
    players,
    teams: [{
      id: 'team-A',
      name: 'Time A',
      playerIds: players.map((player) => player.id),
      captainId: players[0]!.id,
    }],
  }
}

describe('persistência e backups', () => {
  it('exporta e importa dados validados com checksum', () => {
    const data = sampleData()
    expect(decodeBackup(encodeBackup(data))).toEqual(data)
  })

  it('rejeita checksum alterado, JSON corrompido e schemas inválidos', () => {
    const backup = JSON.parse(encodeBackup(sampleData())) as Record<string, unknown>
    backup.checksum = '00000000'
    expect(() => decodeBackup(JSON.stringify(backup))).toThrow(/Checksum inválido/)
    expect(() => decodeBackup('{corrompido')).toThrow(/JSON válido/)
    expect(() => decodeBackup(JSON.stringify({ version: 99, data: {} }))).toThrow(/incompatível/)
  })

  it('reinicia com aviso quando LocalStorage contém conteúdo inválido', () => {
    const result = loadAppData({ getItem: () => '{json inválido' })
    expect(result.data).toEqual(createInitialData())
    expect(result.warning).toMatch(/reiniciados/)
  })

  it('usa fallback seguro quando o navegador bloqueia o acesso ao LocalStorage', () => {
    const result = loadAppData({
      getItem: () => {
        throw new DOMException('Storage indisponível', 'SecurityError')
      },
    })
    expect(result.data).toEqual(createInitialData())
    expect(result.warning).toMatch(/Storage indisponível/)
  })

  it('migra o formato local v0 para o schema atual', () => {
    const player = createPlayer('Bia', 2, 'Geral')
    const migrated = decodeBackup(JSON.stringify({ version: 0, players: [player], teamSize: 3 }))
    expect(migrated.players).toEqual([player])
    expect(migrated.teamSize).toBe(3)
    expect(migrated.drawMode).toBe('balanced')
  })

  it('rejeita nomes com HTML no schema mesmo quando o backup é importado', () => {
    const data = sampleData()
    data.players[0]!.name = '<img src=x onerror=alert(1)>'
    expect(isValidAppData(data)).toBe(false)
    expect(() => encodeBackup(data)).toThrow(/validação/)
  })

  it('rejeita backup adulterado depois da exportação', () => {
    const data = sampleData()
    const backup = JSON.parse(encodeBackup(data)) as { data: AppData }
    backup.data.players[0]!.name = 'Nome adulterado'
    expect(() => decodeBackup(JSON.stringify(backup))).toThrow(/Checksum inválido/)
  })
})
