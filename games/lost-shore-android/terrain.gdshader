shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx, cull_disabled;
uniform sampler2D sand_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D forest_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D sand_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D forest_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D rock_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D sand_rough : filter_linear_mipmap, repeat_enable;
uniform sampler2D forest_rough : filter_linear_mipmap, repeat_enable;
uniform sampler2D rock_rough : filter_linear_mipmap, repeat_enable;
varying vec3 wp;
varying vec3 wn;
void vertex(){
 wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
 wn=normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
void fragment(){
 vec2 uv=wp.xz*.36;
 float variation=sin(wp.x*.13)*cos(wp.z*.17)*.6;
 float grass=smoothstep(.7,3.6,wp.y+variation);
 float rock=max(smoothstep(.18,.48,1.0-abs(wn.y)),smoothstep(9.0,14.0,wp.y)*.45)*grass;
 vec3 a=texture(sand_color,uv).rgb;
 vec3 b=texture(forest_color,uv*.81).rgb*vec3(.86,1.02,.77);
 vec3 c=texture(rock_color,uv*.64).rgb;
 ALBEDO=mix(mix(a,b,grass),c,rock)*mix(.64,1.0,smoothstep(-.1,1.0,wp.y));
 NORMAL_MAP=mix(mix(texture(sand_normal,uv).rgb,texture(forest_normal,uv*.81).rgb,grass),texture(rock_normal,uv*.64).rgb,rock);
 NORMAL_MAP_DEPTH=.7;
 ROUGHNESS=mix(mix(texture(sand_rough,uv).r,texture(forest_rough,uv*.81).r,grass),texture(rock_rough,uv*.64).r,rock);
}
