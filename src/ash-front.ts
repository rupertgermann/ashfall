import * as THREE from 'three'
import { ashNoise } from './plume.ts'
import { smokeTexture } from './smoke.ts'
import { center, heightAt, type Effect } from './world.ts'

// Fine ash tumbles over the snow in front of the denser, hotter flow.
function ashRollers(scene: THREE.Scene) {
  const count = 54
  const sprites = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { plume: { value: smokeTexture() } },
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 p;
      varying vec3 tint;
      varying float lift;
      void main() {
        p = position.xy;
        tint = instanceColor;
        vec4 point = instanceMatrix * vec4(position,1.);
        lift = .31+(point.y-instanceMatrix[3].y)/length(instanceMatrix[1].xyz);
        gl_Position = projectionMatrix * viewMatrix * point;
      }`,
    fragmentShader: `
      uniform sampler2D plume;
      varying vec2 p;
      varying vec3 tint;
      varying float lift;
      void main() {
        vec4 ash = texture2D(plume,.5+.5*p);
        float scatter = ash.r*ash.r;
        vec3 smoke = vec3(.009,.011,.018) + vec3(.30,.34,.43)*scatter*tint.r;
        smoke += vec3(.75,.11,.015)*tint.g*scatter;
        gl_FragColor = vec4(smoke,ash.a*tint.b*smoothstep(-.04,.36,lift));
        #include <colorspace_fragment>
      }`
  }),count)
  sprites.frustumCulled = false
  sprites.renderOrder = 4
  sprites.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const obj = new THREE.Object3D()
  const shade = new THREE.Color()
  scene.add(sprites)
  return (z: number, gap: number, time: number, visible: boolean) => {
    sprites.visible = visible
    if (!visible) return
    for (let i=0; i<count; i++) {
      const layer = Math.floor(i/18)
      const phase = i*13.9
      const age = (time*(.34+.09*layer) + i*.613) % 1
      const x = center(-z) + (i%18-8.5)*2.65 + 1.53*Math.cos(phase) + 1.42*Math.sin(time+phase)
      const lead = Math.min((.47+.09*layer+.13*age)*gap, .45 + 1.3*layer + age*(5.8+.77*layer))
      const size = (7.4-1.6*layer)*(1+.25*Math.sin(phase))*(.65+.54*age)
      const y = heightAt(x,lead-z) + size*(.36-.18*age)
      obj.position.set(x,y,z-lead)
      obj.rotation.set(0,Math.PI,phase+age*1.35)
      obj.scale.set(size,size,1)
      obj.updateMatrix()
      sprites.setMatrixAt(i,obj.matrix)
      sprites.setColorAt(i,shade.setRGB(.62+.16*layer+.18*Math.cos(phase),
        (.14+.14*Math.sin(phase+time))*(1-.37*layer),Math.sin(Math.PI*age)*.91))
    }
    sprites.instanceMatrix.needsUpdate = sprites.instanceColor!.needsUpdate = true
  }
}

// The plane bounds a volume extending uphill from the measured ash front.
// The downhill camera never draws it.
export function createAshFront(scene: THREE.Scene, storm: THREE.Texture): Effect {
  const tumble = ashRollers(scene)
  storm.colorSpace = THREE.SRGBColorSpace
  const uniforms = {
    field: { value: ashNoise() }, sky: { value: storm }, time: { value: 0 }, steps: { value: 22 }, gap: { value: 55 },
  }
  const front = new THREE.Mesh(new THREE.PlaneGeometry(920, 350).translate(0, 55, 0), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }`,
    fragmentShader: `
      uniform highp sampler3D field;
      uniform sampler2D sky;
      uniform float time, gap;
      uniform int steps;
      varying vec3 world;

      float sampleAsh(vec3 p) {
        float a = texture(field,p).r;
        float b = texture(field,p.yzx*2.13+a*.019).r;
        float c = texture(field,p.zxy*4.9+b*.02).r;
        float d = texture(field,p*11.87+c*.013).r;
        float e = texture(field,p.zxy*30.+d*.021).r;
        return .43*a+.245*b+.16*c+.105*d+.06*e;
      }
      void main() {
        vec3 ray = world - cameraPosition;
        vec2 uv = vec2(.615,.355) + vec2(-.34,1.2)*vec2(atan(ray.x,ray.z),atan(ray.y,length(ray.xz))-.246);
        vec3 backdrop = texture2D(sky,uv).rgb;
        float flash = pow(.5+.5*cos(time*1.41),23.);
        backdrop.rg *= 1. + (.31*flash+.08*sin(time*6.))*smoothstep(.05,.35,backdrop.r-backdrop.b);
        ray /= ray.z;
        ray.y -= .265;
        vec3 origin = vec3(world.x,world.y-.265*world.z,0.);
        float dither = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float stride = 19./float(steps);
        vec4 sum = vec4(0.);
        for (int i=0; i<24; i++) {
          if (i>=steps || sum.a>.992) break;
          float d = (float(i)+dither)*stride;
          vec3 p = origin + ray*d;
          float h = max(0.,p.y);
          // Curl the windward face down into the snow. The wave grows taller uphill.
          float ceiling = 3.2+.45*d+1.9*sin(.285*p.x-.83*time)+1.2*sin(.72*p.x+time);
          if(h > ceiling + 5.) continue;
          vec3 q = p*vec3(.0051,.0057,.0056);
          q.y += .034*time + .013*sin(.52*d+time*2.3);
          q.z += .026*time + .012*sin(p.y*.54+time*1.7);
          q.x -= .013*time + .008*sin(p.y*.46+time);
          float mass = sampleAsh(q);
          float boundary = max(.81-.083*d,.47+.091*(h-ceiling));
          float density = smoothstep(boundary-.10,boundary+.11,mass);
          if (density<.003) continue;
          float high = sampleAsh(q+vec3(-.005,.007,-.004));
          float diffuse = clamp(.42+2.8*(mass-high)+.055*(h-ceiling),.025,1.);
          vec3 coal = vec3(.012,.012,.018) + vec3(.27,.29,.36)*diffuse*exp(-.094*d);
          float warmth = .52+.48*sin(p.x*.31+h*.47+1.8*time+mass*6.);
          float glow = (warmth*warmth+.07)*(exp(-.36*h)+.19*flash)*exp(-.081*d);
          coal += vec3(.64,.104,.018)*glow*(.17+.8*diffuse);
          coal += vec3(.54,.17,.058)*smoothstep(ceiling-1.6,ceiling+2.2,h)*diffuse;
          float a = 1.-exp(-density*.53*stride);
          sum.rgb += (1.-sum.a)*a*coal;
          sum.a += (1.-sum.a)*a;
        }
        // The summit disappears into the cloud as its leading edge overtakes the rider.
        float strength = 1.-.68*smoothstep(7.,46.,gap);
        float wall = (1.-sum.a*strength)*(1.-smoothstep(7.,32.,gap));
        float opacity = sum.a*strength + wall;
        gl_FragColor = vec4((sum.rgb*strength + backdrop*wall)/max(.0001,opacity),opacity);
        #include <colorspace_fragment>
      }`
  }))
  front.name = 'Pyroclastic flow'
  front.renderOrder = -80
  front.rotation.y = Math.PI
  scene.add(front)
  return {
    update({ rider, t, lookBack, quality }) {
      front.visible = lookBack
      const z = rider.ash - rider.s
      tumble(z, rider.ash, t, lookBack)
      if (!lookBack) return
      front.position.set(rider.x, z * .265, z)
      uniforms.gap.value = rider.ash
      uniforms.time.value = t
      uniforms.steps.value = Math.round(12 + quality * 12)
    }
  }
}
