/// <reference types="vite/client" />

import { startWebGame } from '@wevu/pixijs/game'
import { createGame as createDungeon } from '../src/games/dungeon'
import { createGame as createMonument } from '../src/games/monument'

const createGame = import.meta.env.MODE === 'monument' ? createMonument : createDungeon

startWebGame(createGame, document.querySelector('canvas')!)
