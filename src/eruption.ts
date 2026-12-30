import * as THREE from 'three'
import { smokeTexture } from './smoke.ts'
import { ERUPTION_SCALE, SUMMIT, type Effect } from './world.ts'

const dynamics = /* glsl */ `
  uniform float seconds;
  attribute vec4 seed;
  varying vec2 coord;
  varying vec4 tint;

  // A sudden pressure release followed by a much slower decay.
  float blast(float time) {
    float phase = mod(time + .92, 8.7);
    return smoothstep(0., .14, phase) * exp(-1.45 * phase);
  }
  float heat(float time) {
    return .78 + .09*sin(11.*time) + .07*sin(18.5*time)
      + .06*sin(31.*time) + blast(time);
  }
`

const lightning = /* glsl */ `
  float hash(float n) {
    return fract(sin(n*37.64)*3017.82);
  }
  void main() {
    float cycle = floor((seconds+2.3)/7.38);
    float phase = mod(seconds+2.3,7.38) - hash(cycle)*2.1;
    float flash = exp(-24.*abs(phase)) + .61*exp(-35.*abs(phase-.115));
    float side = hash(cycle+5.) > .5 ? 1. : -1.;
    float t = uv.y;
    float n = cycle*10. + seed.y;
    float bend = 4.*sin(12.*t+n) + 2.3*sin(24.*t+n) + 4.*hash(t+n);
    float x = side * (24.+48.*seed.w + (t-.5)*53. + bend);
    float y = 41.+46.*t + seed.z*27.;
    coord = uv;
    tint = vec4(.96,.75,1.,flash*sin(3.14159*t)*(.32+.54*seed.y));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(x+position.x*2.6,y,0.,1.);
  }
`

const light = /* glsl */ `
  void main() {
    // Animate the light in the existing plume, leaving its dark folds intact.
    float life = 1.4 + seed.w*1.6;
    float age = fract(seed.x + seconds/life);
    float surge = blast(seconds - age*life);
    float side = seed.z*2.-1.;
    float rise = age*(31. + seed.y*39. + surge*41.);
    float x = side*(19.+rise*.35) + age*4.*sin(seconds*2.+seed.y*14.);
    float turn = seed.y*6.28 - side*age*3.;
    vec2 p = mat2(cos(turn),sin(turn),-sin(turn),cos(turn)) * position.xy;
    p = vec2(x,rise) + p*vec2(12.+18.*seed.w,16.+age*26.);
    coord = uv;
    tint = vec4(1.,.24+.16*(1.-age),.045,
      (.21*heat(seconds)+.44*surge)*smoothstep(0.,.17,age)*(1.-age));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0., 1.);
  }
`

const ejecta = /* glsl */ `
  void main() {
    // Each ribbon samples earlier points on the same trajectory as its head.
    float period = 4.4 + seed.w;
    float age = fract(seed.x + seconds/period)*period;
    float launch = seconds - age;
    float surge = blast(launch);
    float speed = 23. + 41.*seed.y + 25.*surge;
    float vx = (seed.z * 2. - 1.) * (26. + seed.w*18. + surge*11.);
    float tail = 1.-uv.y;
    float t = max(0.,age - tail*(.094+.62*pow(seed.w,14.)));
    vec2 center = vec2((seed.z-.5)*32.+vx*t, (speed - 16.*t)*t);
    vec2 tangent = normalize(vec2(vx, speed - 32.*t));
    float width = (1.25 + 2.75*pow(seed.w,6.))*(1.-.78*tail);
    vec2 p = center + vec2(tangent.y,-tangent.x) * position.x*width;
    coord = vec2(2.*uv.x-1.,tail);
    float fade = 1.-smoothstep(-2.,6.,-center.y - .22*abs(center.x));
    tint = vec4(1.,.29+.25*exp(-age),.025+.15*exp(-age*2.),
      fade * smoothstep(.08,.47,age) * (1.-smoothstep(1.55,3.8,age)));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1., 1.);
  }
`

// A few larger bombs clear the vent and arc over the basin toward the camera.
// The vertices in each strip are sampled at earlier times on the same flight.
const flight = /* glsl */ `
  void main() {
    float release = 8.7 * pow(seed.x, 2.45);
    float age = mod(seconds + .92 - release, 8.7);
    float tail = 1.-uv.y;
    float t = max(0.,age-(tail-.027)*(.58+.42*seed.w));
    float vx = sign(seed.z-.5) * (23. + 38.*abs(2.*seed.z-1.));
    float vy = 29. + 43.*seed.y;
    float vz = 13. + 36.*seed.w;
    vec3 center = vec3(vx*t + (seed.w-.5)*23., (vy-13.5*t)*t, vz*t);
    vec3 tangent = normalize(vec3(vx,vy-27.*t,vz));
    vec3 across = normalize(cross(tangent,vec3(0.,0.,1.)));
    float width = (3.4 + 5.7*seed.w) * (1. + 1.3*tail);
    center += across * (position.x * width + tail * sin(31.*t + seed.y*910.) * .62);
    coord = vec2(2.*uv.x-1.,tail);
    float fade = smoothstep(.11,.68,age) * (1.-smoothstep(-2.,13.,-center.y-.12*abs(center.x)));
    fade *= 1.-smoothstep(3.3,5.7,age);
    tint = vec4(1.,.28 + .24*seed.w,.046,fade);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(center, 1.);
  }`

// Pressure pulses drive clusters of molten fragments through the ash. The
// fragments separate in flight as differences in launch velocity accumulate.
const shower = /* glsl */ `
  float random(float n) { return fract(sin(n*37.64)*3017.82); }
  void main() {
    float cycle = floor((seconds+.92)/8.7);
    float jet = floor(seed.y*19.);
    float n = jet + cycle*39.;
    float launch = .38*random(n+1.) + .95*pow(seed.x,2.4);
    float age = mod(seconds+.92,8.7)-launch;
    float tail = 1.-uv.y;
    float t = max(0.,age-tail*(.041+.35*pow(seed.z,5.)));
    float angle = 6.283*random(n+2.) + .31*(seed.w-.5);
    float speed = 26.+44.*random(n+3.)+13.*(seed.z-.5);
    float up = 46.+43.*random(n+4.)+16.*(seed.w-.5);
    vec3 velocity = vec3(cos(angle)*speed, up, sin(angle)*speed*.72);
    vec3 p = vec3((seed.y-.5)*24.,1.5,0.) + velocity*t;
    p.y -= 16.*t*t;
    vec2 tangent = normalize(vec2(velocity.x,up-32.*t));
    p.xy += vec2(tangent.y,-tangent.x)*position.x*(.64+2.9*pow(seed.z,4.))*(1.-.77*tail);
    coord = vec2(2.*uv.x-1.,tail);
    float glow = smoothstep(.02,.23,age)*(1.-smoothstep(.72+seed.x,2.44+.91*seed.w,age));
    tint = vec4(1.,.28+.47*exp(-age*1.6),.046+.32*exp(-age*2.7),glow);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }
`

export function createEruption(scene: THREE.Scene): Effect {
  const group = new THREE.Group()
  group.position.copy(SUMMIT)
  group.rotation.y = Math.PI
  group.scale.setScalar(ERUPTION_SCALE)
  scene.add(group)
  const uniforms = { seconds: { value: 0 }, smoke: { value: smokeTexture() } }
  let randomState = 35831
  function layer(count: number, order: number, vertex: string, fragment: string) {
    const plane = new THREE.PlaneGeometry(1, 1, 1, vertex === lightning ? 32 : vertex === flight ? 20 : vertex === light ? 1 : 6)
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setIndex(plane.index)
    geometry.setAttribute('position', plane.attributes.position)
    geometry.setAttribute('uv', plane.attributes.uv)
    const seeds = Float32Array.from({ length: count*4 }, () => {
      randomState = (Math.imul(randomState,1664525) + 1013904223) >>> 0
      return randomState / 4294967296
    })
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
    geometry.instanceCount = count
    const material = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, toneMapped: false,
      // Screen blend keeps detail in the already incandescent crater.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor,
      vertexShader: dynamics + vertex,
      fragmentShader: `
        uniform sampler2D smoke;
        varying vec2 coord;
        varying vec4 tint;
        void main() {
          ${fragment}
          gl_FragColor = sRGBTransferEOTF(color);
          #include <colorspace_fragment>
          gl_FragColor.rgb *= gl_FragColor.a;
        }`,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    group.add(mesh)
    return geometry
  }

  layer(3, -95, lightning, `
    float x = coord.x*2.-1.;
    vec4 color = vec4(tint.rgb,tint.a*(.22*exp(-4.*x*x)+exp(-80.*x*x)));
  `)
  layer(48, -94, light, `
    vec4 cloud = texture2D(smoke,coord);
    vec4 color = vec4(tint.rgb, tint.a*cloud.a*cloud.r);
  `)
  layer(25, -92, flight, `
    float x = coord.x, y = coord.y;
    float glow = exp(-4.6*x*x - 4.7*y);
    float streak = exp(-60.*x*x - 6.*y);
    float point = exp(-110.*x*x - 730.*(y-.034)*(y-.034));
    float haze = texture2D(smoke,vec2(.5+x*.43,.5+y*.42)).a;
    vec3 hot = vec3(1.,.81,.43)*point + tint.rgb*(.9*streak+.38*glow*haze);
    vec4 color = vec4(hot,tint.a * smoothstep(0.,.03,y));
  `)
  const sparks = layer(1300, -93, ejecta, `
    float r = coord.x*coord.x;
    float streak = exp(-5.*r - 2.4*coord.y);
    float hot = exp(-16.*r - 25.*coord.y);
    vec4 color = vec4(tint.rgb+hot*vec3(0.,.32,.27),tint.a*(streak+.6*hot));
  `)
  const burst = layer(860, -91, shower, `
    float r = coord.x*coord.x;
    float trail = exp(-6.*r - 3.2*coord.y);
    float white = exp(-18.*r - 19.*coord.y);
    vec4 color = vec4(tint.rgb + vec3(.0,.28,.16)*white, tint.a*(trail+.56*white));
  `)
  return {
    update({ t, quality, lookBack }) {
      group.visible = lookBack
      uniforms.seconds.value = t
      sparks.instanceCount = Math.round(680 + 620*quality)
      burst.instanceCount = (t + .92) % 8.7 < 4.7 ? Math.round(440 + 420*quality) : 0
    },
  }
}
