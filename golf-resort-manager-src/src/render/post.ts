// Rendu stylisé « maquette » : la scène est rendue dans une image intermédiaire, puis une passe plein écran ajoute
// un contour encré autour des objets (détecté sur la profondeur), un léger flou de maquette en haut et en bas de
// l'écran, un étalonnage des couleurs et un vignettage doux.
import * as THREE from 'three';

export interface StyleParams {
  /** seuil de détection des contours, en mètres de profondeur */
  edge: number;
  /** force du flou de maquette, 0 à 1 */
  tilt: number;
  /** force de l'encre, 0 à 1 */
  ink: number;
}

export class StylePass {
  private rt: THREE.WebGLRenderTarget;
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();

  /** la passe exige des images intermédiaires en virgule flottante (HDR) multi-échantillonnées */
  static supported(r: THREE.WebGLRenderer) {
    return r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');
  }

  constructor() {
    const depth = new THREE.DepthTexture(1, 1);
    depth.type = THREE.UnsignedIntType;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth, depthBuffer: true });
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: depth },
        uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 1 }, uFar: { value: 1000 },
        uEdge: { value: 1 }, uTilt: { value: 0 }, uInk: { value: 0.8 }, uPx: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uEdge; uniform float uTilt; uniform float uInk; uniform float uPx;
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - z * (uFar - uNear)); }
void main(){
  vec2 px = 1.0 / uRes;
  // flou de maquette : nul au centre, croissant vers le haut et le bas de l'image
  float w = smoothstep(0.3, 1.0, abs(vUv.y - 0.5) * 2.0) * uTilt;
  vec3 col = texture2D(tColor, vUv).rgb;
  if (w > 0.01) {
    float r = w * 3.2 * uPx;
    vec3 acc = col * 2.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398 + 0.39;
      acc += texture2D(tColor, vUv + vec2(cos(a), sin(a)) * px * r).rgb;
    }
    col = acc / 10.0;
  }
  // contours : la dérivée seconde de la profondeur est nulle sur une surface plane et forte au bord d'un objet ;
  // seul le côté le plus proche est encré, pour un trait fin et net
  vec2 o = px * uPx;
  float c = lin(vUv);
  float lap = lin(vUv - vec2(o.x, 0.0)) + lin(vUv + vec2(o.x, 0.0)) + lin(vUv - vec2(0.0, o.y)) + lin(vUv + vec2(0.0, o.y)) - 4.0 * c;
  float e = smoothstep(uEdge, uEdge * 2.5, lap) * uInk * (1.0 - w * 0.7);
  col = mix(col, col * vec3(0.30, 0.34, 0.36), e);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  // étalonnage « maquette » : verts tirés vers l'émeraude (moins jaunes), ombres légèrement bleutées,
  // hautes lumières un peu chaudes, vignettage doux
  vec3 g = gl_FragColor.rgb;
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  float gn = clamp((g.g - max(g.r, g.b)) * 4.0, 0.0, 1.0);
  g = mix(g, g * vec3(0.84, 0.97, 1.05), gn * 0.85);
  g = mix(g, g * vec3(0.9, 0.97, 1.07), (1.0 - smoothstep(0.12, 0.5, l)) * 0.7);
  g *= mix(vec3(1.0), vec3(1.04, 1.0, 0.95), smoothstep(0.55, 0.95, l));
  gl_FragColor.rgb = mix(vec3(dot(g, vec3(0.2126, 0.7152, 0.0722))), g, 1.04);
  vec2 v = vUv - 0.5;
  gl_FragColor.rgb *= 1.0 - 0.22 * pow(clamp(length(v) * 1.35, 0.0, 1.0), 2.6);
  #include <colorspace_fragment>
}`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** vérifie que l'appareil sait vraiment rendre dans l'image intermédiaire (sinon on revient au rendu direct) */
  works(r: THREE.WebGLRenderer) {
    try {
      this.rt.setSize(4, 4);
      r.setRenderTarget(this.rt);
      const gl = r.getContext();
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      r.setRenderTarget(null);
      return ok;
    } catch { r.setRenderTarget(null); return false; }
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, p: StyleParams) {
    r.getDrawingBufferSize(this.size);
    const w = Math.max(1, this.size.x), h = Math.max(1, this.size.y);
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const u = this.mat.uniforms;
    u.uRes.value.set(w, h);
    u.uNear.value = cam.near; u.uFar.value = cam.far;
    u.uEdge.value = p.edge; u.uTilt.value = p.tilt; u.uInk.value = p.ink;
    u.uPx.value = Math.max(1, r.getPixelRatio() / 1.5);
    r.setRenderTarget(this.rt);
    r.render(scene, cam);
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }

  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
