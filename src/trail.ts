import { Group, InstancedMesh, Mesh, Sprite, type Scene, type Material, type Texture } from 'three'
import { createBasalt } from './basalt.ts'
import { createRidges } from './ridges.ts'
import { createPiste } from './piste.ts'
import { route, type Effect } from './world.ts'

// Only these meshes are baked for the whole route. A retry can reuse all of them.
export function createTrail(scene: Scene): Effect {
  const group = new Group()
  scene.add(group)
  let level = 0
  let ridges: Effect, basalt: Effect, piste: Effect
  function rebuild() {
    const materials = new Set<Material & { map?: Texture | null }>()
    for (const object of group.children) {
      if (object instanceof InstancedMesh) object.dispose()
      if (object instanceof Mesh) object.geometry.dispose()
      if (object instanceof Mesh || object instanceof Sprite) materials.add(object.material)
    }
    for (const material of materials) {
      material.map?.dispose()
      material.dispose()
    }
    group.clear()
    ridges = createRidges(group)
    basalt = createBasalt(group)
    // Keep poles and banners out of the small rear-view camera.
    group.traverse(object => object.layers.enable(1))
    piste = createPiste(group)
    level = route.level
  }
  return {
    update(frame) {
      if (level !== route.level) rebuild()
      ridges.update(frame)
      basalt.update(frame)
      if (frame.camera.layers.isEnabled(0)) piste.update(frame)
    },
  }
}
