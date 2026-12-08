import games from '../games.json' with { type: 'json' }

export function selectGames(ids) {
  if (!ids.length) {
    return Object.entries(games)
  }
  return Array.from(new Set(ids), (id) => {
    if (!Object.hasOwn(games, id)) {
      throw new Error(`Unknown game: ${id}`)
    }
    return [id, games[id]]
  })
}
