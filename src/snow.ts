import * as THREE from 'three'
import { SUN } from './light.ts'
import { snowTextures } from './snowtexture.ts'
import { createTrack, TRACK_ROWS, TRACK_STEP } from './track.ts'

const surface = `
  uniform sampler2D drifts, track;
  uniform float trackHead;
  uniform vec3 sunward;
  varying vec2 vGround;

  // How a relief texture tips the surface along x and z. Undoes the turn of its coordinates.
  vec2 tilt(vec2 p, mat2 turn, float tile) {
    vec3 n = texture2D(drifts, turn * p / tile).xyz * 2. - 1.;
    return n.xy / n.z * turn;
  }

  // The groove the board cut. Gives its tilt along x and z, then how deep inside it this spot lies.
  vec3 groove(vec2 p) {
    float s = -p.y, behind = trackHead - s;
    if (s < 0. || behind < 0. || behind > ${(TRACK_ROWS - 8) * TRACK_STEP}.) return vec3(0.);
    float at = s / ${TRACK_STEP};
    int row = int(at);
    vec4 near = texelFetch(track, ivec2(0, row % ${TRACK_ROWS}), 0);
    vec4 next = texelFetch(track, ivec2(0, (row + 1) % ${TRACK_ROWS}), 0);
    vec4 cut = mix(near, next, fract(at));
    float bend = (next.x - near.x) / ${TRACK_STEP};
    float across = (p.x - cut.x) / sqrt(1. + bend * bend);
    float width = max(cut.y, .1), a = abs(across) / width;
    if (a > 2.4) return vec3(0.);
    float depth = cut.z * (1. - smoothstep(.5, 2., length(fwidth(p)) / width));
    float wall = clamp((a - .3) / .7, 0., 1.);
    // A carving edge piles the snow up on the outside of the turn.
    float rim = (a - 1.3) / .3, pile = 1. - .8 * cut.w * sign(across);
    float slope = depth * sign(across) * (3.4 * wall * (1. - wall) - .75 * pile * rim * exp(-rim * rim));
    return vec3(vec2(-1., -bend) * slope / sqrt(1. + bend * bend), depth * (1. - smoothstep(.4, 1., a)));
  }

  uint scramble(uint n) {
    n = (n ^ (n >> 16)) * 0x85ebca6bu;
    n = (n ^ (n >> 13)) * 0xc2b2ae35u;
    return n ^ (n >> 16);
  }
  float random(inout uint seed) {
    seed = scramble(seed + 0x9e3779b9u);
    return float(seed >> 8) / 16777216.;
  }

  // One crystal per square of the ground. It flashes when one of its faces mirrors the sun into the lens.
  // Its place and faces come from the number of its square, so it twinkles without sliding.
  float crystal(vec2 p, ivec2 origin, int level, mat2 toScreen, vec3 up, vec3 halfway) {
    float size = exp2(float(level)) / 256.;
    vec2 cell = floor(p / size);
    ivec2 id = ivec2(cell) + (origin >> level);
    uint seed = scramble(uint(id.x) * 0x9e3779b1u ^ scramble(uint(id.y) + uint(level) * 0x85ebca77u));
    vec2 place = (cell + .2 + .6 * vec2(random(seed), random(seed))) * size;
    vec2 pixels = toScreen * (place - p);
    float disc = exp(-.9 * dot(pixels, pixels));
    if (disc < .01) return 0.;
    float aligned = 0.;
    for (int i = 0; i < 4; i++) {
      float turn = 6.2832 * random(seed), y = random(seed) * 2. - 1.;
      vec2 side = sqrt(1. - y * y) * vec2(cos(turn), sin(turn));
      aligned = max(aligned, dot(normalize(up * 1.35 + vec3(side.x, y, side.y)), halfway));
    }
    float luck = random(seed);
    return disc * smoothstep(.988, 1., aligned) * (.25 + .9 * luck + 3. * pow(luck, 8.));
  }

  // Squares grow with distance to keep the sparkle equally dense on the screen. Blend between two sizes.
  float glints(vec2 p, ivec2 origin, vec3 up, vec3 halfway) {
    mat2 toGround = mat2(dFdx(p), dFdy(p));
    float area = abs(determinant(toGround));
    if (area < 1e-10) return 0.;
    float level = clamp(log2(2560. * sqrt(area)), 0., 7.);
    mat2 toScreen = inverse(toGround);
    return mix(crystal(p, origin, int(level), toScreen, up, halfway),
      crystal(p, origin, int(level) + 1, toScreen, up, halfway), fract(level));
  }
`

// Snow lit by a low sun, with blue skylight in the shade, soft drifts, the board's track and glints.
// The drifts only change the light. heightAt stays the one surface that everything rides on.
// The drift shape, forward scattering and crystal faces follow the snow lab in
// https://github.com/dxu/wobble-fx (MIT).
export function createSnowMaterial(track: ReturnType<typeof createTrack>, ashZ: THREE.IUniform<number>) {
  const { color, normal, drifts } = snowTextures()
  const material = new THREE.MeshPhongMaterial({
    map: color, normalMap: normal, vertexColors: true,
    specular: 0x474852, shininess: 42,
  })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      ashZ, drifts: { value: drifts }, track: { value: track.texture }, trackHead: track.head, sunward: { value: SUN },
    })
    // Measure the ground from a spot near the camera. Absolute metres are too coarse for crystals.
    const origin = 'vec2 origin = floor(cameraPosition.xz / 8.) * 8.;'
    shader.vertexShader = 'uniform float ashZ;\nvarying vec2 vGround;\n' + shader.vertexShader
      .replace('#include <color_vertex>', `
        #include <color_vertex>
        float shadow = smoothstep(-18., -1., position.z - ashZ + 1.8*sin(position.x*.53));
        vColor.rgb *= mix(vec3(1.), vec3(.16,.18,.23), shadow);
        ${origin}
        vGround = position.xz - origin;
      `)
    shader.fragmentShader = surface + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        ${origin}
        vec2 ground = vGround + origin;
        vec3 smoothUp = inverseTransformDirection(normalize(vNormal), viewMatrix);
        vec3 cut = groove(ground);
        vec2 tip = tilt(ground, mat2(.93, -.37, .37, .93), 42.) + .68 * tilt(ground, mat2(.98, .17, -.17, .98), 15.);
        vec3 up = normalize(smoothUp + vec3(tip.x + cut.x, 0., tip.y + cut.y));

        // Turn only the sunlight with the relief. The orange glow from behind would paint red stripes.
        float relief = min(2., max(0., dot(up, sunward)) / max(.15, dot(smoothUp, sunward)));
        vec3 view = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
        float against = pow(max(0., -dot(view, sunward)), 4.);
        vec3 sunlight = reflectedLight.directDiffuse * relief * (1.1 + .7 * against);
        vec3 skylight = reflectedLight.indirectDiffuse * vec3(.42, .57, .84);
        outgoingLight = (sunlight + skylight) * (1. - .28 * cut.z) + reflectedLight.directSpecular;

        vec3 sun = directionalLights[0].color;
        float open = smoothstep(.1, .3, dot(reflectedLight.directDiffuse, vec3(1.)) / dot(sun, vec3(1.)));
        outgoingLight += sun * diffuseColor.g * open * 1.1
          * glints(vGround, ivec2(origin) * 256, up, normalize(sunward + view));
        #include <opaque_fragment>
      `)
  }
  return material
}
