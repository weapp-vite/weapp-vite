import { startWebGame } from '@wevu/pixijs/game/web'
import { createGame } from '../src/games/dungeon'

startWebGame(createGame, document.querySelector('canvas')!)
