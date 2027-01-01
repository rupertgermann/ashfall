import * as THREE from 'three'
import { BOMB_DELAY, BOMB_DURATION, heightAt, type Effect, type Frame, type Hazard } from './world.ts'
import { smokeTexture } from './smoke.ts'

// The red warning zone is shared by everything that strikes from above or the side.
// Age runs from -delay to 0 at the strike, then drives the scorch mark of a rock.
export function groundPatch(warningTime = BOMB_DELAY) {
  const age = { value: 0 }, size = { value: new THREE.Vector2() }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 24, 24), new THREE.ShaderMaterial({
    uniforms: { age, size, duration: { value: BOMB_DURATION }, delay: { value: warningTime } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 p;
      void main(){
        p = (uv - .5) * 2.8;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float age, duration, delay;
      uniform vec2 size;
      float hash(vec2 p) {
        vec3 v = fract(p.xyx * vec3(.1031,.103,.0973));
        v += dot(v,v.yzx + 33.33);
        return fract((v.x+v.y)*v.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main() {
        float r = length(p);
        if (age < 0.) {
          float phase = 1. + age / delay;
          float pulse = .5 + .5*sin(phase*(16.+phase*17.));
          // Black and red hazard tape fills the zone. A shadow swells until the strike.
          float d = abs(r-.93);
          float inside = 1.-smoothstep(.94,.97,r);
          float tape = smoothstep(-.12,.12,sin(3.6*dot(p*size,vec2(.7,.7))));
          float rim = 1.-smoothstep(.05,.075,d);
          float shadow = 1.-smoothstep(.45,1.,r/(.12+.78*phase));
          vec3 color = mix(vec3(.03,.004,.006),vec3(.78,.012,.008),tape);
          color = mix(color,vec3(.008,.002,.004),.9*shadow);
          color = mix(color,mix(vec3(1.,.01,.006),vec3(1.,.62,.5),pulse),rim);
          float a = max(max(.74*inside,rim),.5*exp(-9.*max(0.,r-.95)));
          gl_FragColor = vec4(color, a*smoothstep(0.,.07,phase));
        } else {
          float n = .56*noise(4.*p) + .29*noise(14.*p) + .15*noise(53.*p);
          float edge = r + .54*(n-.5);
          float heat = 1.-smoothstep(.0,.83,edge);
          float vein = 1.-smoothstep(.0,.053,abs(n-.5));
          float flash = exp(-9.*age);
          vec3 charred = vec3(.025,.017,.021)*(.35+1.6*n);
          vec3 lava = vec3(1.,.085,.003) + vec3(.8,.67,.085)*(vein+flash);
          vec3 c = mix(charred,lava,clamp(heat+vein*(1.-r)+flash,0.,1.));
          float a = (1.-smoothstep(.77,1.21,edge))*(1.-smoothstep(duration-.32,duration,age));
          gl_FragColor = vec4(c,a);
        }
        #include <colorspace_fragment>
      }`
  }))
  mesh.renderOrder = 1
  function place(h: Hazard) {
    size.value.set(h.rx, h.rs)
    const { position, uv } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const x = h.x + (uv.getX(i) - .5) * 2.8 * h.rx
      const s = h.s + (uv.getY(i) - .5) * 2.8 * h.rs
      position.setXYZ(i, x, heightAt(x, s) + .045, -s)
    }
    position.needsUpdate = true
    mesh.geometry.computeBoundingSphere()
  }
  return { mesh, age, place }
}

// A shallow chase camera can hide the entire ground ring behind a snowdrift.
// Stand a flashing warning triangle on the impact point, between posts at the lateral limits.
// Nothing here may point down the trail, or it reads as a ramp.
function warning(age: THREE.IUniform<number>) {
  const halfWidth = { value: 1 }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1,16,1), new THREE.ShaderMaterial({
    uniforms: { age, halfWidth },
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = vec2((uv.x-.5)*2.2, uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float age, halfWidth;
      varying vec2 p;
      // Signed distance in metres to a triangle standing on its base, half a side wide.
      float triangle(vec2 q, float side) {
        const float k = 1.7320508;
        q = vec2(abs(q.x)-side, q.y+side/k);
        if (q.x+k*q.y > 0.) q = vec2(q.x-k*q.y,-k*q.x-q.y)*.5;
        q.x -= clamp(q.x,-2.*side,0.);
        return -length(q)*sign(q.y);
      }
      void main() {
        float flash = step(0.,sin(age*(14.+age*3.)));
        vec2 m = vec2(p.x*halfWidth, p.y*5.2-2.1);
        float sign = triangle(m,1.35)-.24;
        float bar = length(vec2(m.x,m.y-clamp(m.y,.04,.72)))-.16;
        float mark = min(bar,length(m-vec2(0.,-.44))-.18);
        float beam = abs(abs(p.x)-.97);
        float side = (1.-smoothstep(.008,.025,beam))*(1.-smoothstep(.10,.64,p.y));
        float glow = (exp(-beam*28.)+.3)*exp(-6.*p.y);
        vec3 c = mix(vec3(1.,.012,.004),vec3(1.,.2,.1),side);
        float plate = 1.-smoothstep(-.015,.015,sign);
        float face = 1.-smoothstep(-.24,-.2,sign);
        c = mix(c,mix(vec3(.9,.006,.004),vec3(1.,.9,.8),flash),plate);
        c = mix(c,mix(vec3(.02,.002,.004),vec3(.85,.006,.004),flash),face);
        c = mix(c,vec3(1.,.95,.88),1.-smoothstep(-.015,.015,mark));
        float a = max(plate,min(max(side,glow)+.5*exp(-5.*max(sign,0.)),1.));
        gl_FragColor = vec4(c,a);
        #include <colorspace_fragment>
      }`
  }))
  mesh.renderOrder = 2
  function place(h: Hazard) {
    halfWidth.value = h.rx
    const { position, uv } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const x = h.x + (uv.getX(i)-.5)*2.2*h.rx
      position.setXYZ(i, x, heightAt(x,h.s) + uv.getY(i)*5.2, -h.s)
    }
    position.needsUpdate = true
    mesh.geometry.computeBoundingSphere()
  }
  return { mesh, place }
}

function boulder() {
  const geometry = new THREE.IcosahedronGeometry(1, 10)
  const pos = geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const crust = Math.sin(x*6 + y*4) + Math.cos(z*8 - x*5) + .43*Math.sin(y*17 + z*10)
    const r = .94 + .067 * crust + .04 * Math.sin(z*12 + y*5) + .021*Math.sin(x*58-y*31+z*46)
    pos.setXYZ(i, x*r, y*r*1.16, z*r)
  }
  geometry.computeVertexNormals()

  // Object-space grain keeps the glowing fractures continuous around the tumbling rock.
  let seed = 9631
  const grain = new THREE.Data3DTexture(Uint8Array.from({ length: 32**3 }, () =>
    (seed = Math.imul(seed, 1664525) + 1013904223) >>> 24), 32, 32, 32)
  grain.format = THREE.RedFormat
  grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping
  grain.magFilter = THREE.LinearFilter
  grain.minFilter = THREE.LinearMipmapLinearFilter
  grain.generateMipmaps = true
  grain.needsUpdate = true
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    shader.uniforms.grain = { value: grain }
    shader.vertexShader = 'varying vec3 stone;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n stone = position;')
    shader.fragmentShader = `
      varying vec3 stone;
      uniform highp sampler3D grain;
      float sampleRock(float scale) { return texture(grain, stone*scale).r - .5; }
    ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      float plate = sampleRock(.109);
      float flake = sampleRock(.271);
      float grit = sampleRock(.689);
      float pore = sampleRock(1.43);
      float distanceToHeat = abs(plate + .31*flake + .135*grit + .055*pore);
      float seam = 1.-smoothstep(.012,.065,distanceToHeat);
      float ember = 1.-smoothstep(.025,.153,distanceToHeat);
      float pit = smoothstep(.08,.31,grit-.67*pore);
      float grainLight = clamp(.48 + 1.24*pore + .62*flake - .63*pit, .04, 1.);
      diffuseColor.rgb = vec3(.104,.093,.092)*grainLight;
      totalEmissiveRadiance = vec3(.68,.021,.001)*ember*ember
        + vec3(1.3,.28,.009)*seam + vec3(.2,.48,.13)*pow(seam,5.)*(.74+flake)
        + vec3(.17,.013,.002)*pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
    `)
  }
  return new THREE.Mesh(geometry, material)
}

// Instanced RGBA vertex colors allow each plume to fade independently.
export function batch(geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial, capacity: number) {
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  geometry.setAttribute('color', colors)
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  colors.setUsage(THREE.DynamicDrawUsage)
  let count = 0
  function add(obj: THREE.Object3D, r: number, g: number, b: number, opacity: number) {
    obj.updateMatrix()
    mesh.setMatrixAt(count, obj.matrix)
    colors.setXYZW(count++, r, g, b, opacity)
  }
  function finish() {
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = colors.needsUpdate = true
    count = 0
  }
  return { mesh, add, finish }
}

// Keep the glowing interior visible through dark fractured faces as the chips tumble.
function splinters() {
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const pos = geometry.attributes.position
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count*3), 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const r = .85 + .21*Math.sin(13*x + 7*y - z*4) - .16*y
    pos.setXYZ(i, x*r + .24*y, y*r, z*r)
    const heat = Math.max(0, Math.sin(x*7 + y*3 + z*5))**3
    colors.setXYZ(i, .054+heat*2, .032+heat*heat*.33, .029+.009*heat)
  }
  geometry.computeVertexNormals()
  geometry.setAttribute('color', colors)
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({
    vertexColors: true, emissive: 0x190601
  }), 28)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  return mesh
}

function impact(scene: THREE.Scene, rock: THREE.Mesh) {
  const group = new THREE.Group()
  const ground = groundPatch(), marker = warning(ground.age)
  const sprite = { map: smokeTexture(), vertexColors: true, transparent: true, depthWrite: false }
  const smoke = batch(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(sprite), 24)
  const fire = batch(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    ...sprite, blending: THREE.AdditiveBlending
  }), 72)
  const debris = splinters()
  const velocity = new THREE.Vector3(), inverseView = new THREE.Quaternion()
  smoke.mesh.renderOrder = 2
  fire.mesh.renderOrder = 3
  group.add(ground.mesh, rock, smoke.mesh, fire.mesh, debris, marker.mesh)
  group.visible = false
  scene.add(group)
  const obj = new THREE.Object3D()
  let target: Hazard | undefined

  function update(h: Hazard, { camera, quality, rider, lookBack }: Frame) {
    group.visible = true
    if (target !== h) {
      ground.place(h)
      marker.place(h)
      target = h
    }
    const age = h.age - BOMB_DELAY
    ground.age.value = age
    const base = heightAt(h.x, h.s)
    const radius = Math.min(h.rx, h.rs)
    const count = 9 + Math.round(quality*9)
    debris.count = 0
    rock.visible = age < 0
    marker.mesh.visible = age < 0 && h.s > rider.s && !lookBack
    if (age < 0) {
      const side = h.id % 2 ? 1 : -1
      function trajectory(t: number, position: THREE.Vector3) {
        position.set(h.x + side*5.5*t, base + .35 + 18*t - 3*t*t, -h.s + 6*t)
      }
      trajectory(-age, rock.position)
      rock.scale.setScalar(radius*.35)
      rock.rotation.set(age*5, age*3, age*2)
      for (let i = count-1; i >= 0; i--) {
        const f = i / count
        trajectory(-age + f*.53, obj.position)
        obj.position.x += f*.63*Math.sin(i*53)
        obj.quaternion.copy(camera.quaternion)
        obj.rotateZ(i*7.7 + age)
        obj.scale.setScalar(radius*(.86 + f*1.2))
        smoke.add(obj, .055,.042,.044, .72*(1-f))
        if (f < .54) fire.add(obj, 1,.16,.012, 1-f*1.82)
      }
    } else {
      const fade = Math.min(1, (BOMB_DURATION-age)*3.5)
      const flash = Math.exp(-age*5)
      for (let i = 0; i < count; i++) {
        const angle = i*2.4, f = i/count
        const reach = (.18 + .68*f) * (1-Math.exp(-age*9))
        const x = h.x + h.rx*Math.sin(angle)*reach
        const s = h.s + h.rs*Math.cos(angle)*reach
        const y = heightAt(x,s)
        obj.quaternion.copy(camera.quaternion)
        obj.rotateZ(i*1.8 + age)
        obj.position.set(x+age*.9, y + age*(1.9+f*3.9), -s)
        obj.scale.setScalar(radius*(.65 + age*.83))
        smoke.add(obj, .075+.12*f,.061+.11*f,.064+.1*f, .56*fade)
        const lift = (age*2.1 + f*5.7)%1
        obj.position.set(x, y+.22+lift*(1.3+flash*3), -s)
        obj.scale.setScalar(radius*(.82-lift*.53+flash*.52))
        fire.add(obj, 1,.068+flash*.19,.003+flash*.018, fade*(1-lift)*(.38-.22*flash))
      }
      inverseView.copy(camera.quaternion).invert()
      for (let i = 0; i < 4*count; i++) {
        const angle = i*2.4
        const spark = i%3 !== 0
        const speed = (spark ? 6 : 3) + (i*37%100)*.089
        const launch = 4 + (i*53%97)*.12
        const vx = Math.cos(angle)*speed, vz = -Math.sin(angle)*speed
        const x = h.x + vx*age, s = h.s - vz*age
        const y = base + age*(launch - 12*age)
        if (y < heightAt(x,s)) continue
        obj.position.set(x,y,-s)
        const near = THREE.MathUtils.smoothstep(obj.position.distanceToSquared(camera.position), .6, 9)
        if (!near) continue
        if (spark) {
          velocity.set(vx, launch-24*age, vz).applyQuaternion(inverseView)
          obj.quaternion.copy(camera.quaternion)
          obj.rotateZ(Math.atan2(-velocity.x,velocity.y))
          const streak = Math.hypot(velocity.x, velocity.y)*.035
          obj.scale.set(.047+.038*flash, .09+streak, 1)
          fire.add(obj, 1.8,.33+.38*flash,.046, near*fade*(.84+flash))
        } else {
          obj.rotation.set(i + age*8, angle, age*11)
          const size = (.046 + .078*(i%13)/13)*fade*near
          obj.scale.set(size*.69, size*(1.15+.09*(i%7)), size*.53)
          obj.updateMatrix()
          debris.setMatrixAt(debris.count++, obj.matrix)
        }
      }
      debris.instanceMatrix.needsUpdate = true
    }
    smoke.finish()
    fire.finish()
  }
  return { group, update }
}

export function createImpacts(scene: THREE.Scene): Effect {
  // The course contains paired strikes. Build both before the first run.
  const rock = boulder()
  const pool = [impact(scene, rock), impact(scene, rock.clone())]
  return {
    update(frame) {
      let active = 0
      for (const h of frame.hazards) {
        if (h.kind !== 'bomb' || h.age < 0 || h.age >= BOMB_DELAY+BOMB_DURATION) continue
        if (h.s < frame.rider.s-20 || h.s > frame.rider.s+185) continue
        const effect = pool[active++] ??= impact(scene, rock.clone())
        effect.update(h, frame)
      }
      for (let i = active; i < pool.length; i++) pool[i].group.visible = false
    }
  }
}
