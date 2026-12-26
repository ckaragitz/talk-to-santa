/** Shared lighting: a baked HDR probe of Santa's study, a soft key, the glow of the phone screen, and warm rims from the fire and fairy lights. */
export const LIGHTS = /* glsl */ `
uniform vec3 uKeyDir, uKeyCol, uFillDir, uFillCol, uFireDir, uFireCol, uLampDir, uLampCol;
uniform vec3 uSH[9];
uniform sampler2D uEnv;
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowM;
const float PI = 3.14159265;
// rounding can leave a base a hair below zero, which has no power: one such pixel used to spread through the glow as a black patch
float powr(float x, float y) { return pow(max(x, 0.), y); }
vec3 powr(vec3 x, vec3 y) { return pow(max(x, vec3(0.)), y); }
vec3 irradiance(vec3 n) {
  vec3 c = uSH[0]*.282095 + (uSH[1]*n.y + uSH[2]*n.z + uSH[3]*n.x)*.488603
    + 1.092548*(uSH[4]*n.x*n.y + uSH[5]*n.y*n.z + uSH[7]*n.x*n.z) + uSH[6]*.315392*(3.*n.z*n.z-1.) + uSH[8]*.546274*(n.x*n.x-n.y*n.y);
  return max(c, vec3(.004));
}
vec3 envMap(vec3 d, float rough) {
  vec2 uv = vec2(atan(d.x, d.z) / (2.*PI) + .5, asin(clamp(d.y, -1., 1.)) / PI + .5);
  return textureLod(uEnv, vec2(uv.x, 1. - uv.y), 1. + rough * 6.).rgb;
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float shadowAt(vec3 wp, vec3 n, float radius) {
  vec4 q = uShadowM * vec4(wp + n * .22, 1.);
  vec3 c = q.xyz / q.w;
  if (any(lessThan(c, vec3(0.))) || any(greaterThan(c, vec3(1.)))) return 1.;
  float a = ign(gl_FragCoord.xy) * 6.2831, s = 0.;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + .5) / 12.) * radius, t = a + float(i) * 2.399963;
    s += texture(uShadow, vec3(c.xy + vec2(cos(t), sin(t)) * r, c.z - .0035));
  }
  return s / 12.;
}
float ggx(float ndh, float a) { float d = ndh*ndh*(a*a-1.)+1.; return a*a/(PI*d*d); }
float specBRDF(vec3 n, vec3 v, vec3 l, float rough, float f0) {
  vec3 h = normalize(v + l); float ndl = max(dot(n,l),0.), ndv = max(dot(n,v),.05), ndh = max(dot(n,h),0.), vdh = max(dot(v,h),0.);
  float a = rough*rough, k = (rough+1.)*(rough+1.)/8., g = 1./((ndl*(1.-k)+k)*(ndv*(1.-k)+k)*4.);
  return ggx(ndh,a)*g*(f0+(1.-f0)*powr(1.-vdh,5.))*ndl;
}
`

export const NOISE = /* glsl */ `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  return mix(mix(mix(h13(i),h13(i+e.yxx),f.x),mix(h13(i+e.xyx),h13(i+e.yyx),f.x),f.y),mix(mix(h13(i+e.xxy),h13(i+e.yxy),f.x),mix(h13(i+e.xyy),h13(i+e.yyy),f.x),f.y),f.z); }
/** Tilt a normal by the slope of 3D noise: crumbs, creases, crumpled paper. */
vec3 bump(vec3 n, vec3 p, float a){ float c=n3(p); vec3 g=vec3(n3(p+vec3(.35,0,0)),n3(p+vec3(0,.35,0)),n3(p+vec3(0,0,.35)))-c; return normalize(n-a*(g-n*dot(g,n))); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }
`

/** Perturb a geometric normal with a tangent-space one, using screen-space derivatives. */
export const TANGENT = /* glsl */ `
mat3 frame(vec3 n, vec3 p, vec2 uv) {
  vec3 a = dFdx(p), b = dFdy(p); vec2 c = dFdx(uv), d = dFdy(uv);
  vec3 bp = cross(b, n), ap = cross(n, a), t = bp * c.x + ap * d.x, u = bp * c.y + ap * d.y;
  float k = 1. / sqrt(max(max(dot(t,t), dot(u,u)), 1e-12));
  return mat3(t * k, u * k, n);
}
`
