import { parseArgs } from 'node:util'

const games = { dungeon: 'Dungeon', monument: 'Monument', kart: 'Kart' }

export function resolveNativeGame(args) {
  const { values: { game, verify } } = parseArgs({
    args,
    options: {
      game: { type: 'string', default: 'dungeon' },
      verify: { type: 'boolean', default: false },
    },
  })
  if (!Object.hasOwn(games, game)) {
    throw new Error(`--game must be one of: ${Object.keys(games).join(', ')}`)
  }
  return {
    game,
    verify,
    appName: games[game],
    appId: `dev.wevu.${game}`,
    webBuild: game === 'dungeon' ? 'build:web' : `build:web-${game}`,
  }
}
