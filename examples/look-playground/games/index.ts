import {Paddle} from './paddle.js'
import {Platformer} from './platformer.js'
import {Runner} from './runner.js'
import {Snake} from './snake.js'
import type {Game} from './types.js'

export const GAMES: (new () => Game)[] = [Platformer, Runner, Snake, Paddle]
export type {Frame, Game, Input, Key, Slot, Thing} from './types.js'
