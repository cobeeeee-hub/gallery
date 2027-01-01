// Decoration has no IDs or pointer targets. Article controls use project() separately.
const TAU = Math.PI * 2;
export function rotate([x,y,z], view) {
  const a = view.axes;
  const u = a[0]*x + a[1]*z, v = -a[1]*x + a[0]*z;
  return [u, a[2]*y-a[3]*v, a[3]*y+a[2]*v];
}
export function project(point, view) {
  const [x,y,z] = rotate(point, view);
  const k = view.radius/(1-.14*z);
  return [view.w/2+x*k, view.h/2-y*k,z];
}

function particles(count) {
  let seed = 1389;
  function random() {seed = (Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  const points=[];
  for(let i=0;i<count;i++){
    const y=2*random()-1, az=TAU*random(), r=Math.sqrt(1-y*y);
    points.push([r*Math.cos(az),y,r*Math.sin(az),random()*.86]);
  }
  // One continuous seam wraps both hemispheres of the ball.
  for(let i=0;i<count*.22;i++){
    const a=random()*TAU, jitter=()=> (random()-.5)*.024;
    points.push([.75*Math.cos(a)-.25*Math.cos(3*a)+jitter(),.75*Math.sin(a)+.25*Math.sin(3*a)+jitter(),.8660254*Math.cos(2*a)+jitter(),1.2+random()*.5]);
  }
  return points;
}

function gpuRenderer(canvas, gl, points) {
  function compile(type,source) {
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vs=compile(gl.VERTEX_SHADER,`
    attribute vec4 p; uniform vec4 axes; uniform vec2 scale;
    uniform float dpr, fade, size; varying vec4 ink;
    void main(){
      float u=axes.x*p.x+axes.y*p.z, v=-axes.y*p.x+axes.x*p.z;
      vec3 q=vec3(u,axes.z*p.y-axes.w*v,axes.w*p.y+axes.z*v);
      gl_Position=vec4(q.xy*scale/(1.-.14*q.z),0.,1.);
      float n=fract(p.w), light=clamp(dot(q,normalize(vec3(-.52,.73,.64)))*.62+.45,.06,1.);
      vec3 base=mix(vec3(.30,.43,.18),vec3(.85,.95,.48),light);
      if(p.w>1.)base=vec3(.91,.98,.77);
      float visibility=smoothstep(-.18,.28,q.z);
      ink=vec4(base,fade*visibility*(p.w>1.? .92 : (.49+.51*n)*(.34+.66*light)));
      gl_PointSize=max(1.,dpr*size*(p.w>1.?1.9:1.10+1.25*n));
    }`);
  const fs=compile(gl.FRAGMENT_SHADER,`
    precision mediump float; varying vec4 ink;
    void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(ink.rgb,ink.a*(1.-smoothstep(.29,.5,d)));}`);
  const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points.flat()),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,4,gl.FLOAT,false,0,0);
  const uniforms=Object.fromEntries(['axes','scale','dpr','fade','size'].map(key=>[key,gl.getUniformLocation(program,key)]));
  gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  return {
    draw(view,fade){
      gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);if(fade<=.005)return;
      gl.uniform4fv(uniforms.axes,view.axes);gl.uniform2f(uniforms.scale,2*view.radius/view.w,2*view.radius/view.h);
      gl.uniform1f(uniforms.dpr,view.dpr);gl.uniform1f(uniforms.size,Math.max(.72,view.radius/190));gl.uniform1f(uniforms.fade,fade);
      gl.drawArrays(gl.POINTS,0,points.length);
    },
    dispose(){gl.deleteBuffer(buffer);gl.deleteProgram(program);}
  };
}
export function makeRenderer(canvas){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true,powerPreference:'low-power'});
  if(gl)return gpuRenderer(canvas,gl,particles(matchMedia('(max-width:740px)').matches?12500:21500));
  const ctx=canvas.getContext('2d'), points=particles(3800);
  if(!ctx)throw Error('canvas unavailable');
  return {draw(v,fade){
    ctx.setTransform(v.dpr,0,0,v.dpr,0,0);ctx.clearRect(0,0,v.w,v.h);if(fade<=.005)return;
    for(const p of points){const [x,y,z]=project(p,v);if(z<0)continue;
      ctx.fillStyle=p[3]>1?'#f2f9cd':'#bfd970';ctx.globalAlpha=fade*(p[3]>1?.85:.24+.45*p[3])*(.3+.7*z);
      ctx.fillRect(x,y,p[3]>1?2:1.4,p[3]>1?2:1.4);}
    ctx.globalAlpha=1;
  },dispose(){}};
}
