import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { NOISE, WORLD_FX } from './cinematic';

/**
 * Real reflections in streets and water. It reuses the depth and normals the contact-shadow pass has already drawn, and
 * only does work for flat ground pixels, so towers, neon and headlights mirror in the road for very little extra time.
 */
export class StreetReflections extends Pass {
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  /** Depth of the finished picture. The contact-shadow depth leaves out people, leaves and far-off things, so it cannot tell who is standing in front. */
  private seen = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  private copy = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tDepth: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D tDepth; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tDepth, vUv).x, 0., 0., 1.); }',
  }));
  constructor(private ao: GTAOPass, private camera: THREE.PerspectiveCamera) {
    super();
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null }, tScene: { value: null }, tNormal: { value: null },
        uProj: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() },
        uCam: { value: new THREE.Vector3() }, uTime: WORLD_FX.uTime, uDamp: WORLD_FX.uDamp, uWet: WORLD_FX.uWet, uNight: WORLD_FX.uNight,
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D tDiffuse, tDepth, tScene, tNormal; uniform mat4 uProj, uView, uInvProj, uInvView; uniform vec3 uCam; uniform float uTime, uDamp, uWet, uNight; varying vec2 vUv;
        ${NOISE}
        vec3 worldAt(vec2 uv, float d){ vec4 v = uInvProj * vec4(vec3(uv, d) * 2. - 1., 1.); return (uInvView * vec4(v.xyz / v.w, 1.)).xyz; }
        float viewZ(vec2 uv, float d){ vec4 v = uInvProj * vec4(vec3(uv, d) * 2. - 1., 1.); return -v.z / v.w; }
        void main(){
          vec4 base = texture2D(tDiffuse, vUv); gl_FragColor = base;
          float d = texture2D(tDepth, vUv).x;
          if (d >= .99999) return;
          vec3 p = worldAt(vUv, d);
          bool water = p.z > 176.4 && p.y < .12;
          if (p.y > .42 || p.y < -.2 || p.z < -1955. || p.x > 1990.) return;
          float dist = distance(p, uCam);
          if (dist > (water ? 1400. : 240.)) return;
          vec3 n = normalize((uInvView * vec4(texture2D(tNormal, vUv).xyz * 2. - 1., 0.)).xyz);
          if (n.y < .96) return;
          // Somebody or something stands between us and this bit of ground: leave them alone
          if (viewZ(vUv, d) - viewZ(vUv, texture2D(tScene, vUv).x) > .04 + dist * .012) return;
          float gloss;
          vec2 rip;
          if (water) {
            rip = (vec2(cfN(p.xz * .7 + uTime * vec2(.5, .35)), cfN(p.zx * .8 - uTime * vec2(.42, .3))) - .5) * .11 + (vec2(cfN(p.xz * 2.6 - uTime), cfN(p.zx * 2.3 + uTime)) - .5) * .07;
            gloss = .85;
          } else {
            // Not grass or sand: only grey ground shines
            float hi = max(base.r, max(base.g, base.b)); float green = base.g - max(base.r, base.b);
            float park = step(-228., p.x) * step(p.x, -60.) * step(89., p.z); float beach = step(250., p.x) * step(p.x, 396.) * step(88., p.z);
            float puddle = smoothstep(.5 - uWet * .22, .72 - uWet * .2, cfN(p.xz * .16) * .65 + cfN(p.xz * .55 + 9.) * .35);
            float road = smoothstep(.16, .1, p.y);
            gloss = mix(.18, .38, road) * uDamp + puddle * mix(.14, .56, road) * uDamp;
            gloss = min(gloss + uWet * .34, .96) * (1. - park) * (1. - beach) * (1. - smoothstep(.0, .06 * hi + .004, green));
            gloss *= 1. - smoothstep(160., 250., dist);
            rip = (vec2(cfN(p.xz * 9.), cfN(p.zx * 9. + 4.)) - .5) * mix(.02, .005, puddle);
          }
          if (gloss < .02) return;
          vec3 V = normalize(p - uCam);
          vec3 N = normalize(vec3(rip.x, 1., rip.y));
          vec3 R = reflect(V, N); R.y = max(R.y, .004);
          float fres = mix(water ? .06 : .12, 1., pow(1. - clamp(-V.y, 0., 1.), water ? 4. : 2.8));
          if (fres * gloss < .018) return; // looking straight down at dry ground: nothing worth drawing
          float jit = cfH(gl_FragCoord.xy + fract(uTime) * 61.);
          float st = .26 + dist * .02, t = st * (.4 + jit * .9), hit = 0.; vec2 huv = vec2(0.); float prev = 0.;
          for (int i = 0; i < 20; i++) {
            vec3 q = p + R * t; vec4 c = uProj * uView * vec4(q, 1.);
            if (c.w <= 0.) break;
            vec2 uv = c.xy / c.w * .5 + .5;
            if (uv.x < 0. || uv.x > 1. || uv.y > 1. || uv.y < 0.) break;
            float sd = texture2D(tScene, uv).x;
            float gap = c.w - viewZ(uv, sd);
            if (sd < .99999 && gap > 0. && gap < st * 1.8 + t * .1) {
              float a = prev, b = t;
              for (int k = 0; k < 4; k++) { float m = (a + b) * .5; vec4 c2 = uProj * uView * vec4(p + R * m, 1.); vec2 u2 = c2.xy / c2.w * .5 + .5; if (c2.w > viewZ(u2, texture2D(tScene, u2).x)) { b = m; uv = u2; } else a = m; }
              huv = uv; hit = 1.; break;
            }
            prev = t; st *= 1.25; t += st;
          }
          vec3 refl = vec3(0.);
          if (hit > .5) {
            // Rough ground smears a reflection downwards, the way neon runs in wet asphalt
            float sm = (water ? .004 : .0038) + min(t, 60.) * (water ? .00018 : .00018), w = 0.;
            for (int i = -2; i <= 2; i++) { vec2 o = vec2(float(i) * .12, float(i) + jit - .5) * sm; float k = 1. - abs(float(i)) * .22; refl += min(texture2D(tDiffuse, clamp(huv + o, .001, .999)).rgb, vec3(5.5)) * k; w += k; }
            refl /= w;
            vec2 e = smoothstep(vec2(0.), vec2(.09, .06), huv) * smoothstep(vec2(0.), vec2(.09, .06), 1. - huv);
            hit = e.x * e.y;
          }
          float f = fres * gloss * hit;
          // Bright things (neon, lamps, sky-lit glass) always show; dark ones darken the sheen a little
          gl_FragColor = vec4(mix(base.rgb, refl, f * .78) + refl * f * (.32 + uNight * .68), base.a);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.mat.uniforms.tScene.value = this.seen.texture;
    this.quad = new FullScreenQuad(this.mat);
  }

  /** Call straight after the scene is drawn: the passes in between reuse that buffer, so the depth has to be kept now. */
  keepDepth(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget): void {
    const { width, height } = (this.ao as unknown as { normalRenderTarget: THREE.WebGLRenderTarget }).normalRenderTarget;
    if (this.seen.width !== width || this.seen.height !== height) this.seen.setSize(width, height);
    (this.copy.material as THREE.ShaderMaterial).uniforms.tDepth.value = from.depthTexture;
    renderer.setRenderTarget(this.seen);
    this.copy.render(renderer);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const u = this.mat.uniforms, c = this.camera;
    const g = this.ao as unknown as { normalRenderTarget: THREE.WebGLRenderTarget };
    u.tDiffuse.value = readBuffer.texture;
    u.tNormal.value = g.normalRenderTarget.texture;
    u.tDepth.value = g.normalRenderTarget.depthTexture;
    u.uProj.value.copy(c.projectionMatrix); u.uInvProj.value.copy(c.projectionMatrixInverse);
    u.uView.value.copy(c.matrixWorldInverse); u.uInvView.value.copy(c.matrixWorld);
    u.uCam.value.setFromMatrixPosition(c.matrixWorld);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void { this.mat.dispose(); this.quad.dispose(); this.copy.material.dispose(); this.copy.dispose(); this.seen.dispose(); }
}
