"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/*
 * Ferrofluid: a glossy black sea with slow swells and magnetic spikes; the pointer raises a crown.
 * Our own small WebGL shader (the look is inspired by the React Bits background of the same name).
 * Decoration only: low resolution, 30 fps, paused off screen and in hidden tabs, one still frame with
 * reduced motion, and nothing at all without WebGL (the page background stays).
 */
const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform vec2 uPointer; uniform float uPress; uniform float uLight;
vec2 hash(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
float swell(vec2 p){
  float t=uTime*.16;
  p+=.55*vec2(sin(p.y*1.3+t),cos(p.x*1.1-t*.8));
  p+=.3*vec2(sin(p.y*2.3-t*1.4),cos(p.x*2.1+t));
  return .5+.25*sin(p.x*1.4+t)+.25*sin(p.y*1.7-t*1.2+p.x*.6);
}
float spikes(vec2 p){
  vec2 i=floor(p),f=fract(p);float d=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));vec2 o=.5+.28*sin(uTime*.25+6.283*hash(i+g));
    vec2 q=g+o-f;d+=exp(-dot(q,q)*9.);
  }
  return d;
}
float height(vec2 p){
  float s=swell(p);
  float m=uPress*exp(-dot(p-uPointer,p-uPointer)*2.6);
  float crown=clamp(smoothstep(.56,.98,s)*.8+m,0.,1.2);
  return s*.95+crown*spikes(p*4.2)*.26+m*.12;
}
void main(){
  vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y*1.25;
  float e=.012,h=height(p);
  vec3 n=normalize(vec3(h-height(p+vec2(e,0.)),h-height(p+vec2(0.,e)),e*1.15));
  vec3 r=reflect(vec3(0.,0.,-1.),n);
  float key=smoothstep(.5,.92,dot(r,normalize(vec3(-.55,.75,.38))));
  float strip=smoothstep(.9,.99,dot(r,normalize(vec3(.8,.15,.55))));
  float rim=pow(1.-n.z,3.)*.16;
  float v=key*.62+strip*.5+rim+.012;
  vec3 dark=vec3(v)*vec3(1.,.995,.985);
  vec3 light=vec3(.93)-vec3(.34)*(1.-n.z)+vec3(.12)*key;
  gl_FragColor=vec4(mix(dark,light,uLight),1.);
}`;

export function Ferrofluid({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(prog, name);
    const uRes = u("uRes"), uTime = u("uTime"), uPointer = u("uPointer"), uPress = u("uPress"), uLight = u("uLight");

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = matchMedia("(pointer: coarse)").matches;
    const frameMs = coarse ? 50 : 33;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, press: 0, target: 0 };
    let raf = 0, last = 0, clock = 8, visible = true;

    const draw = () => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, clock);
      gl.uniform2f(uPointer, pointer.x, pointer.y);
      gl.uniform1f(uPress, pointer.press);
      gl.uniform1f(uLight, document.documentElement.classList.contains("light") ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.ready = "true";
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < frameMs) return;
      clock += Math.min(0.1, (now - last) / 1000);
      last = now;
      pointer.x += (pointer.tx - pointer.x) * 0.12;
      pointer.y += (pointer.ty - pointer.y) * 0.12;
      pointer.press += (pointer.target - pointer.press) * 0.08;
      draw();
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (visible && !document.hidden && !reduced.matches) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else draw();
    };
    const resize = () => {
      const k = Math.min(1, (coarse ? 420 : 1000) / Math.max(1, canvas.clientWidth));
      canvas.width = Math.max(2, Math.round(canvas.clientWidth * k));
      canvas.height = Math.max(2, Math.round(canvas.clientHeight * k));
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = canvas.getBoundingClientRect();
      pointer.tx = (((e.clientX - r.left) * 2 - r.width) / r.height) * 1.25;
      pointer.ty = ((r.height - (e.clientY - r.top) * 2) / r.height) * 1.25;
      pointer.target = e.clientY < r.bottom ? 1 : 0;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    io.observe(canvas);
    const theme = new MutationObserver(() => {
      if (!raf) draw();
    });
    theme.observe(document.documentElement, { attributeFilter: ["class"] });
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(prog);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={cn("ld-fluid", className)} />;
}
