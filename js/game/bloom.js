// Hiệu ứng Bloom nhẹ (đồ hoạ Cao/Siêu): lọc những chỗ sáng chói, làm mờ, rồi cộng ngược vào ảnh gốc.
// Tự viết bằng đúng Three.js lõi (không cần nạp thêm thư viện hậu kỳ) để giữ trang nhẹ một request.
const T = window.THREE;

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position, 1.0); }";
const THRESH_FRAG = `
  uniform sampler2D tDiffuse; uniform float threshold; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    gl_FragColor = l > threshold ? c : vec4(0.0);
  }`;
const BLUR_FRAG = `
  uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
  void main() {
    vec4 sum = texture2D(tDiffuse, vUv) * 0.227027;
    for (int i = 1; i < 5; i++) {
      float w = i == 1 ? 0.1945946 : i == 2 ? 0.1216216 : i == 3 ? 0.054054 : 0.016216;
      vec2 off = dir * float(i);
      sum += texture2D(tDiffuse, vUv + off) * w;
      sum += texture2D(tDiffuse, vUv - off) * w;
    }
    gl_FragColor = sum;
  }`;
const COMPOSITE_FRAG = `
  uniform sampler2D tScene; uniform sampler2D tBloom; uniform float strength; varying vec2 vUv;
  void main() {
    vec4 scene = texture2D(tScene, vUv), bloom = texture2D(tBloom, vUv);
    gl_FragColor = vec4(scene.rgb + bloom.rgb * strength, 1.0);
  }`;

const material = (uniforms, frag) => new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false });

export class Bloom {
  constructor(strength = 0.7, threshold = 0.8) {
    this.scene = new T.Scene();
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sceneRT = new T.WebGLRenderTarget(2, 2, { samples: 4 });   // vẽ qua bước đệm nên phải tự khử răng cưa lại (WebGL2 mới có, không có thì bỏ qua)
    this.brightRT = new T.WebGLRenderTarget(2, 2, { depthBuffer: false });
    this.blurA = new T.WebGLRenderTarget(2, 2, { depthBuffer: false });
    this.blurB = new T.WebGLRenderTarget(2, 2, { depthBuffer: false });
    this.threshMat = material({ tDiffuse: { value: null }, threshold: { value: threshold } }, THRESH_FRAG);
    this.blurMat = material({ tDiffuse: { value: null }, dir: { value: new T.Vector2() } }, BLUR_FRAG);
    this.compositeMat = material({ tScene: { value: null }, tBloom: { value: null }, strength: { value: strength } }, COMPOSITE_FRAG);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.threshMat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  setSize(w, h) {
    const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    this.sceneRT.setSize(w, h);
    this.brightRT.setSize(bw, bh);
    this.blurA.setSize(bw, bh);
    this.blurB.setSize(bw, bh);
  }

  _pass(renderer, material, target) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.cam);
  }

  /** Vẽ `scene`/`camera` thật vào màn hình, cộng thêm quầng sáng ở chỗ chói. */
  render(renderer, scene, camera) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, camera);

    this.threshMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this._pass(renderer, this.threshMat, this.brightRT);

    this.blurMat.uniforms.tDiffuse.value = this.brightRT.texture;
    this.blurMat.uniforms.dir.value.set(1 / this.brightRT.width, 0);
    this._pass(renderer, this.blurMat, this.blurA);
    this.blurMat.uniforms.tDiffuse.value = this.blurA.texture;
    this.blurMat.uniforms.dir.value.set(0, 1 / this.brightRT.height);
    this._pass(renderer, this.blurMat, this.blurB);

    this.compositeMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tBloom.value = this.blurB.texture;
    renderer.setRenderTarget(prev);
    this._pass(renderer, this.compositeMat, prev);
  }

  dispose() {
    for (const rt of [this.sceneRT, this.brightRT, this.blurA, this.blurB]) rt.dispose();
    for (const m of [this.threshMat, this.blurMat, this.compositeMat]) m.dispose();
    this.quad.geometry.dispose();
  }
}
