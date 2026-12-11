import { parseArgs } from 'node:util'

const games = { dungeon: 'Dungeon', monument: 'Monument' }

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
  if (verify && game !== 'dungeon') {
    throw new Error('--verify runs the dungeon journey; use --game monument to build the 3D example')
  }
  return {
    game,
    verify,
    appName: games[game],
    appId: `dev.wevu.${game}`,
    webBuild: game === 'dungeon' ? 'build:web' : 'build:web-monument',
  }
}
