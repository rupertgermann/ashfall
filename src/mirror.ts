import * as THREE from 'three'
import { CAMERA_FAR, SUMMIT, heightAt, type Effect, type Frame, type Rider } from './world.ts'

// Aim between the fixed summit and the surface of the slope. A jump lifts the
// view slightly, but the glass stays level as the rider carves.
export function aimMirror(camera: THREE.PerspectiveCamera, rider: Rider) {
  // The summit slips behind the ash at the foot of the mountain. Lift the
  // view over the crest while there is still a safe gap to the cloud.
  const lift = 5.2 * THREE.MathUtils.smoothstep(rider.s, 650, 4000) * THREE.MathUtils.smoothstep(rider.ash, 20, 54)
  camera.position.set(rider.x, heightAt(rider.x, rider.s) + 2.45 + .22 * rider.air + lift, -rider.s - .6)
  const dx = SUMMIT.x - camera.position.x
  const dz = SUMMIT.z - camera.position.z
  const elevation = Math.atan2(SUMMIT.y - camera.position.y, Math.hypot(dx, dz))
  camera.rotation.set(.5 * (elevation + .26), Math.PI + .4 * Math.atan2(dx, dz), 0, 'YXZ')
  camera.updateMatrixWorld()
}

export function createMirror(scene: THREE.Scene, renderer: THREE.WebGLRenderer, scenery: Effect[]) {
  const panel = document.querySelector<HTMLElement>('#mirror')!
  const rear = new THREE.PerspectiveCamera(29, 3.4, .14, CAMERA_FAR)
  rear.layers.set(1)
  scene.traverse(object => object.layers.enable(1))
  const target = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace })
  const size = new THREE.Vector2(), viewport = new THREE.Vector2()
  const top = { value: 0 }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { picture: { value: target.texture }, size: { value: size }, viewport: { value: viewport }, top },
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `
      uniform vec2 size, viewport;
      uniform float top;
      varying vec2 p;
      void main() {
        p = position.xy * (.5*size + 8.);
        vec2 center = vec2(0., 1. - (2.*top + size.y)/viewport.y);
        gl_Position = vec4(center + 2.*p/viewport, 0., 1.);
      }`,
    fragmentShader: `
      uniform vec2 size;
      uniform sampler2D picture;
      varying vec2 p;
      void main() {
        // Slight taper, rounded corners and a fine reflective lip.
        vec2 uv = p/size + .5;
        float radius = min(13.,size.y*.18);
        vec2 d = abs(p) - size*.5 + radius;
        d.x += .13*size.y*(1.-uv.y);
        float edge = length(max(d,0.)) + min(max(d.x,d.y),0.) - radius;
        float aa = max(fwidth(edge), .6);
        float shadow = .45 * (1.-smoothstep(0.,7.,edge));
        vec3 view = texture2D(picture,vec2(1.-uv.x,uv.y)).rgb;
        view *= 1.04 - .23*pow(abs(uv.x*2.-1.),4.);
        float lip = smoothstep(-1.6-aa,-1.6,edge);
        vec3 frame = mix(vec3(.006,.016,.028),vec3(.23,.48,.56),lip);
        vec3 color = mix(view,frame,smoothstep(-4.,-4.+aa,edge));
        float body = 1.-smoothstep(-aa,0.,edge);
        gl_FragColor = vec4(color*body, mix(shadow,1.,body));
        #include <colorspace_fragment>
      }`
  }))
  glass.name = 'Rear-view mirror'
  glass.frustumCulled = false
  glass.visible = false
  glass.renderOrder = 20
  scene.add(glass)

  let dirty = true, last = -Infinity, run = -1
  return {
    get visible() { return glass.visible },
    resize() { dirty = true },
    update(frame: Frame) {
      const wasVisible = glass.visible
      glass.visible = frame.rider.mode === 'riding' && !frame.lookBack
      if (wasVisible !== glass.visible) panel.hidden = !glass.visible
      if (!glass.visible) return
      if (dirty) {
        const rect = panel.getBoundingClientRect()
        size.set(rect.width, rect.height)
        viewport.set(innerWidth, innerHeight)
        top.value = rect.top
        const scale = Math.min(1.3 * renderer.getPixelRatio(), 560 / rect.width)
        target.setSize(Math.round(rect.width * scale), Math.round(rect.height * scale))
        rear.aspect = rect.width / rect.height
        rear.updateProjectionMatrix()
      } else if (wasVisible && run === frame.runId && frame.t - last < 1 / 30 - .001) return

      last = frame.t
      run = frame.runId
      dirty = false
      aimMirror(rear, frame.rider)
      const view = { ...frame, camera: rear, lookBack: true, dt: 0, quality: frame.quality * .45 }
      for (const effect of scenery) effect.update(view)

      // Reuse the sun's shadow map. The main pass refreshes it once per frame.
      renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(target)
      renderer.render(scene, rear)
      renderer.setRenderTarget(null)
      renderer.shadowMap.autoUpdate = true
    }
  }
}
