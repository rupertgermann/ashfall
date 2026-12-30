import * as THREE from 'three'
import { ERUPTION_SCALE, SUMMIT, type Effect } from './world.ts'

let field: THREE.Data3DTexture | undefined
export function ashNoise() {
  if (field) return field
  const size = 48
  let seed = 479
  const values = Uint8Array.from({ length: size ** 3 }, () =>
    (seed = Math.imul(seed, 1664525) + 1013904223) >>> 24)
  const noise = new THREE.Data3DTexture(values, size, size, size)
  noise.format = THREE.RedFormat
  noise.minFilter = noise.magFilter = THREE.LinearFilter
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping
  noise.needsUpdate = true
  field = noise
  return noise
}

// Look through a three-dimensional field of turbulent, backlit ash. This layer
// rises independently of the panoramic mountain and the arcing fragments.
export function createPlume(scene: THREE.Scene): Effect {
  const noise = ashNoise()
  const uniforms = { field: { value: noise }, time: { value: 0 }, steps: { value: 14 } }
  const geo = new THREE.PlaneGeometry(236, 164).translate(0, 80, 0)
  const volume = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 local;
      varying vec3 towards;
      void main() {
        vec4 world = modelMatrix * vec4(position,1.);
        towards = (cameraPosition - world.xyz) * mat3(modelMatrix);
        local = position;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform highp sampler3D field;
      uniform float time;
      uniform int steps;
      varying vec3 local;
      varying vec3 towards;
      float turbulence(vec3 p) {
        float a = texture(field,p).r;
        float b = texture(field,p.zxy*2.12 + .15 + a*.009).r;
        float c = texture(field,p.yzx*4.74 + .26 + b*.017).r;
        float d = texture(field,p.zxy*11.2 + c*.012).r;
        return .51*a + .27*b + .14*c + .08*d;
      }
      void main() {
        vec3 ray = towards / towards.z;
        float side = 1.-smoothstep(38.+.37*local.y,65.+.43*local.y,abs(local.x));
        if(side<=0. || local.y < 0.) discard;
        float inc = 114./float(steps);
        float offset = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        vec4 sum = vec4(0.);
        float age = mod(time + .92, 8.7);
        float impulse = smoothstep(0.,.12,age)*(1.-smoothstep(.55,3.55,age));
        for(int i=0; i<16; i++) {
          if(i >= steps || sum.a > .97) break;
          vec3 p = local + ray * (57. - (float(i)+offset)*inc);
          float h = max(0.,p.y);
          float front = h-age*48.;
          float lift = exp(-.00099*front*front)*impulse;
          float width = 16.+h*.36+lift*19.;
          vec2 axis = vec2(3.2*sin(h*.069-time*1.6)+h*.17- .0018*h*h, -h*.025);
          float radius = length(p.xz-axis) / width;
          if(radius>1.55 || h<0.) continue;
          vec3 q = p * vec3(.00101,.00095,.00116);
          q.y -= time*.019;
          q.x += .0031*time + .006*sin(h*.062-time*1.65);
          q.z += .004*time;
          float n = turbulence(q);
          float density = smoothstep(.33,.63,n + .23 - .28*radius)
            * (1.-smoothstep(.68,1.42,radius)) * smoothstep(0.,14.,h);
          float heat = clamp(1.16-.0119*h + .4*lift + .86*(n-.46) - .36*radius,0.,1.);
          vec3 coal = mix(vec3(.012,.012,.018),vec3(.119,.082,.08),n);
          vec3 scatter = coal + vec3(1.38,.13,.004)*heat*heat + vec3(1.44,.78,.13)*pow(heat,8.);
          float a = density*(.039+.029*lift)*inc;
          sum.rgb += (1.-sum.a)*a*scatter;
          sum.a += (1.-sum.a)*a;
        }
        float blend = smoothstep(0.,12.,local.y) * (1.-smoothstep(122.,157.,local.y));
        gl_FragColor = vec4(sum.rgb/max(sum.a,.0001),sum.a*(.39+.185*impulse)*blend*side);
        #include <colorspace_fragment>
      }`
  }))
  volume.name = 'Summit plume'
  volume.position.copy(SUMMIT)
  volume.rotation.y = Math.PI
  volume.scale.setScalar(ERUPTION_SCALE)
  volume.frustumCulled = false
  volume.renderOrder = -96
  scene.add(volume)
  return {
    update({ t, quality, lookBack }) {
      volume.visible = lookBack
      uniforms.time.value = t
      uniforms.steps.value = Math.round(8 + 6*quality)
    }
  }
}
