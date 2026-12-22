import plushCapsule from './bloub/capsule-plush.png'
import capsule from './bloub/capsule.png'
import plushCircle from './bloub/circle-plush.png'
import circle from './bloub/circle.png'
import plushCloud from './bloub/cloud-plush.png'
import cloud from './bloub/cloud.png'
import plushDiamond from './bloub/diamond-plush.png'
import diamond from './bloub/diamond.png'
import plushDroplet from './bloub/droplet-plush.png'
import droplet from './bloub/droplet.png'
import plushGhost from './bloub/ghost-plush.png'
import ghost from './bloub/ghost.png'
import plushHexagon from './bloub/hexagon-plush.png'
import hexagon from './bloub/hexagon.png'
import plushJellyfish from './bloub/jellyfish-plush.png'
import jellyfish from './bloub/jellyfish.png'
import plushOctopus from './bloub/octopus-plush.png'
import octopus from './bloub/octopus.png'
import plushPebble from './bloub/pebble-plush.png'
import pebble from './bloub/pebble.png'
import plushPentagon from './bloub/pentagon-plush.png'
import pentagon from './bloub/pentagon.png'
import plushSquare from './bloub/square-plush.png'
import square from './bloub/square.png'
import plushSquircle from './bloub/squircle-plush.png'
import squircle from './bloub/squircle.png'
import plushTriangle from './bloub/triangle-plush.png'
import triangle from './bloub/triangle.png'
import glasses from './glasses.png'
import hoodie from './hoodie.png'
import mecha from './mecha.png'
import starlight from './starlight.png'

export const plush = { glasses, hoodie, mecha, starlight }
// @meowsora/bloub-core 3.0.0-rc.2 的 idle 轮廓，授权见 bloub/LICENSE。
export const shapes = {
  ghost,
  cloud,
  octopus,
  jellyfish,
  triangle,
  droplet,
  squircle,
  capsule,
  circle,
  pebble,
  hexagon,
  square,
  diamond,
  pentagon,
}
// 上游 shape-*.webp 使用 @meowsora/bloub-plush 的 tintPixels 预着色。
const plushBodies = {
  ...plush,
  ghost: plushGhost,
  cloud: plushCloud,
  octopus: plushOctopus,
  jellyfish: plushJellyfish,
  triangle: plushTriangle,
  droplet: plushDroplet,
  squircle: plushSquircle,
  capsule: plushCapsule,
  circle: plushCircle,
  pebble: plushPebble,
  hexagon: plushHexagon,
  square: plushSquare,
  diamond: plushDiamond,
  pentagon: plushPentagon,
} satisfies Record<keyof typeof plush | keyof typeof shapes, string>

export type Character = keyof typeof plushBodies

export function bodyImage(character: Character, fluffy: boolean) {
  if (fluffy) {
    return plushBodies[character]
  }
  return character in shapes ? shapes[character as keyof typeof shapes] : ''
}
