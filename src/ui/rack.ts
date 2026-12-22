// The clothes rail behind every headline. Raw WebGL2: a rail of denim that sways, slides along when you move on,
// and takes the colour of the answer. No library, because this has to open fast on a shop's phone.
const VERT = `#version 300 es
in vec2 corner; in vec4 box; in vec4 look;
uniform vec2 size; uniform float rail;
out vec2 uv; out vec2 px; flat out vec4 vLook; flat out vec2 vBox;
void main() {
  float t = corner.y;
  float h = box.z;
  float bend = look.z * pow(t, 1.6) * h * .35;
  vec2 p = vec2(box.x + corner.x * box.y * .5 * (1. + t * .22) + bend, rail - 9. + t * h);
  uv = corner; px = vec2(corner.x * box.y * .5, t * h); vLook = look; vBox = vec2(box.y, h);
  gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., box.w, 1.);
}`
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; in vec2 px; flat in vec4 vLook; flat in vec2 vBox;
uniform vec3 dye; out vec4 color;
float hash(float n) { return fract(sin(n * 91.7) * 4375.5); }
void main() {
  float seed = vLook.x, shade = vLook.y, wet = vLook.w;
  float w = vBox.x * .5, x = px.x, y = px.y;
  // hook over the rail, then a sloping shoulder
  float shoulder = 25. + pow(abs(x) / w, 1.15) * 34.;
  // an open collar shows the dark inside and the hanger's bar
  float collar = length(vec2(x * .62, y - 25.));
  if (y < shoulder) {
    float hook = min(abs(length(vec2(x, y - 9.)) - 7.5), y > 9. ? abs(x + 0.) + (y < 15. ? 9. : 0.) : 9.);
    if (hook > 1.3) discard;
    color = vec4(vec3(.78, .82, .9) * (.7 + .5 * smoothstep(1.3, -1., x)), 1.);
    return;
  }
  if (collar < 9.) { color = vec4(mix(vec3(.03, .05, .13), dye * .25, wet * .7) + .5 * smoothstep(1.6, .4, abs(y - 28.)) , 1.); return; }
  float depth = clamp((y - shoulder) / 260., 0., 1.);
  float a = seed * 40.;
  float fold = sin(uv.x * (4. + seed * 3.) + a + y * .006) * .55 + sin(uv.x * (9. + seed * 5.) - a + y * .011) * .3 * depth;
  float slope = cos(uv.x * (4. + seed * 3.) + a + y * .006) * .8 + cos(uv.x * (9. + seed * 5.) - a + y * .011) * .55 * depth;
  float light = .74 + .34 * slope + .16 * fold - .3 * pow(abs(uv.x), 5.) - .22 * smoothstep(.55, 1., uv.x);
  light *= 1. + .4 * smoothstep(2.4, .6, abs(collar - 10.5)) ;
  light *= mix(.72, 1.06, smoothstep(0., 90., y - shoulder + 24.));
  vec3 deep = vec3(.05, .085, .24), mid = vec3(.13, .23, .56), pale = vec3(.36, .5, .84);
  vec3 cloth = shade < .5 ? mix(deep, mid, shade * 2.) : mix(mid, pale, (shade - .5) * 2.);
  cloth = mix(cloth, dye * (.66 + shade * .5), wet);
  float twill = sin((gl_FragCoord.x + gl_FragCoord.y * 1.0) * 1.25) * .5 + .5;
  cloth *= .93 + twill * .1 + (hash(floor(gl_FragCoord.y * .5) + seed) - .5) * .05;
  // two rows of thread down the side seam
  float seam = abs(x - w * (.3 - seed * .7));
  float stitch = step(abs(seam - 3.), .7) * step(.35, fract(y / 7. + step(seam, 3.) * .5));
  cloth = mix(cloth, mix(vec3(.93, .6, .34), dye * 1.25, wet * .6), stitch * .85 * step(.35, seed));
  cloth *= 1. - .35 * smoothstep(2.4, .4, seam) * step(.35, seed);
  // Pale cloth carries dark words, so its folds stay shallow
  color = vec4(cloth * mix(light, .62 + light * .42, wet * step(.5, dye.g)), 1.);
}`
const RAIL = `#version 300 es
in vec2 corner; uniform vec2 size; uniform float rail; out float v; out float u;
void main() { v = corner.y; u = corner.x; float y = rail - 5. + corner.y * 10.; gl_Position = vec4(corner.x, 1. - y / size.y * 2., 0., 1.); }`
const RAIL_FRAG = `#version 300 es
precision highp float; in float v; in float u; out vec4 color;
void main() { float s = smoothstep(.0, .28, v) * smoothstep(1., .35, v); float glint = pow(max(0., 1. - abs(v - .3) * 5.), 2.);
  color = vec4(mix(vec3(.1, .12, .2), vec3(.74, .79, .9), s) + glint * (.35 + .2 * sin(u * 9.)), 1.); }`

export type Mood = "plain" | "match" | "unknown" | "outside"
const DYE: Record<Mood, [number, number, number]> = { plain: [0, 0, 0], match: [0.93, 0.19, 0.1], unknown: [1, 0.7, 0.05], outside: [0.72, 0.78, 0.9] }
type Garment = { x: number; w: number; h: number; seed: number; shade: number; sway: number; speed: number }

export function hangRack(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, powerPreference: "low-power" })
  if (!gl) return null
  const program = (vs: string, fs: string) => {
    const p = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, source)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader")
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, "corner")
    gl.bindAttribLocation(p, 1, "box")
    gl.bindAttribLocation(p, 2, "look")
    gl.linkProgram(p)
    return p
  }
  const cloth = program(VERT, FRAG)
  const bar = program(RAIL, RAIL_FRAG)
  const at = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n)
  const u = { size: at(cloth, "size"), rail: at(cloth, "rail"), dye: at(cloth, "dye"), barSize: at(bar, "size"), barRail: at(bar, "rail") }

  const strip: number[] = []
  for (let i = 0; i <= 14; i++) strip.push(-1, i / 14, 1, i / 14)
  const mesh = gl.createVertexArray()
  gl.bindVertexArray(mesh)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const instances = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, instances)
  for (const [i, offset] of [[1, 0], [2, 16]]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, offset)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0)

  let garments: Garment[] = []
  let [width, height, span, rail] = [0, 0, 0, 44]
  let [slide, target, last, clock, calm] = [0, 0, 0, 0, 0]
  let mood: Mood = "plain"
  let wet = 0
  let pointer = { x: -999, v: 0 }
  const still = matchMedia("(prefers-reduced-motion: reduce)")
  const random = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }

  function size() {
    const r = canvas.getBoundingClientRect()
    if (!r.width || (r.width === width && r.height === height)) return
    const wider = r.width !== width
    ;[width, height] = [r.width, r.height]
    const dpr = Math.min(devicePixelRatio, 2)
    canvas.width = width * dpr
    canvas.height = height * dpr
    gl!.viewport(0, 0, canvas.width, canvas.height)
    rail = height < 230 ? 22 : 40
    if (!wider) return
    garments = []
    let x = 0
    // Always the tallest it can be, so shrinking the band only crops the cloth
    for (let i = 0; x < width + 160; i++) {
      const w = 62 + random(i) * 44
      garments.push({ x, w, h: 470 + random(i + 50) * 60, seed: random(i + 99), shade: random(i + 200), sway: 0, speed: 0 })
      x += w * 0.6
    }
    span = x
  }

  function draw(now: number) {
    frame = requestAnimationFrame(draw)
    const step = Math.min(0.05, (now - last) / 1000 || 0.016)
    if (calm > 1.5 && now - last < 40) return
    last = now
    clock += step
    size()
    const before = slide
    slide += (target - slide) * (1 - Math.exp(-step * 3.4))
    const pull = (slide - before) / step / 900
    wet += ((mood === "plain" ? 0 : 1) - wet) * (1 - Math.exp(-step * (mood === "plain" ? 4 : 1.5)))
    pointer.v *= Math.exp(-step * 6)
    let energy = Math.abs(pull) + Math.abs(pointer.v)
    const data = new Float32Array(garments.length * 8)
    garments.forEach((g, i) => {
      const x = ((((g.x - slide) % span) + span) % span) - 80
      if (!still.matches) {
        const near = Math.exp(-(((x - pointer.x) / 70) ** 2))
        const draft = Math.sin(clock * 0.7 - x * 0.006) * 0.05 + Math.sin(clock * 1.9 + g.seed * 9) * 0.012
        const push = draft * 14 + near * pointer.v * 26 - pull * 30
        g.speed += (push - 16 * g.sway - 2.3 * g.speed) * step
        g.sway += g.speed * step
        energy += Math.abs(g.speed) * 0.02
      }
      const reach = Math.max(0, Math.min(1, wet * 2.2 - Math.abs(x - width / 2) / width * 1.9))
      data.set([x, g.w, g.h, ((i * 7) % 20) / 24 - 0.4, g.seed, g.shade, Math.max(-0.5, Math.min(0.5, g.sway)), reach], i * 8)
    })
    calm = energy < 0.35 && (wet < 0.01 || wet > 0.99) ? calm + step : 0
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT)
    gl!.useProgram(bar)
    gl!.uniform2f(u.barSize, width, height)
    gl!.uniform1f(u.barRail, rail)
    gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, strip.length / 2, 1)
    gl!.useProgram(cloth)
    gl!.uniform2f(u.size, width, height)
    gl!.uniform1f(u.rail, rail)
    if (mood !== "plain") gl!.uniform3fv(u.dye, DYE[mood])
    gl!.bufferData(gl!.ARRAY_BUFFER, data, gl!.DYNAMIC_DRAW)
    gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, strip.length / 2, garments.length)
  }
  let frame = 0
  const start = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(draw) }
  const stop = () => { cancelAnimationFrame(frame); frame = 0 }
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()))
  new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(canvas)
  addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect()
    if (e.clientY > r.bottom) return
    pointer = { x: e.clientX, v: Math.max(-1.4, Math.min(1.4, pointer.v + e.movementX * 0.03)) }
  }, { passive: true })
  canvas.addEventListener("webglcontextlost", stop)

  return {
    /** Move along the rail. */
    along(by: number) { target += by; if (still.matches) slide = target; calm = 0 },
    dye(m: Mood) { mood = m; wet = 0; calm = 0 },
  }
}
