shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx, cull_disabled;
uniform sampler2D sand_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D forest_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D soil_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D sand_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D forest_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D rock_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D soil_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D sand_rough : filter_linear_mipmap, repeat_enable;
uniform sampler2D forest_rough : filter_linear_mipmap, repeat_enable;
uniform sampler2D rock_rough : filter_linear_mipmap, repeat_enable;
uniform sampler2D soil_rough : filter_linear_mipmap, repeat_enable;
varying vec3 wp;
varying vec3 wn;
void vertex(){
 wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
 wn=normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise2(vec2 p){
 vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);
}
void fragment(){
 vec2 uv=wp.xz*.55;
 float macro=noise2(wp.xz*.055)*.65+noise2(wp.xz*.16)*.35;
 float inland=smoothstep(.45,2.9,wp.y+(macro-.5)*1.7);
 float green=inland*smoothstep(.29,.67,macro);
 float rock=inland*max(smoothstep(.09,.34,1.0-abs(wn.y)),smoothstep(.72,.95,macro)*.65);
 float soil=inland*(1.0-green);
 vec4 w=vec4(1.0-inland,green,rock,soil);
 w/=max(.001,dot(w,vec4(1.)));
 vec3 a=texture(sand_color,uv*.8).rgb;
 vec3 b=texture(forest_color,uv*.7).rgb*vec3(.79,1.03,.64);
 vec3 c=texture(rock_color,uv*.48).rgb;
 vec3 d=texture(soil_color,uv*.88).rgb;
 vec3 albedo=a*w.x+b*w.y+c*w.z+d*w.w;
 float wet=mix(.56,1.0,smoothstep(-.12,.9,wp.y));
 ALBEDO=albedo*wet*mix(.83,1.12,macro);
 NORMAL_MAP=texture(sand_normal,uv*.8).rgb*w.x+texture(forest_normal,uv*.7).rgb*w.y+texture(rock_normal,uv*.48).rgb*w.z+texture(soil_normal,uv*.88).rgb*w.w;
 NORMAL_MAP_DEPTH=.82;
 ROUGHNESS=clamp(dot(vec4(texture(sand_rough,uv*.8).r,texture(forest_rough,uv*.7).r,texture(rock_rough,uv*.48).r,texture(soil_rough,uv*.88).r),w)*wet,.22,1.0);
}