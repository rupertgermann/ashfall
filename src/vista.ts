import * as THREE from 'three'
import { LENGTH, SUMMIT, route, type Effect } from './world.ts'
import { ashNoise } from './plume.ts'

// The horizon and the launch point share one projection, even while the rider banks.
export function createVista(scene: THREE.Scene, panorama: THREE.Texture, storm: THREE.Texture, valleys: THREE.Texture[]): Effect {
  for (const texture of [panorama, storm, ...valleys]) texture.colorSpace = THREE.SRGBColorSpace
  const uniforms = {
    picture: { value: panorama }, ceiling: { value: storm }, valley: { value: valleys[0] }, uphill: { value: false },
    mood: { value: 0 }, haze: { value: scene.fog?.color ?? new THREE.Color(0x92a6be) },
    extents: { value: new THREE.Vector2() },
    eye: { value: new THREE.Vector2() }, time: { value: 0 }, ash: { value: ashNoise() },
  }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthWrite: false, uniforms,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = mat3(modelMatrix) * vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        gl_Position = vec4(position.xy,1.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D picture, ceiling, valley;
      uniform bool uphill;
      uniform int mood;
      uniform vec3 haze;
      uniform highp sampler3D ash;
      uniform vec2 extents, eye;
      uniform float time;
      varying vec3 ray;
      vec2 fitEdges(vec2 p) {
        // Preserve the projection near the centre, taper the edges on ultrawide screens.
        vec2 edge = min(p,1.-p);
        vec2 taper = .135 * exp(min(edge/.135 - 1., 0.));
        return mix(mix(taper, 1.-taper, step(.5,p)), p, step(.135,edge));
      }
      vec3 caldera(vec2 angles) {
        vec2 delta = angles - eye;
        vec2 projected = vec2(.616,.597) + delta / extents;
        vec2 uv = fitEdges(projected);
        vec3 col = texture2D(picture, uv).rgb;
        // Flickering light travels down the hot branches of the cone.
        float hot = smoothstep(.18,.62,col.r - col.b) * (1.-smoothstep(.59,.62,uv.y));
        float ember = .12*sin(uv.y*82.+time*3.) + .085*sin(uv.x*185.+uv.y*16.+time*5.);
        col += hot*vec3(.11,.19,.038)*(1.+4.*ember);
        // Moving ash casts broken shadows across the far side of the fountain.
        // Light from each pressure release travels up through the column.
        vec2 vent = (uv-vec2(.616,.597))*vec2(2.4,1.);
        float h = vent.y;
        if (h>-.025 && abs(vent.x)<.395) {
          float phase = mod(time+.92,8.7);
          vec3 q = vec3(vent*vec2(.29,.215),.016*time);
          q.y -= .033*time;
          float a = texture(ash,q).r;
          float b = texture(ash,q.yzx*2.15+.018*a).r;
          float c = texture(ash,q.zxy*6.43+.014*b).r;
          float cloud = smoothstep(.23,.77,.53*a+.29*b+.18*c);
          float mask = smoothstep(-.024,.024,h) * (1.-smoothstep(.085+.12*h,.24+.35*h,abs(vent.x)));
          float distance = abs(h+.075*(cloud-.5)-phase*.193);
          float wave = smoothstep(0.,.11,phase)*exp(-79.*distance*distance-.51*phase);
          float heat = mask*(.51+.7*cloud+wave*1.65);
          col *= 1.+mask*(.46-.91*cloud-.37*smoothstep(.02,.16,h));
          col += heat*vec3(.47,.066,.005)*(.23+.77*cloud)*(.39+1.85*wave);
        }
        // As the cone recedes, the sky above it fills with the same ash
        // bank that rolls down the mountain behind the rider.
        float rise = projected.y - .597;
        float cover = smoothstep(.17, .39, rise) * (1.-smoothstep(.56,.75,extents.y));
        if (cover > .001) {
          vec2 bank = vec2(.54,.51) + delta * vec2(.44,.94);
          float rolling = texture(ash,vec3(delta*.35,.009*time)).r;
          bank.x += .022*cos(.082*time);
          vec3 cloud = texture2D(ceiling,fitEdges(bank)).rgb;
          col = mix(col,cloud*(.56+.51*rolling),cover);
        }
        return col;
      }
      vec3 grade(vec3 col) {
        float luma = dot(col,vec3(.21,.72,.07));
        if (mood == 1) return mix(col,vec3(luma),.74)*vec3(.42,.77,1.22);
        if (mood == 2) return col*vec3(1.33,1.13,.91) + luma*vec3(.12,.046,.006);
        if (mood == 3) return mix(col,vec3(luma),.28)*vec3(1.27,.55,.49);
        return mix(col,vec3(luma),.78)*vec3(.42,.31,.73);
      }
      void main() {
        vec2 angles = vec2(uphill ? atan(-ray.x,ray.z) : atan(ray.x,-ray.z), atan(ray.y,length(ray.xz)));
        vec3 col;
        if (uphill) {
          col = caldera(angles);
          if (mood != 0) {
            float fire = smoothstep(.04,.32,col.r-col.b);
            col = mix(col,grade(col),.62*(1.-fire));
          }
        } else {
          vec2 uv = fitEdges(vec2(.50,.60) + (angles - eye) / extents);
          col = texture2D(valley, uv).rgb;
          if (mood == 4 && uv.y > .7) {
            // Travelling bands of light illuminate the folds of the aurora.
            float rays = texture(ash,vec3(8.*uv.x-.31*uv.y, .021*time, .14*uv.y)).r;
            float curtain = sin(uv.x*29.+time*.68+rays*.6);
            float green = smoothstep(.02,.31,col.g-col.r);
            col += green*col*(.24*curtain+.72*(rays-.5));
          }
          float mist = smoothstep(.16,.29,-angles.y);
          col = mix(col, mood == 0 ? vec3(.291,.381,.513) : haze, .85*mist);
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled = false
  sky.renderOrder = 100
  scene.add(sky)
  return {
    update({ camera, rider, t, lookBack }) {
      sky.quaternion.copy(camera.quaternion)
      uniforms.uphill.value = lookBack
      uniforms.valley.value = valleys[route.mood]
      uniforms.mood.value = route.mood
      uniforms.time.value = t
      if (lookBack) {
        const dx = SUMMIT.x - camera.position.x
        const dy = SUMMIT.y - camera.position.y
        const dz = SUMMIT.z - camera.position.z
        const scale = Math.pow(SUMMIT.z / dz, .72)
        uniforms.extents.value.set(1.80 * scale, .75 * scale)
        uniforms.eye.value.set(Math.atan2(-dx,dz), Math.atan2(dy,Math.hypot(dx,dz)))
      } else {
        const descent = rider.s / LENGTH
        const scale = 1 + .18 * descent
        uniforms.extents.value.set(2.04 * scale, .84 * scale)
        const tilt = route.mood === 2 ? .043 : route.mood === 1 ? .022 : 0
        const pan = route.level <= 5 ? 0 : ((route.seed >>> 24) / 255 - .5) * .23
        uniforms.eye.value.set(pan - rider.x / 2400, tilt - .02 * descent)
      }
    }
  }
}
