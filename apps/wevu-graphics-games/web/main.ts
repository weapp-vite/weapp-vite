import { startWebGame } from '@wevu/pixijs/game'
import { createGame } from 'virtual:wevu-web-game'

startWebGame(createGame, document.querySelector('canvas')!)
