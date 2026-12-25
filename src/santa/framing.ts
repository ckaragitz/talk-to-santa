import * as THREE from 'three'
import type { Santa } from './santa.ts'

/** How Santa's phone sees him. `close` runs from the whole desk (0) to his face (1), like an iPad keeping someone in frame. */
export function frame(santa: Santa, aspect: number, close = 0) {
  const c = santa.stage.camera, L = THREE.MathUtils.lerp, tall = THREE.MathUtils.smoothstep(1.3 - aspect, 0, 0.75)
  c.fov = L(L(40, 24, close), L(54, 34, close), tall)
  c.position.set(0, -2, 140); c.up.set(0, 1, 0)
  c.lookAt(0, L(L(-23, -7, close), L(-24, -11, close), tall), 6)
  c.aspect = aspect; c.updateProjectionMatrix(); c.updateMatrixWorld()
}
