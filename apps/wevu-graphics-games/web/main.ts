import { startWebGame } from '@wevu/pixijs/game'
import { createGame } from 'virtual:wevu-web-game'

startWebGame(createGame, { canvas: document.querySelector('canvas')! })
