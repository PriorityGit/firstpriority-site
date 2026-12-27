/* Brings the Carmel photos to life: a slight breeze in the trees and shrubs, moving water, a little blown sand.
   Each photo has a small "-motion.webp" map: red = leaves, green = water, blue = sand. Everything else stays still.
   Without WebGL, or with reduced motion or data saver on, the plain CSS photo stays exactly as it was. */
(() => {
  // focus: background-position. flow: which way the water runs, in photo widths. shade: the dark tint, top then bottom (as in carmel.css).
  const PHOTOS = [
    { at: "#home", name: "hero", focus: [0.5, 0.45], flow: [-0.0055, 0.0022], shade: [0.62, 0.72] },
    { at: "#try-sarah", name: "coast", focus: [0.5, 0.5], flow: [0.004, -0.005], shade: [0.5, 0.62] },
    { at: "#contact", name: "tree", focus: [0.5, 0.5], flow: [-0.004, 0.0008], shade: [0.42, 0.6] },
  ];
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData) return;

  const VERT = "attribute vec2 p;varying vec2 s;void main(){s=vec2(p.x+1.,1.-p.y)*.5;gl_Position=vec4(p,0.,1.);}";
  const FRAG = `precision highp float;
varying vec2 s;uniform sampler2D photo,map;uniform vec2 scale,shift,flow,shade;uniform float t,ratio;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 uv=s*scale+shift, q=vec2(uv.x,uv.y/ratio);              // q: even units, photo width = 1
  vec3 m=texture2D(map,uv).rgb;
  float gust=.45+.55*noise(vec2(q.x*1.6-t*.22,t*.09));         // the breeze comes and goes, left to right
  // leaves: a slow sway of whole branches, plus a small flutter
  vec2 sway=vec2(noise(q*5.-vec2(t*.5,0.))-.5,(noise(q*6.+vec2(-t*.45,9.))-.5)*.6)*.0065;
  vec2 flutter=vec2(sin(t*3.1+q.x*95.+q.y*60.),cos(t*2.6+q.x*70.-q.y*85.))*.00045;
  vec2 d=(sway+flutter)*gust*m.r;
  // water: two copies drift and cross-fade so the waves keep running without a jump, on a gentle swell
  vec2 swell=vec2(sin(t*.8+q.y*140.+q.x*18.)*.0006,sin(t*1.1+q.x*55.+q.y*90.)*.0007)*m.g;
  float a=fract(t*.13),b=fract(t*.13+.5);
  vec2 k=vec2(1.,ratio);
  vec3 c=texture2D(photo,uv+d*k).rgb;
  if(m.g>.01){
    vec3 wa=texture2D(photo,uv+(swell-flow*(a-.5)*m.g)*k).rgb,wb=texture2D(photo,uv+(swell-flow*(b-.5)*m.g)*k).rgb;
    vec3 w=mix(wa,wb,abs(a*2.-1.));
    w+=(noise(q*vec2(150.,420.)+vec2(t*.7,-t*.5))-.5)*.07;      // light on the surface
    c=mix(c,w,m.g);
  }
  // sand: faint low wisps on the gusts, with a few bright grains
  if(m.b>.01){
    vec2 r=vec2(q.x-t*.035,q.y);
    float wisp=noise(r*vec2(9.,60.)+vec2(0.,noise(r*7.)*3.))*noise(r*vec2(26.,150.)-vec2(t*.25,0.));
    wisp=smoothstep(.34,.8,wisp)*smoothstep(.55,.95,noise(vec2(q.x*2.2-t*.16,q.y*5.+t*.05))+.2);
    vec2 g=vec2(q.x-t*.06,q.y+sin(t*1.3+q.x*40.)*.0012)*vec2(170.,240.),id=floor(g);
    float grain=step(.985,hash(id))*smoothstep(.3,.05,length(fract(g)-.5))*smoothstep(.45,.8,noise(vec2(q.x*3.-t*.2,q.y*6.)));
    c=mix(c,vec3(.93,.9,.84),(wisp*.42+grain*.5)*m.b);
  }
  gl_FragColor=vec4(mix(c,vec3(14.,20.,36.)/255.,mix(shade.x,shade.y,s.y)),1.);
}`;

  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  async function start(host, o) {
    const [photo, map] = await Promise.all([load(`images/carmel/${o.name}.webp`), load(`images/carmel/${o.name}-motion.webp`)]);
    const canvas = document.createElement("canvas");
    const opts = { alpha: false, antialias: false, depth: false, powerPreference: "low-power" };
    const gl2 = canvas.getContext("webgl2", opts), gl = gl2 || canvas.getContext("webgl", opts);
    if (!gl) return;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, "p"); gl.linkProgram(prog); gl.useProgram(prog);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    [photo, map].forEach((img, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (gl2 && !i) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl2 && !i ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    });
    const at = (n) => gl.getUniformLocation(prog, n), ratio = photo.height / photo.width;
    gl.uniform1i(at("photo"), 0); gl.uniform1i(at("map"), 1);
    gl.uniform2fv(at("flow"), o.flow); gl.uniform2fv(at("shade"), o.shade); gl.uniform1f(at("ratio"), 1 / ratio);
    const uT = at("t"), uScale = at("scale"), uShift = at("shift");

    // same crop as background-size: cover
    const fit = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      const px = Math.min(devicePixelRatio || 1, 1.5, 1920 / w, 1600 / h);
      canvas.width = Math.round(w * px); canvas.height = Math.round(h * px);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const sx = Math.min(1, (w / h) * ratio), sy = Math.min(1, (h / w) / ratio);
      gl.uniform2f(uScale, sx, sy); gl.uniform2f(uShift, (1 - sx) * o.focus[0], (1 - sy) * o.focus[1]);
      draw(last);
    };
    let last = 0, seen = false, frame = 0;
    const draw = (now) => { gl.uniform1f(uT, (now / 1000) % 3600); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    // 30 frames a second is plenty for a breeze, and only while the photo is on screen
    const tick = (now) => { if (now - last > 31) { last = now; draw(now); } frame = requestAnimationFrame(tick); };
    const run = () => { cancelAnimationFrame(frame); frame = 0; if (seen && !document.hidden) frame = requestAnimationFrame(tick); };

    const box = document.createElement("div");
    box.className = "live-photo"; box.setAttribute("aria-hidden", "true");
    box.append(canvas); host.prepend(box);
    fit();
    new ResizeObserver(fit).observe(host);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(host);
    document.addEventListener("visibilitychange", run);
    canvas.addEventListener("webglcontextlost", () => { seen = false; run(); box.remove(); }); // back to the plain photo
  }

  // each photo loads only when its section is near the screen
  for (const o of PHOTOS) {
    const host = document.querySelector(o.at);
    if (!host) continue;
    new IntersectionObserver((list, io) => {
      if (!list.some((e) => e.isIntersecting)) return;
      io.disconnect();
      start(host, o).catch(() => {});
    }, { rootMargin: "400px" }).observe(host);
  }
})();
