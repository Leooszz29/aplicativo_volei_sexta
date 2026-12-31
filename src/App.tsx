import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { RefObject } from 'react'
import {
  ArrowLeftRight, Check, ChevronRight, Clipboard, Crown, Download, Dumbbell,
  FileDown, Flag, Minus, Plus, RotateCcw, ShieldCheck, Shuffle, Trash2,
  Trophy, Users, Volleyball, WifiOff, Zap,
} from 'lucide-react'
import {
  changeCaptain, changePoints, createMatch, createPlayer, finishSet, generateTeams,
  normalizePlayerName, resetMatch, resetPoints, swapPlayers, toggleSides,
} from './domain'
import { decodeBackup, encodeBackup, loadAppData, saveAppData } from './storage'
import {
  POSITIONS, type AppData, type Player, type Position, type Team,
} from './types'

type Tab = 'players' | 'teams' | 'score'

const tabs: { id: Tab; label: string; short: string; icon: typeof Users }[] = [
  { id: 'players', label: 'Jogadores & Sorteio', short: 'Jogadores', icon: Users },
  { id: 'teams', label: 'Times Gerados', short: 'Times', icon: Shuffle },
  { id: 'score', label: 'Placar ao Vivo', short: 'Placar', icon: Trophy },
]

function App() {
  const [initial] = useState(() => loadAppData())
  const [data, setData] = useState<AppData>(initial.data)
  const [notice, setNotice] = useState(initial.warning)
  const [tab, setTab] = useState<Tab>('players')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [wakeLockEnabled, setWakeLockEnabled] = useState(false)
  const [wakeLockStatus, setWakeLockStatus] = useState('')
  const [swapSelection, setSwapSelection] = useState<string | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const [clockNow, setClockNow] = useState(Date.now())

  useEffect(() => {
    try {
      saveAppData(data)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Falha ao salvar no dispositivo.')
    }
  }, [data])

  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(() => setMessage(null), 3200)
    return () => window.clearTimeout(timeout)
  }, [message])

  useEffect(() => {
    if (!data.match?.timerStartedAt) return
    const interval = window.setInterval(() => setClockNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [data.match?.timerStartedAt])

  useEffect(() => {
    if (!wakeLockEnabled) {
      setWakeLockStatus('')
      return
    }
    let active = true
    let sentinel: WakeLockSentinel | null = null
    const requestLock = async () => {
      if (!('wakeLock' in navigator)) {
        if (active) setWakeLockStatus('Este navegador não oferece bloqueio de tela.')
        return
      }
      try {
        sentinel = await navigator.wakeLock.request('screen')
        sentinel.addEventListener('release', () => {
          sentinel = null
          if (active && document.visibilityState === 'visible') void requestLock()
        })
        if (active) setWakeLockStatus('Tela mantida ligada')
        else await sentinel.release()
      } catch {
        if (active) setWakeLockStatus('Não foi possível manter a tela ligada.')
      }
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) void requestLock()
    }
    void requestLock()
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', handleVisibility)
      if (sentinel && !sentinel.released) void sentinel.release()
    }
  }, [wakeLockEnabled])

  const playersById = useMemo(() => new Map(data.players.map((player) => [player.id, player])), [data.players])
  const presentCount = data.players.filter((player) => player.present).length
  const match = data.match

  function notify(text: string, error = false) {
    setMessage({ text, error })
  }

  function addPlayer(name: string, skill: number, position: Position) {
    try {
      const player = createPlayer(name, skill, position)
      setData((current) => ({ ...current, players: [...current.players, player] }))
      notify(`${player.name} adicionado à lista.`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível adicionar o jogador.', true)
    }
  }

  function drawTeams() {
    try {
      const result = generateTeams(data.players, data.teamSize, data.drawMode)
      setData((current) => ({ ...current, ...result }))
      setSwapSelection(null)
      setTab('teams')
      notify(`${result.teams.length} times sorteados. Bora pra quadra!`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível sortear os times.', true)
    }
  }

  function startMatch() {
    try {
      const nextMatch = createMatch(data.teams)
      setData((current) => ({ ...current, match: nextMatch }))
      setTab('score')
      notify('Partida iniciada. Bom jogo!')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível iniciar a partida.', true)
    }
  }

  function updateMatch(updater: (current: NonNullable<AppData['match']>) => NonNullable<AppData['match']>) {
    setData((current) => current.match ? { ...current, match: updater(current.match) } : current)
  }

  function onChangeScore(teamId: string, delta: 1 | -1) {
    if (!match) return
    try {
      updateMatch((current) => changePoints(current, teamId, delta))
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível atualizar o placar.', true)
    }
  }

  function endSet() {
    try {
      updateMatch((current) => finishSet(current))
      notify('Set encerrado. Placar zerado para o próximo!')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível encerrar o set.', true)
    }
  }

  function doResetMatch() {
    setData((current) => ({ ...current, match: resetMatch(current.teams) }))
    setConfirmReset(false)
    setWakeLockEnabled(false)
    notify('Partida reiniciada.')
  }

  function removePlayer(playerId: string) {
    setData((current) => {
      const prune = (team: Team): Team | null => {
        const playerIds = team.playerIds.filter((id) => id !== playerId)
        if (playerIds.length === 0) return null
        return {
          ...team,
          playerIds,
          captainId: team.captainId === playerId ? playerIds[0]! : team.captainId,
        }
      }
      const teams = current.teams.map(prune).filter((team): team is Team => team !== null)
      let nextMatch = current.match
      if (nextMatch) {
        const matchTeams = nextMatch.teams.map(prune).filter((team): team is Team => team !== null)
        nextMatch = matchTeams.length === 2
          ? {
              ...nextMatch,
              teams: matchTeams,
              points: Object.fromEntries(matchTeams.map((team) => [team.id, nextMatch!.points[team.id] ?? 0])),
              sets: Object.fromEntries(matchTeams.map((team) => [team.id, nextMatch!.sets[team.id] ?? 0])),
            }
          : null
      }
      return {
        ...current,
        players: current.players.filter((player) => player.id !== playerId),
        teams,
        waitingPlayerIds: current.waitingPlayerIds.filter((id) => id !== playerId),
        match: nextMatch,
      }
    })
    notify('Jogador removido.')
  }

  function setPlayerPresence(playerId: string, present: boolean) {
    setData((current) => ({
      ...current,
      players: current.players.map((player) => player.id === playerId ? { ...player, present } : player),
    }))
  }

  function setCaptain(teamId: string, playerId: string) {
    try {
      setData((current) => ({ ...current, teams: changeCaptain(current.teams, teamId, playerId) }))
      notify('Braçadeira transferida.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível transferir a braçadeira.', true)
    }
  }

  function selectSwap(playerId: string) {
    if (!swapSelection) {
      setSwapSelection(playerId)
      notify('Agora escolha um jogador de outro time para trocar.')
      return
    }
    if (swapSelection === playerId) {
      setSwapSelection(null)
      return
    }
    try {
      setData((current) => ({ ...current, teams: swapPlayers(current.teams, swapSelection, playerId) }))
      setSwapSelection(null)
      notify('Jogadores trocados entre os times.')
    } catch (error) {
      setSwapSelection(playerId)
      notify(error instanceof Error ? error.message : 'Não foi possível trocar os jogadores.', true)
    }
  }

  async function copyLineup() {
    const lineup = data.teams.map((team) => {
      const roster = team.playerIds.map((id) => playersById.get(id)?.name ?? 'Jogador')
      const captain = playersById.get(team.captainId)?.name ?? '—'
      return `🏐 ${team.name} — Capitão: ${captain}\n${roster.map((name) => `• ${name}`).join('\n')}`
    }).join('\n\n')
    try {
      if (!navigator.clipboard) throw new Error('A área de transferência não está disponível neste navegador.')
      await navigator.clipboard.writeText(`🏐 Vôlei de Sexta\n\n${lineup}`)
      notify('Escalação copiada. É só colar no WhatsApp!')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível copiar a escalação.', true)
    }
  }

  function downloadBackup() {
    try {
      const blob = new Blob([encodeBackup(data)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `volei-de-sexta-backup-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      notify('Backup exportado com checksum de integridade.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível exportar o backup.', true)
    }
  }

  async function importBackup(file: File | undefined) {
    if (!file) return
    if (file.size > 2_000_000) {
      notify('O arquivo excede o limite de 2 MB.', true)
      return
    }
    try {
      const imported = decodeBackup(await file.text())
      setData(imported)
      notify('Backup validado e importado.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Backup inválido.', true)
    } finally {
      if (importRef.current) importRef.current.value = ''
    }
  }

  const displayedTeams = match
    ? (match.sidesReversed ? [...match.teams].reverse() : match.teams)
    : []
  const elapsedSeconds = match
    ? match.elapsedSeconds + (match.timerStartedAt ? Math.max(0, Math.floor((clockNow - match.timerStartedAt) / 1000)) : 0)
    : 0

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Escudo Vôlei de Sexta" className="brand-logo" />
          <div>
            <p className="eyebrow">AMIZADE · DIVERSÃO · ALEGRIA</p>
            <h1>VÔLEI DE <span>SEXTA</span></h1>
          </div>
        </div>
        <span className="private-badge"><ShieldCheck size={14} /> SÓ NESTE APARELHO</span>
      </header>

      <main className="main-content">
        <div className="welcome-row">
          <div>
            <p className="eyebrow">A QUADRA É NOSSA</p>
            <h2>Hoje tem jogo<span className="gold-dot">.</span></h2>
            <p className="muted">Amizade, diversão e muitas risadas.</p>
          </div>
          <div className="presence-chip"><span className="presence-dot" />{presentCount} presentes</div>
        </div>

        {(notice || message) && (
          <div className={`notice ${message?.error ? 'notice-error' : ''}`} role={message?.error ? 'alert' : 'status'}>
            {message ? message.text : notice}
            {notice && !message && <WifiOff size={16} />}
          </div>
        )}

        {tab === 'players' && (
          <PlayersTab
            players={data.players}
            teamSize={data.teamSize}
            drawMode={data.drawMode}
            onAdd={addPlayer}
            onDelete={removePlayer}
            onPresence={setPlayerPresence}
            onTeamSize={(teamSize) => setData((current) => ({ ...current, teamSize }))}
            onMode={(drawMode) => setData((current) => ({ ...current, drawMode }))}
            onDraw={drawTeams}
            onBackup={downloadBackup}
            onImport={(file) => void importBackup(file)}
            importRef={importRef}
          />
        )}

        {tab === 'teams' && (
          <TeamsTab
            teams={data.teams}
            waiting={data.waitingPlayerIds.map((id) => playersById.get(id)).filter((player): player is Player => Boolean(player))}
            playersById={playersById}
            swapSelection={swapSelection}
            onPlayersNavigation={() => setTab('players')}
            onDraw={drawTeams}
            onCopy={() => void copyLineup()}
            onStart={startMatch}
            onCaptain={setCaptain}
            onSwap={selectSwap}
          />
        )}

        {tab === 'score' && (
          <ScoreTab
            match={match}
            teams={displayedTeams}
            playersById={playersById}
            elapsedSeconds={elapsedSeconds}
            wakeLockEnabled={wakeLockEnabled}
            wakeLockStatus={wakeLockStatus}
            onScore={onChangeScore}
            onEndSet={endSet}
            onResetPoints={() => {
              if (match) updateMatch((current) => resetPoints(current))
              notify('Pontos zerados. Sets mantidos.')
            }}
            onReverse={() => match && updateMatch(toggleSides)}
            onNewGame={() => setConfirmReset(true)}
            onWakeLock={setWakeLockEnabled}
            onBackToTeams={() => setTab('teams')}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navegação principal">
        {tabs.map(({ id, label, short, icon: Icon }, index) => (
          <button
            key={id}
            className={`nav-item ${tab === id ? 'nav-active' : ''}`}
            onClick={() => setTab(id)}
            aria-current={tab === id ? 'page' : undefined}
            aria-label={`${index + 1}. ${label}`}
          >
            <Icon size={20} strokeWidth={tab === id ? 2.5 : 1.8} />
            <span>{short}</span>
          </button>
        ))}
      </nav>

      {confirmReset && (
        <div className="modal-backdrop" role="presentation">
          <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="reset-title">
            <span className="modal-icon"><RotateCcw size={23} /></span>
            <h2 id="reset-title">Nova partida?</h2>
            <p>Os pontos e sets serão zerados. Os times atuais continuam na quadra.</p>
            <div className="modal-actions">
              <button className="button button-quiet" onClick={() => setConfirmReset(false)}>Continuar jogo</button>
              <button className="button button-primary" onClick={doResetMatch}>Zerar tudo</button>
            </div>
          </section>
        </div>
      )}
      <footer className="app-footer">Feito pra jogar junto <span>♥</span> Dados salvos somente neste aparelho.</footer>
    </div>
  )
}

function PlayersTab(props: {
  players: Player[]
  teamSize: number
  drawMode: AppData['drawMode']
  onAdd: (name: string, skill: number, position: Position) => void
  onDelete: (id: string) => void
  onPresence: (id: string, present: boolean) => void
  onTeamSize: (size: number) => void
  onMode: (mode: AppData['drawMode']) => void
  onDraw: () => void
  onBackup: () => void
  onImport: (file: File | undefined) => void
  importRef: RefObject<HTMLInputElement>
}) {
  const [name, setName] = useState('')
  const [skill, setSkill] = useState(3)
  const [position, setPosition] = useState<Position>('Geral')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    props.onAdd(name, skill, position)
    if (normalizePlayerName(name)) setName('')
  }

  return (
    <div className="content-stack">
      <section className="panel">
        <SectionHeading icon={<Users size={18} />} title="Adicionar jogador" detail="A lista fica salva para a próxima sexta." />
        <form className="add-player-form" onSubmit={submit}>
          <label className="field-label name-field">Nome do jogador
            <input
              value={name}
              onChange={(event) => setName(event.target.value.slice(0, 50))}
              placeholder="Ex.: Marina"
              maxLength={50}
              autoComplete="off"
              aria-label="Nome do jogador"
            />
          </label>
          <label className="field-label">Nível
            <select value={skill} onChange={(event) => setSkill(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level} estrela{level > 1 ? 's' : ''}</option>)}
            </select>
          </label>
          <label className="field-label">Posição
            <select value={position} onChange={(event) => setPosition(POSITIONS.find((item) => item === event.target.value) ?? 'Geral')}>
              {POSITIONS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <button className="button button-primary add-button" type="submit"><Plus size={18} /> Adicionar</button>
        </form>
      </section>

      <section className="panel">
        <div className="section-heading">
          <div className="section-title"><Users size={18} /><h3>Lista de presença</h3></div>
          <span className="count-pill">{props.players.filter((player) => player.present).length} presentes</span>
        </div>
        {props.players.length === 0 ? (
          <EmptyState icon={<Volleyball size={27} />} title="A lista começa com você" detail="Cadastre a galera uma vez e marque quem vem jogar." />
        ) : (
          <ul className="player-list">
            {props.players.map((player) => (
              <li className={`player-row ${player.present ? '' : 'player-absent'}`} key={player.id}>
                <label className="presence-control">
                  <input
                    type="checkbox"
                    checked={player.present}
                    onChange={(event) => props.onPresence(player.id, event.target.checked)}
                    aria-label={`${player.present ? 'Remover' : 'Marcar'} ${player.name} como presente`}
                  />
                  <span className="custom-check"><Check size={14} /></span>
                </label>
                <span className="player-avatar">{player.name.charAt(0).toUpperCase()}</span>
                <span className="player-info"><strong>{player.name}</strong><small>{player.position} · {'★'.repeat(player.skill)}{'☆'.repeat(5 - player.skill)}</small></span>
                <button className="icon-button delete-player" onClick={() => props.onDelete(player.id)} aria-label={`Excluir ${player.name}`}><Trash2 size={17} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel draw-panel">
        <SectionHeading icon={<Dumbbell size={18} />} title="Sorteio da rodada" detail="Escolha o tamanho e o jeito de dividir." />
        <div className="draw-options">
          <label className="field-label">Jogadores por time
            <select value={props.teamSize} onChange={(event) => props.onTeamSize(Number(event.target.value))}>
              {[2, 3, 4, 5, 6].map((size) => <option key={size} value={size}>{size} por time</option>)}
            </select>
          </label>
          <fieldset className="mode-selector">
            <legend className="field-label">Modo de sorteio</legend>
            <div className="segmented-control">
              <button type="button" className={props.drawMode === 'balanced' ? 'segment-active' : ''} onClick={() => props.onMode('balanced')}>
                <Zap size={15} /> Equilibrado
              </button>
              <button type="button" className={props.drawMode === 'random' ? 'segment-active' : ''} onClick={() => props.onMode('random')}>
                <Shuffle size={15} /> Aleatório
              </button>
            </div>
          </fieldset>
        </div>
        <button className="button button-primary draw-button" onClick={props.onDraw}>
          <Shuffle size={19} /> Sortear times <ChevronRight size={18} />
        </button>
        <p className="helper-text">A fila de espera é formada automaticamente quando sobra gente.</p>
      </section>

      <section className="panel backup-panel">
        <SectionHeading icon={<ShieldCheck size={18} />} title="Backup & privacidade" detail="Seus dados não saem deste aparelho." />
        <div className="backup-actions">
          <button className="button button-secondary" onClick={props.onBackup}><Download size={17} /> Exportar backup</button>
          <button className="button button-quiet" onClick={() => props.importRef.current?.click()}><FileDown size={17} /> Importar backup</button>
          <input ref={props.importRef} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => props.onImport(event.target.files?.[0])} aria-label="Selecionar arquivo de backup" />
        </div>
        <p className="helper-text">Checksum detecta corrupção acidental; não é assinatura de segurança.</p>
      </section>
    </div>
  )
}

function TeamsTab(props: {
  teams: Team[]
  waiting: Player[]
  playersById: Map<string, Player>
  swapSelection: string | null
  onPlayersNavigation: () => void
  onDraw: () => void
  onCopy: () => void
  onStart: () => void
  onCaptain: (teamId: string, playerId: string) => void
  onSwap: (playerId: string) => void
}) {
  return (
    <div className="content-stack">
      <div className="page-heading">
        <div><p className="eyebrow">NA QUADRA</p><h2>Times <span className="gold-dot">formados.</span></h2></div>
        <span className="count-pill">{props.teams.length} times</span>
      </div>
      {props.teams.length === 0 ? (
        <EmptyState icon={<Shuffle size={28} />} title="Ainda não tem time" detail="Volte à aba de jogadores e faça o primeiro sorteio." action={<button className="button button-primary" onClick={props.onPlayersNavigation}>Ir para jogadores</button>} />
      ) : (
        <>
          <div className="swap-tip"><ArrowLeftRight size={16} /> Toque em um jogador de cada time para fazer uma troca.</div>
          <div className="team-grid">
            {props.teams.map((team, index) => (
              <article className={`team-card team-tone-${index % 3}`} key={team.id}>
                <header className="team-card-header">
                  <div><span className="team-index">TIME {String.fromCharCode(65 + index)}</span><h3>{team.name}</h3></div>
                  <span className="team-players-count">{team.playerIds.length} jogadores</span>
                </header>
                <ul className="team-roster">
                  {team.playerIds.map((playerId) => {
                    const player = props.playersById.get(playerId)
                    if (!player) return null
                    const captain = team.captainId === playerId
                    return (
                      <li className={`team-player ${props.swapSelection === playerId ? 'swap-selected' : ''}`} key={playerId}>
                        <button className="swap-player-button" onClick={() => props.onSwap(playerId)} aria-label={`Selecionar ${player.name} para troca`}>
                          <span className="player-avatar small-avatar">{player.name.charAt(0).toUpperCase()}</span>
                          <span className="team-player-name">{player.name}{captain && <small className="captain-label">CAPITÃO</small>}</span>
                        </button>
                        <button className={`captain-button ${captain ? 'is-captain' : ''}`} onClick={() => props.onCaptain(team.id, playerId)} aria-label={captain ? `${player.name} é capitão` : `Passar braçadeira para ${player.name}`} title={captain ? 'Capitão' : 'Tornar capitão'}>
                          {captain ? <Crown size={17} fill="currentColor" /> : <span>C</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </article>
            ))}
          </div>
          {props.waiting.length > 0 && (
            <section className="panel waiting-panel">
              <SectionHeading icon={<Users size={18} />} title="Próximos da fila" detail="Entram na próxima rodada." />
              <div className="waiting-list">{props.waiting.map((player) => <span className="waiting-player" key={player.id}>{player.name}</span>)}</div>
            </section>
          )}
          <section className="panel quick-actions">
            <h3>Partiu jogar?</h3>
            <p>Troque jogadores, compartilhe ou leve os times para o placar.</p>
            <div className="action-buttons">
              <button className="button button-quiet" onClick={props.onDraw}><RotateCcw size={17} /> Refazer sorteio</button>
              <button className="button button-secondary" onClick={props.onCopy}><Clipboard size={17} /> Copiar escalação</button>
              <button className="button button-primary start-button" onClick={props.onStart}><Flag size={18} /> Iniciar partida</button>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function ScoreTab(props: {
  match: AppData['match']
  teams: Team[]
  playersById: Map<string, Player>
  elapsedSeconds: number
  wakeLockEnabled: boolean
  wakeLockStatus: string
  onScore: (id: string, delta: 1 | -1) => void
  onEndSet: () => void
  onResetPoints: () => void
  onReverse: () => void
  onNewGame: () => void
  onWakeLock: (enabled: boolean) => void
  onBackToTeams: () => void
}) {
  const match = props.match
  const clock = `${String(Math.floor(props.elapsedSeconds / 60)).padStart(2, '0')}:${String(props.elapsedSeconds % 60).padStart(2, '0')}`
  return (
    <div className="content-stack score-content">
      <div className="page-heading score-page-heading">
        <div><p className="eyebrow">AGORA É PRA VALER</p><h2>Placar <span className="gold-dot">ao vivo.</span></h2></div>
        {match && <span className="live-pill"><span /> AO VIVO</span>}
      </div>
      {!match ? (
        <EmptyState icon={<Trophy size={29} />} title="A quadra está esperando" detail="Sorteie os times e toque em “Iniciar partida” para marcar o jogo." action={<button className="button button-primary" onClick={props.onBackToTeams}>Ver times <ChevronRight size={17} /></button>} />
      ) : (
        <>
          <div className="scoreboard">
            <div className="scoreboard-topline"><span><span className="live-indicator" /> SET EM ANDAMENTO</span><span className="set-clock"><span className="clock-dot" /> {clock}</span></div>
            <div className="versus-label">PLACAR</div>
            <div className="score-teams">
              {props.teams.map((team, index) => {
                const captainName = props.playersById.get(team.captainId)?.name ?? 'Capitão'
                const serving = match.servingTeamId === team.id
                return (
                  <div className={`score-team score-team-${index}`} key={team.id}>
                    <div className="score-team-name">{team.name}</div>
                    <div className="score-captain"><Crown size={13} /> {captainName}</div>
                    <div className={`score-number ${serving ? 'serving-score' : ''}`}>{match.points[team.id] ?? 0}</div>
                    <div className="score-sets">{Array.from({ length: match.sets[team.id] ?? 0 }, (_, setIndex) => <span key={setIndex}>●</span>)}<small>{match.sets[team.id] ?? 0} SETS</small></div>
                    <div className={`serve-indicator ${serving ? 'serve-active' : ''}`} aria-label={serving ? 'Este time está sacando' : undefined}>
                      {serving && <><Volleyball size={15} /> SACANDO</>}
                    </div>
                    <button className="score-plus" onClick={() => props.onScore(team.id, 1)} aria-label={`Adicionar um ponto para ${team.name}`}><Plus size={28} /> <span>+1 PONTO</span></button>
                    <button className="score-minus" onClick={() => props.onScore(team.id, -1)} aria-label={`Tirar um ponto de ${team.name}`}><Minus size={15} /> Desfazer ponto</button>
                  </div>
                )
              })}
            </div>
            <div className="scoreboard-controls">
              <button className="button button-quiet" onClick={props.onReverse}><ArrowLeftRight size={16} /> Inverter lados</button>
              <button className="button button-secondary" onClick={props.onEndSet}><Flag size={16} /> Encerrar set</button>
            </div>
          </div>
          <section className="panel match-tools">
            <div className="match-tool-row">
              <div className="tool-icon"><RotateCcw size={18} /></div>
              <div className="tool-copy"><strong>Novo set / reiniciar pontos</strong><small>Zera pontos e cronômetro. Mantém os sets.</small></div>
              <button className="button button-quiet tool-button" onClick={props.onResetPoints}>Zerar pontos</button>
            </div>
            <div className="match-tool-row">
              <div className="tool-icon"><ShieldCheck size={18} /></div>
              <div className="tool-copy"><strong>Manter tela ligada</strong><small>{props.wakeLockStatus || 'Evita suspensão enquanto a partida acontece.'}</small></div>
              <label className="switch-control">
                <input type="checkbox" checked={props.wakeLockEnabled} onChange={(event) => props.onWakeLock(event.target.checked)} aria-label="Manter tela ligada durante a partida" />
                <span className="switch-track" />
              </label>
            </div>
            <button className="new-game-button" onClick={props.onNewGame}><Trash2 size={16} /> Zerar tudo / nova partida</button>
          </section>
        </>
      )}
    </div>
  )
}

function SectionHeading(props: { icon: ReactNode; title: string; detail: string }) {
  return (
    <div className="section-heading">
      <div className="section-title">{props.icon}<h3>{props.title}</h3></div>
      <p className="section-detail">{props.detail}</p>
    </div>
  )
}

function EmptyState(props: { icon: ReactNode; title: string; detail: string; action?: ReactNode }) {
  return (
    <section className="panel empty-state">
      <span className="empty-icon">{props.icon}</span>
      <h3>{props.title}</h3>
      <p>{props.detail}</p>
      {props.action}
    </section>
  )
}

export default App
