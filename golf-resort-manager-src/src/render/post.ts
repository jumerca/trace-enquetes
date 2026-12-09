// Rendu stylisé « dessin animé » : la scène est rendue dans une image intermédiaire, puis une passe plein écran
// ajoute un contour encré autour des objets et une occlusion ambiante (ombre douce dans les recoins et au pied des
// objets), toutes deux déduites de la profondeur, puis un étalonnage aux couleurs vives. Aucun flou : l'image reste
// nette.
import * as THREE from 'three';

export interface StyleParams {
  /** seuil de détection des contours, en mètres de profondeur */
  edge: number;
  /** force de l'occlusion ambiante, 0 à 1 */
  ao: number;
  /** taille d'un pixel au sol au niveau de la cible, en mètres */
  mpp: number;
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
        uEdge: { value: 1 }, uAo: { value: 0 }, uAoR: { value: 8 }, uAoRange: { value: 4 }, uInk: { value: 0.8 }, uPx: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uEdge; uniform float uAo; uniform float uAoR; uniform float uAoRange; uniform float uInk; uniform float uPx;
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - z * (uFar - uNear)); }
void main(){
  vec2 px = 1.0 / uRes;
  vec3 col = texture2D(tColor, vUv).rgb;
  // contours : la dérivée seconde de la profondeur est nulle sur une surface plane et forte au bord d'un objet ;
  // seul le côté le plus proche est encré, pour un trait fin et net
  vec2 o = px * uPx;
  float c = lin(vUv);
  float lap = lin(vUv - vec2(o.x, 0.0)) + lin(vUv + vec2(o.x, 0.0)) + lin(vUv - vec2(0.0, o.y)) + lin(vUv + vec2(0.0, o.y)) - 4.0 * c;
  float e = smoothstep(uEdge, uEdge * 2.5, lap) * uInk;
  // occlusion ambiante par paires de points opposés : sur une surface plane leur profondeur moyenne égale celle du
  // centre ; dans un recoin (pied de mur, sous un avant-toit, sous un arbre) elle est plus proche, d'où l'ombre.
  // Les écarts trop grands (objet loin devant) sont ignorés pour éviter les halos.
  float occ = 0.0;
  if (uAo > 0.01 && c < uFar * 0.98) {
    for (int k = 0; k < 8; k++) {
      float a = float(k) * 0.392699 + (k >= 4 ? 0.19 : 0.0);
      float rr = k >= 4 ? uAoR : uAoR * 0.5;
      vec2 d = vec2(cos(a), sin(a)) * px * rr;
      float m = (lin(vUv + d) + lin(vUv - d)) * 0.5;
      float dz = c - m;
      occ += smoothstep(0.0, uAoRange * 0.5, dz) * (1.0 - smoothstep(uAoRange * 0.8, uAoRange * 1.2, dz));
    }
    occ = clamp(occ / 8.0 * 1.6, 0.0, 1.0) * uAo;
  }
  col *= 1.0 - occ * 0.45;
  // encre : version sombre et bleutée de la couleur de l'objet (trait de dessin animé, jamais gris neutre)
  col = mix(col, col * vec3(0.22, 0.25, 0.34), e);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  // étalonnage « dessin animé » : couleurs franches et saturées, ombres relevées et bleutées (jamais noires),
  // hautes lumières légèrement chaudes, vignettage très léger
  vec3 g = gl_FragColor.rgb;
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g = max(mix(vec3(l), g, 1.12), 0.0);
  g = mix(g, g * vec3(0.9, 0.95, 1.12) + vec3(0.012, 0.016, 0.04), (1.0 - smoothstep(0.03, 0.4, l)) * 0.7);
  g *= mix(vec3(1.0), vec3(1.03, 1.01, 0.96), smoothstep(0.5, 0.95, l));
  gl_FragColor.rgb = g;
  vec2 v = vUv - 0.5;
  gl_FragColor.rgb *= 1.0 - 0.1 * pow(clamp(length(v) * 1.35, 0.0, 1.0), 2.6);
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
    u.uEdge.value = p.edge; u.uInk.value = p.ink; u.uAo.value = p.ao;
    // rayon de l'occlusion : environ 0,9 m au sol, borné en pixels (au-delà, les objets fins laissent des « échos »)
    const ar = Math.max(2.5, Math.min(12, 0.9 / Math.max(1e-3, p.mpp)));
    u.uAoR.value = ar; u.uAoRange.value = ar * p.mpp * 1.5;
    u.uPx.value = Math.max(1, r.getPixelRatio() / 1.5);
    r.setRenderTarget(this.rt);
    r.render(scene, cam);
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }

  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
