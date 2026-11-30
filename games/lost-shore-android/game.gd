extends Node3D

const SAVE_PATH = "user://lost_shore.json"
const ISLAND_RADIUS = 77.0
const WORLD_SEED = 73139
const RECIPES = {
	"axe": {"name":"Taş balta", "cost":{"wood":3,"stone":2}},
	"spear": {"name":"Mızrak", "cost":{"wood":4,"stone":1}},
	"fire": {"name":"Kamp ateşi", "cost":{"wood":5,"stone":4}},
	"tent": {"name":"Barınak", "cost":{"wood":12,"fiber":8}},
	"boat": {"name":"Kurtuluş salı", "cost":{"wood":30,"fiber":20,"stone":8}}
}
const ITEM_NAMES = {"wood":"Odun","stone":"Taş","fiber":"Lif","fruit":"Meyve","fish":"Balık","cooked":"Pişmiş balık","axe":"Balta","spear":"Mızrak"}
var rng = RandomNumberGenerator.new()
var player: Node3D
var camera: Camera3D
var sun: DirectionalLight3D
var environment: Environment
var water_material: ShaderMaterial
var world: Node3D
var resources: Array[Dictionary] = []
var built: Array[Dictionary] = []
var models: Dictionary = {}
var inventory: Dictionary = {}
var stats = Vector4(100,100,100,100)
var elapsed = 0.0
var yaw = 0.0
var pitch = -0.08
var weather = 0.0
var velocity = Vector2.ZERO
var joystick = Vector2.ZERO
var move_finger = -1
var look_finger = -1
var touch_origin = Vector2.ZERO
var sprinting = false
var started = false
var paused_game = false
var ended = false
var panel: PanelContainer
var menu: PanelContainer
var hud: Control
var status_label: Label
var hint_label: Label
var objective_label: Label
var notice_label: Label
var clock_label: Label
var bars: Array[ProgressBar] = []
var notice_time = 0.0
var save_timer = 0.0
var touch_draw: Control
var music: AudioStreamPlayer
var sound: AudioStreamPlayer
var action_stream: AudioStreamWAV
var active_panel = ""
var hits = 0
var smoke = false
var sprint_finger = -1
var action_buttons: Dictionary = {}
var graphics_quality = 1
var look_sensitivity = 0.0045
var audio_enabled = true
var ambience: AudioStreamPlayer
var footstep: AudioStreamPlayer
var foot_timer = 0.0
var ui_timer = 0.0
var decorative: Array[Node3D] = []
var pbr_terrain: ShaderMaterial
var held_tool: Node3D
var hit_motion = 0.0
var settings_return = "pause"
var body_font: Font
var display_font: Font
var oxygen = 100.0
var diving = false
var oxygen_label: Label
var settings_path = "user://lost_shore_settings.cfg"

func _ready() -> void:
	smoke = "--smoke" in OS.get_cmdline_user_args()
	rng.seed = WORLD_SEED
	load_models()
	body_font = load("res://assets/fonts/body.ttf")
	display_font = load("res://assets/fonts/display.ttf")
	load_settings()
	create_world()
	create_ui()
	create_audio()
	apply_quality()
	update_safe_area()
	get_viewport().size_changed.connect(update_safe_area)
	if "--capture" in OS.get_cmdline_user_args():
		call_deferred("capture_test")
	if smoke:
		call_deferred("smoke_test")

func load_models() -> void:
	for key in ["palm","tree","rock","bush","log","fire","tent","fruit","fish","boat","crate","axe","spear","animal","water","stump","fern","grass"]:
		var path = "res://assets/" + key + ".glb"
		if ResourceLoader.exists(path):
			var scene = load(path)
			if scene is PackedScene:
				models[key] = scene
	for key in ["palm","tree","rock","fruit","boat","crate"]:
		if not models.has(key):
			push_error("Required imported model missing: " + key)

func height_at(x: float, z: float) -> float:
	var r = Vector2(x,z).length()
	var coast = ISLAND_RADIUS + 5.0 * sin(atan2(z,x)*3.0) + 3.0 * cos(atan2(z,x)*7.0)
	var inland = clampf(1.0-r/coast,0.0,1.0)
	return -1.4 + 15.0*pow(inland,1.45) + sin(x*0.12)*cos(z*0.11)*2.1*inland + 2.2*exp(-Vector2(x+21,z-12).length_squared()/220.0)

func model_at(key: String, pos: Vector3, size: float, angle: float = 0.0) -> Node3D:
	if not models.has(key):
		return null
	var node = models[key].instantiate() as Node3D
	world.add_child(node)
	node.position = pos
	node.rotation.y = angle
	var merged = AABB()
	var found = false
	for child in node.find_children("*","MeshInstance3D",true,false):
		var mesh = child as MeshInstance3D
		var local_box = (node.global_transform.affine_inverse() * mesh.global_transform) * mesh.get_aabb()
		merged = merged.merge(local_box) if found else local_box
		found = true
	if found:
		var max_axis = maxf(merged.size.x,maxf(merged.size.y,merged.size.z))
		if max_axis > 0.001:
			var factor = size/max_axis
			node.scale = Vector3.ONE*factor
			node.position.y -= merged.position.y*factor
	return node

func create_world() -> void:
	world = Node3D.new()
	add_child(world)
	environment = Environment.new()
	environment.background_mode = Environment.BG_SKY
	var sky = Sky.new()
	var sky_material = ProceduralSkyMaterial.new()
	sky_material.sky_top_color = Color("#236e9b")
	sky_material.sky_horizon_color = Color("#c8e4dd")
	sky_material.ground_bottom_color = Color("#347e82")
	sky_material.ground_horizon_color = Color("#c8e4dd")
	sky.sky_material = sky_material
	var panorama = PanoramaSkyMaterial.new()
	panorama.panorama = load("res://assets/sky.hdr")
	sky.sky_material = panorama
	environment.sky = sky
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("#c4d1dc")
	environment.ambient_light_energy = 0.53
	environment.fog_enabled = true
	environment.fog_light_color = Color("#92b5cd")
	environment.fog_sky_affect = 0.0
	environment.fog_density = 0.003
	var env_node = WorldEnvironment.new()
	env_node.environment = environment
	add_child(env_node)
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48,-35,0)
	sun.light_color = Color("#fff0cc")
	sun.light_energy = 1.2
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 45.0
	add_child(sun)
	create_terrain()
	create_ocean()
	player = Node3D.new()
	add_child(player)
	player.position = Vector3(0,height_at(0,55)+1.7,55)
	camera = Camera3D.new()
	camera.current = true
	camera.fov = 76
	camera.far = 240
	player.add_child(camera)
	create_held_tool()
	for i in range(94):
		var angle = rng.randf_range(0,TAU)
		var radius = sqrt(rng.randf()) * 56.0 + 9.0
		var x = cos(angle)*radius
		var z = sin(angle)*radius
		if Vector2(x,z-55).length() < 6: continue
		var kind = "palm" if i%3==0 else "tree"
		add_resource(kind, "wood", Vector3(x,height_at(x,z),z),rng.randf_range(8.0,14.0),4)
	for i in range(95):
		var angle = rng.randf_range(0,TAU)
		var radius = rng.randf_range(5,70)
		var x = cos(angle)*radius
		var z = sin(angle)*radius
		if height_at(x,z) < 0.3: continue
		if i%3 == 0:
			add_resource("rock","stone",Vector3(x,height_at(x,z),z),rng.randf_range(0.8,1.8),3)
		elif i%3 == 1:
			add_resource("bush" if models.has("bush") else "fruit","fiber",Vector3(x,height_at(x,z),z),1.25,3)
		else:
			add_resource("fruit","fruit",Vector3(x,height_at(x,z)+0.02,z),0.18,2)
	for i in range(8):
		var a = float(i)*TAU/8.0
		var x = cos(a)*66
		var z = sin(a)*66
		add_resource("crate","crate",Vector3(x,height_at(x,z),z),1.2,1)
	if models.has("fish"):
		for i in range(16):
			var a = float(i)*TAU/16.0
			add_resource("fish","fish",Vector3(cos(a)*79,-0.4,sin(a)*79),0.75,1)
	if models.has("animal"):
		for i in range(5):
			var a = float(i)*TAU/5.0
			var x = cos(a)*23
			var z = sin(a)*23
			add_resource("animal","animal",Vector3(x,height_at(x,z),z),1.1,2)
	for i in range(180):
		var a = rng.randf_range(0,TAU)
		var r = sqrt(rng.randf()) * 53.0 + 10.0
		var x = cos(a)*r
		var z = sin(a)*r
		if height_at(x,z)<0.6: continue
		var kind = ["grass","grass","fern","stump","log"][i%5]
		var detail = model_at(kind,Vector3(x,height_at(x,z),z),rng.randf_range(.45,1.25) if kind=="grass" else rng.randf_range(.65,1.7),a)
		if detail != null:
			decorative.append(detail)
			for mesh in detail.find_children("*","MeshInstance3D",true,false):
				mesh.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Nearby guaranteed starter resources.
	add_resource("rock","stone",Vector3(3,height_at(3,50),50),1.2,3)
	add_resource("tree","wood",Vector3(-4,height_at(-4,49),49),9.0,4)
	add_resource("fruit","fruit",Vector3(2,height_at(2,48),48),0.18,2)

func create_terrain() -> void:
	var st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var step = 1.5
	for iz in range(120):
		for ix in range(120):
			var x = -90.0+ix*step
			var z = -90.0+iz*step
			var points = [Vector2(x,z),Vector2(x+step,z),Vector2(x,z+step),Vector2(x+step,z+step)]
			for idx in [0,1,2,1,3,2]:
				var p: Vector2 = points[idx]
				var y = height_at(p.x,p.y)
				var color = Color("#c8b483").lerp(Color("#547b43"),smoothstep(0.6,3.0,y))
				color = color.lerp(Color("#395a35"),smoothstep(5.0,13.0,y))
				color = color.lightened(0.06*sin(p.x*1.1+p.y*0.72))
				st.set_color(color)
				st.set_uv(p*.36)
				st.add_vertex(Vector3(p.x,y,p.y))
	st.index()
	st.generate_normals()
	st.generate_tangents()
	var terrain = MeshInstance3D.new()
	terrain.mesh = st.commit()
	pbr_terrain=ShaderMaterial.new()
	pbr_terrain.shader=load("res://terrain.gdshader")
	for pair in [["sand","sand"],["forest","forest"],["rock","rockground"],["soil","soil"]]:
		for channel in [["color","diff"],["normal","nor_gl"],["rough","rough"]]:
			pbr_terrain.set_shader_parameter(pair[0]+"_"+channel[0],load("res://assets/materials/"+pair[1]+"/"+channel[1]+".jpg"))
	terrain.material_override=pbr_terrain
	world.add_child(terrain)

func create_ocean() -> void:
	var plane = PlaneMesh.new()
	plane.size = Vector2(460,460)
	plane.subdivide_width = 64
	plane.subdivide_depth = 64
	var ocean = MeshInstance3D.new()
	ocean.mesh = plane
	ocean.position.y = 0.0
	var shader = Shader.new()
	shader.code = """
shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;
varying vec3 world_pos;
void vertex(){
	VERTEX.y += sin(VERTEX.x*.32+TIME*1.1)*.055 + cos(VERTEX.z*.39-TIME*.8)*.045;
	world_pos = (MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
}
void fragment(){
	float wave = sin(world_pos.x*.55+world_pos.z*.31+TIME)*cos(world_pos.z*.48-TIME*.9);
	float r=length(world_pos.xz);
	float a=atan(world_pos.z,world_pos.x);
	float coast=77.0+5.0*sin(a*3.0)+3.0*cos(a*7.0);
	float edge=smoothstep(coast-19.0,coast+10.0,r);
	float foam=pow(max(0.0,sin((r-coast)*2.0-TIME*1.2+sin(a*18.0)*.6)),6.0)*(1.0-smoothstep(0.0,5.0,abs(r-coast+14.0)));
	ALBEDO=mix(mix(vec3(.09,.43,.37),vec3(.025,.12,.18),edge)+wave*.025,vec3(.67,.82,.79),foam*.64);
	ROUGHNESS=.32;
	SPECULAR=.65;
	NORMAL_MAP=vec3(.5+wave*.09,.5+sin(world_pos.z+TIME)*.09,1.);
	ALPHA=.78+edge*.17;
}
"""
	water_material = ShaderMaterial.new()
	water_material.shader = shader
	ocean.material_override = water_material
	world.add_child(ocean)

func add_resource(model: String, kind: String, pos: Vector3, size: float, quantity: int) -> void:
	var node = model_at(model,pos,size,rng.randf_range(0,TAU))
	if node == null: return
	resources.append({"node":node,"kind":kind,"model":model,"origin":pos,"left":quantity,"max":quantity,"regrow":0.0,"size":size})

func add_building(kind: String, pos: Vector3) -> bool:
	var model = model_at(kind,pos,{"fire":1.25,"tent":3.4,"boat":4.2}.get(kind,1.0),yaw)
	if model == null: return false
	built.append({"kind":kind,"pos":[pos.x,pos.y,pos.z],"node":model})
	if kind == "fire":
		var light = OmniLight3D.new()
		light.light_color = Color("#ffae4d")
		light.light_energy = 1.6
		light.omni_range = 9.0
		light.position.y = 0.7
		model.add_child(light)
	return true

func style(bg: Color, border: Color, radius: int = 5) -> StyleBoxFlat:
	var s = StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(1)
	s.set_corner_radius_all(radius)
	s.content_margin_left = 16
	s.content_margin_right = 16
	s.content_margin_top = 7
	s.content_margin_bottom = 7
	return s

func label(text: String, size: int = 20, color: Color = Color("#f3f1e4")) -> Label:
	var l = Label.new()
	l.text = text
	l.add_theme_font_override("font",display_font if size>=19 else body_font)
	l.add_theme_font_size_override("font_size",size)
	l.add_theme_color_override("font_shadow_color",Color(0,0,0,.75))
	l.add_theme_constant_override("shadow_offset_x",1)
	l.add_theme_constant_override("shadow_offset_y",2)
	l.add_theme_color_override("font_color",color)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

func button(text: String, callback: Callable, size: Vector2 = Vector2(150,53)) -> Button:
	var b = Button.new()
	b.text = text
	var glyphs={"ÇANTA":"backpack","ÜRETİM":"hammer","DURAKLAT":"pause","ETKİLEŞİM":"hand","VURUŞ":"axe","KOŞ / YÜZ":"footprints","DAL / ÇIK":"droplet","Balta":"axe","Mızrak":"pickaxe","Meyve":"apple","Pişmiş balık":"fish","AYARLAR":"compass"}
	if glyphs.has(text):
		var icon_path="res://assets/icons/"+str(glyphs[text])+".svg"
		if ResourceLoader.exists(icon_path):
			b.icon=load(icon_path)
			b.add_theme_constant_override("icon_max_width",26)
	b.custom_minimum_size = size
	b.add_theme_font_override("font",display_font)
	b.add_theme_font_size_override("font_size",23)
	b.add_theme_stylebox_override("normal",style(Color("#17221fbd"),Color("#777f6a"),8))
	b.add_theme_stylebox_override("pressed",style(Color("#795031e8"),Color("#f1cb83")))
	b.add_theme_stylebox_override("hover",style(Color("#35413de8"),Color("#a6aa92")))
	b.add_theme_stylebox_override("focus",style(Color("#35413de8"),Color("#f1cb83")))
	b.pressed.connect(callback)
	return b

func place(c: Control, left: float, top: float, right: float, bottom: float, offsets: Vector4) -> void:
	c.anchor_left=left
	c.anchor_top=top
	c.anchor_right=right
	c.anchor_bottom=bottom
	c.offset_left=offsets.x
	c.offset_top=offsets.y
	c.offset_right=offsets.z
	c.offset_bottom=offsets.w

func create_ui() -> void:
	var layer = CanvasLayer.new()
	add_child(layer)
	hud = Control.new()
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(hud)
	var vitals = VBoxContainer.new()
	vitals.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(vitals)
	place(vitals,0,0,0,0,Vector4(30,24,226,180))
	for entry in [["SAĞLIK","#d97861"],["AÇLIK","#dbb96e"],["SUSUZLUK","#6bbfdb"],["ENERJİ","#a1c98a"]]:
		var line = HBoxContainer.new()
		line.mouse_filter=Control.MOUSE_FILTER_IGNORE
		var name_label=label(entry[0],14)
		name_label.custom_minimum_size.x=86
		line.add_child(name_label)
		var b = ProgressBar.new()
		b.custom_minimum_size=Vector2(116,15)
		b.mouse_filter=Control.MOUSE_FILTER_IGNORE
		b.show_percentage=false
		b.value=100
		b.add_theme_stylebox_override("background",style(Color("#20292bb0"),Color("#4e6d68"),4))
		b.add_theme_stylebox_override("fill",style(Color(entry[1]),Color(entry[1]),4))
		line.add_child(b)
		vitals.add_child(line)
		bars.append(b)
	clock_label=label("GÜN 1  •  08:00",19)
	hud.add_child(clock_label)
	place(clock_label,0.5,0,0.5,0,Vector4(-110,27,120,57))
	objective_label=label("İLK HEDEF  /  Kaynak topla",17,Color("#e6cf96"))
	hud.add_child(objective_label)
	place(objective_label,0.5,0,0.5,0,Vector4(-190,61,270,93))
	status_label=label("",16)
	hud.add_child(status_label)
	place(status_label,0,1,0,1,Vector4(28,-31,620,-5))
	hint_label=label("",22)
	hint_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(hint_label)
	place(hint_label,.5,.5,.5,.5,Vector4(-260,35,260,78))
	var cross=label("·",33,Color("#e4e9db"))
	cross.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(cross)
	place(cross,.5,.5,.5,.5,Vector4(-15,-21,15,21))
	notice_label=label("",22,Color("#f5ce83"))
	notice_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(notice_label)
	place(notice_label,.5,1,.5,1,Vector4(-310,-137,310,-105))
	oxygen_label=label("",18,Color("#c7e8ed"))
	hud.add_child(oxygen_label)
	place(oxygen_label,.5,0,.5,0,Vector4(-95,82,170,110))
	var hotbar=HBoxContainer.new()
	hud.add_child(hotbar)
	place(hotbar,.5,1,.5,1,Vector4(-210,-82,210,-21))
	for item in ["axe","spear","fruit","cooked"]:
		var slot=button(ITEM_NAMES[item],select_slot.bind(item),Vector2(96,58))
		slot.add_theme_font_size_override("font_size",18)
		hotbar.add_child(slot)
	var top_buttons=HBoxContainer.new()
	hud.add_child(top_buttons)
	place(top_buttons,1,0,1,0,Vector4(-430,25,-24,80))
	top_buttons.add_child(button("ÇANTA",func(): show_inventory(),Vector2(125,52)))
	top_buttons.add_child(button("ÜRETİM",func(): show_crafting(),Vector2(125,52)))
	top_buttons.add_child(button("DURAKLAT",func(): show_pause(),Vector2(125,52)))
	var actions=VBoxContainer.new()
	hud.add_child(actions)
	place(actions,1,1,1,1,Vector4(-194,-280,-24,-24))
	var interact_button=button("ETKİLEŞİM",func(): interact(),Vector2(162,55))
	actions.add_child(interact_button)
	action_buttons[interact_button]="interact"
	var attack_button=button("VURUŞ",func(): interact(true),Vector2(162,55))
	actions.add_child(attack_button)
	action_buttons[attack_button]="attack"
	var run=button("KOŞ / YÜZ",func(): pass,Vector2(162,55))
	run.button_down.connect(func(): sprinting=true)
	run.button_up.connect(func(): sprinting=false)
	actions.add_child(run)
	action_buttons[run]="sprint"
	var dive_button=button("DAL / ÇIK",toggle_dive,Vector2(162,50))
	actions.add_child(dive_button)
	action_buttons[dive_button]="dive"
	touch_draw=Control.new()
	touch_draw.mouse_filter=Control.MOUSE_FILTER_IGNORE
	hud.add_child(touch_draw)
	place(touch_draw,0,1,0,1,Vector4(24,-220,220,-24))
	touch_draw.draw.connect(draw_joystick)
	panel=PanelContainer.new()
	panel.add_theme_stylebox_override("panel",style(Color("#17201ff5"),Color("#747c68"),18))
	hud.add_child(panel)
	place(panel,.5,.5,.5,.5,Vector4(-275,-254,275,254))
	panel.hide()
	menu=PanelContainer.new()
	menu.add_theme_stylebox_override("panel",style(Color("#141d1ded"),Color("#8e9274"),20))
	hud.add_child(menu)
	place(menu,.5,.5,.5,.5,Vector4(-330,-235,330,235))
	show_main()

func draw_joystick() -> void:
	var c=Vector2(98,98)
	touch_draw.draw_circle(c,84,Color("#202e2e40"))
	touch_draw.draw_arc(c,84,0,TAU,64,Color("#bed4ca99"),2,true)
	touch_draw.draw_circle(c+joystick*50,30,Color("#a8c0b3a2"))
	touch_draw.draw_arc(c+joystick*50,30,0,TAU,48,Color("#dfd1a5ea"),2,true)

func clear_container(c: Control) -> VBoxContainer:
	for child in c.get_children():
		c.remove_child(child)
		child.queue_free()
	var box=VBoxContainer.new()
	box.add_theme_constant_override("separation",10)
	c.add_child(box)
	return box

func show_main() -> void:
	started=false
	menu.show()
	var box=clear_container(menu)
	box.add_child(label("TGLABS   /   HAYATTA KALMA",16,Color("#92b6aa")))
	box.add_child(label("KAYIP KIYI",72,Color("#f0e1bc")))
	box.add_child(label("HAYATTA KAL  /  İNŞA ET  /  KAÇ",21))
	box.add_child(label("Sol parmak: hareket  •  Sağ parmak: bakış",17))
	box.add_child(button("YENİ OYUN",func(): new_game()))
	var resume=button("KALDIĞIN YERDEN",func(): load_game())
	resume.disabled=not FileAccess.file_exists(SAVE_PATH)
	box.add_child(resume)
	box.add_child(button("AYARLAR",func(): show_settings("menu")))
	box.add_child(label("ÇEVRİMDIŞI   •   ANDROID   •   0.3.0",15,Color("#a5a99b")))
	set_game_controls(false)

func new_game() -> void:
	inventory={"wood":0,"stone":0,"fiber":0,"fruit":2,"fish":0,"cooked":0,"axe":0,"spear":0}
	stats=Vector4(100,100,100,100)
	elapsed=0
	ended=false
	paused_game=false
	started=true
	menu.hide()
	panel.hide()
	set_game_controls(true)
	diving=false
	oxygen=100
	player.position=Vector3(0,height_at(0,55)+1.7,55)
	yaw=-1.10
	player.rotation.y=yaw
	pitch=-0.08
	for entry in resources:
		entry.left=entry.max
		entry.regrow=0.0
		entry.node.show()
	for b in built:
		b.node.queue_free()
	built.clear()
	notify("Hayatta kal. Sal yap ve adadan ayrıl.")
	update_ui()

func show_pause() -> void:
	if not started or ended: return
	open_panel("pause","OYUN DURAKLATILDI")
	var box=panel.get_child(0)
	box.add_child(button("DEVAM ET",func(): close_panel()))
	box.add_child(button("KAYDET",func(): save_game(); notify("Oyun kaydedildi.")))
	box.add_child(button("AYARLAR",func(): show_settings("pause")))
	box.add_child(button("ANA MENÜ",func(): save_game(); close_panel(); show_main()))

func open_panel(id: String, title: String) -> VBoxContainer:
	active_panel=id
	paused_game=true
	joystick=Vector2.ZERO
	move_finger=-1
	look_finger=-1
	sprinting=false
	sprint_finger=-1
	velocity=Vector2.ZERO
	if touch_draw: touch_draw.queue_redraw()
	panel.show()
	var box=clear_container(panel)
	box.add_child(label(title,29,Color("#f0e1bc")))
	return box

func close_panel() -> void:
	panel.hide()
	active_panel=""
	paused_game=false

func show_inventory() -> void:
	if not started or ended: return
	var box=open_panel("inventory","ENVANTER")
	var summary=""
	for key in ITEM_NAMES:
		summary+=ITEM_NAMES[key]+"  "+str(inventory.get(key,0))+"     "
		if key=="fiber" or key=="cooked": summary+="\n"
	box.add_child(label(summary,18))
	box.add_child(button("MEYVE YE",func(): consume("fruit",18,4); show_inventory()))
	box.add_child(button("PİŞMİŞ BALIK YE",func(): consume("cooked",35,0); show_inventory()))
	box.add_child(button("KAPAT",func(): close_panel()))

func show_crafting() -> void:
	if not started or ended: return
	var box=open_panel("craft","ÜRETİM ATÖLYESİ")
	for key in RECIPES:
		var recipe=RECIPES[key]
		var cost=""
		for item in recipe.cost:
			cost+="%s %s  "%[recipe.cost[item],ITEM_NAMES[item]]
		var b=button(recipe.name+"  /  "+cost,craft.bind(key),Vector2(430,53))
		b.disabled=not can_craft(key)
		box.add_child(b)
	box.add_child(button("KAPAT",func(): close_panel()))

func can_craft(key: String) -> bool:
	if not RECIPES.has(key): return false
	if key not in ["axe","spear"] and not models.has(key): return false
	if key in ["axe","spear"] and inventory.get(key,0)>0: return false
	for item in RECIPES[key].cost:
		if inventory.get(item,0)<RECIPES[key].cost[item]: return false
	return true

func craft(key: String) -> void:
	if not can_craft(key):
		notify("Gerekli malzeme veya model yok.")
		return
	if key in ["axe","spear"]:
		inventory[key]=1
	else:
		var f=Vector3(-sin(yaw),0,-cos(yaw))
		var pos=player.position+f*3
		pos.y=height_at(pos.x,pos.z)
		if key=="boat":
			if Vector2(pos.x,pos.z).length()<64:
				notify("Salı kıyıda kurmalısın.")
				return
			pos.y=maxf(0.05,pos.y)
		elif pos.y<0.2:
			notify("Kara üzerinde inşa et.")
			return
		if not add_building(key,pos): return
	for item in RECIPES[key].cost: inventory[item]-=RECIPES[key].cost[item]
	notify(RECIPES[key].name+" hazır.")
	play_action()
	close_panel()
	save_game()

func consume(key: String, hunger: float, thirst: float) -> void:
	if inventory.get(key,0)<=0: return
	inventory[key]-=1
	stats.y=minf(100,stats.y+hunger)
	stats.z=minf(100,stats.z+thirst)
	notify("Tüketildi: "+ITEM_NAMES[key])

func nearest_resource() -> int:
	var best=-1
	var distance=3.8
	var forward=-player.global_transform.basis.z
	for i in range(resources.size()):
		var e=resources[i]
		if e.left<=0: continue
		var delta: Vector3=e.node.global_position-player.position
		delta.y=0
		var d=delta.length()
		if d<distance and (d<1.1 or delta.normalized().dot(forward)>0.30):
			best=i
			distance=d
	return best

func nearby_building() -> String:
	for b in built:
		var p: Array=b.pos
		if Vector2(p[0]-player.position.x,p[2]-player.position.z).length()<4.0:
			return b.kind
	return ""

func interact(attack: bool=false) -> void:
	if not started or paused_game or ended: return
	var building=nearby_building()
	if building=="boat":
		win()
		return
	if building=="fire" and inventory.get("fish",0)>0:
		inventory.fish-=1
		inventory.cooked+=1
		notify("Balık pişti.")
		play_action()
		return
	if building=="tent":
		stats.w=100
		stats.x=minf(100,stats.x+20)
		notify("Dinlendin.")
		return
	var i=nearest_resource()
	if i<0:
		if Vector2(player.position.x,player.position.z).length()<13:
			stats.z=minf(100,stats.z+30)
			notify("Tatlı su kaynağından içtin.")
		elif not attack:
			notify("Etkileşmek için bir kaynağa yaklaş.")
		return
	var e=resources[i]
	var kind: String=e.kind
	if kind=="fish" and inventory.get("spear",0)==0:
		notify("Balık avlamak için mızrak üret.")
		return
	if kind=="animal" and (not attack or inventory.get("spear",0)==0):
		notify("Avlanmak için mızrak kullan.")
		return
	var amount=2 if kind=="wood" and inventory.get("axe",0)>0 else 1
	hit_motion=1.0
	amount=mini(amount,int(e.left))
	if kind=="crate":
		inventory.wood+=3
		inventory.fiber+=3
		inventory.fruit+=2
		notify("Sandık: odun, lif, meyve.")
	elif kind=="animal":
		inventory.fish+=1
		notify("Av elde edildi.")
	else:
		inventory[kind]=inventory.get(kind,0)+amount
		notify("+%d %s"%[amount,ITEM_NAMES.get(kind,kind)])
	e.left-=amount
	if e.left<=0:
		e.node.hide()
		e.regrow=elapsed+180.0
	stats.w=maxf(0,stats.w-1.0)
	play_action()

func notify(text: String) -> void:
	notice_label.text=text
	notice_time=3.1

func update_ui() -> void:
	oxygen_label.text="OKSİJEN  %d%%"%int(oxygen) if oxygen<99 else ""
	for i in range(4): bars[i].value=stats[i]
	var day=1+int(elapsed/420)
	var hour=fmod(8.0+elapsed/420*24.0,24.0)
	clock_label.text="GÜN %d  •  %02d:%02d"%[day,int(hour),int(fmod(hour*60,60))]
	status_label.text="ODUN %d   TAŞ %d   LİF %d   MEYVE %d"%[inventory.get("wood",0),inventory.get("stone",0),inventory.get("fiber",0),inventory.get("fruit",0)]
	objective_label.text="HEDEF / "+("Kıyıdaki sala bin" if built.any(func(b):return b.kind=="boat") else "Sal: 30 odun • 20 lif • 8 taş")
	var i=nearest_resource()
	var b=nearby_building()
	if b!="":
		hint_label.text={"boat":"Sala bin  /  Adadan ayrıl","fire":"Balık pişir","tent":"Dinlen"}.get(b,"")
	elif i>=0:
		hint_label.text={"wood":"Odun topla","stone":"Taş topla","fiber":"Lif topla","fruit":"Meyve topla","fish":"Balık avla","crate":"Sandığı aç","animal":"Avlan"}.get(resources[i].kind,"")
	elif Vector2(player.position.x,player.position.z).length()<13:
		hint_label.text="Tatlı su  /  İç"
	else:
		hint_label.text=""

func _process(delta: float) -> void:
	if not started or paused_game or ended: return
	elapsed+=delta
	var hour=fmod(8.0+elapsed/420.0*24.0,24.0)
	var daylight=clampf(sin((hour-6.0)/24.0*TAU)*1.3,0.05,1.0)
	weather=clampf(sin(elapsed/68.0-1.0)*0.7,0.0,1.0)
	sun.rotation_degrees=Vector3(-maxf(5.0,daylight*65.0),-35+hour*7,0)
	sun.light_energy=daylight*(1.25-weather*.55)
	environment.ambient_light_energy=.22+daylight*.48
	environment.fog_density=.003+weather*.008
	var underwater=player.position.y<-.08
	oxygen=clampf(oxygen+delta*(-8.5 if underwater else 24.0),0,100)
	if oxygen<=0: stats.x=maxf(0,stats.x-delta*9.0)
	if held_tool:
		hit_motion=maxf(0,hit_motion-delta*4.0)
		held_tool.rotation.x=-.28-sin(hit_motion*PI)*.85+sin(elapsed*2.0)*.015+sin(elapsed*10.0)*minf(.04,velocity.length()*.009)
		held_tool.visible=inventory.get("axe",0)>0
	if audio_enabled and footstep and velocity.length()>.7 and not underwater:
		foot_timer-=delta
		if foot_timer<=0:
			footstep.pitch_scale=rng.randf_range(.88,1.14)
			footstep.play()
			foot_timer=.39 if sprinting else .58
	stats.y=maxf(0,stats.y-delta*.20)
	stats.z=maxf(0,stats.z-delta*.34)
	if stats.y<=0 or stats.z<=0: stats.x=maxf(0,stats.x-delta*2.4)
	if stats.x<=0:
		finish(false)
		return
	for e in resources:
		if e.left<=0:
			if e.kind!="crate" and elapsed>=e.regrow:
				e.left=e.max
				e.node.show()
		elif e.kind=="fish":
			var origin: Vector3=e.origin
			e.node.position=origin+Vector3(sin(elapsed*.9+origin.x)*1.3,sin(elapsed*2)*.15,cos(elapsed*.9+origin.z)*1.3)
		elif e.kind=="animal":
			var pos: Vector3=e.origin+Vector3(sin(elapsed*.25+e.origin.x)*4,0,cos(elapsed*.25+e.origin.z)*4)
			pos.y=height_at(pos.x,pos.z)
			var d=Vector2(pos.x-player.position.x,pos.z-player.position.z)
			if d.length()<3.0:
				stats.x=maxf(0,stats.x-delta*3.0)
			e.node.position=pos
	notice_time-=delta
	if notice_time<0: notice_label.text=""
	save_timer+=delta
	if save_timer>=20:
		save_timer=0
		save_game()
	ui_timer+=delta
	if ui_timer>.10:
		ui_timer=0
		update_ui()
		update_detail_visibility()

func _physics_process(delta: float) -> void:
	if not started or paused_game or ended: return
	var input=joystick
	if Input.is_physical_key_pressed(KEY_W): input.y-=1
	if Input.is_physical_key_pressed(KEY_S): input.y+=1
	if Input.is_physical_key_pressed(KEY_A): input.x-=1
	if Input.is_physical_key_pressed(KEY_D): input.x+=1
	if Input.is_physical_key_pressed(KEY_LEFT): yaw+=delta*1.6
	if Input.is_physical_key_pressed(KEY_RIGHT): yaw-=delta*1.6
	input=input.limit_length(1)
	var in_water=height_at(player.position.x,player.position.z)<-0.1
	var fast=(sprinting or Input.is_physical_key_pressed(KEY_SHIFT)) and stats.w>3 and input.length()>.1
	var speed=5.2 if fast else 3.0
	if in_water: speed*=.63
	stats.w=clampf(stats.w+delta*(-5.0 if fast else 2.4),0,100)
	var desired=Vector2(input.x,input.y).rotated(-yaw)*speed
	velocity=velocity.lerp(desired,1-exp(-delta*11))
	var next=player.position+Vector3(velocity.x,0,velocity.y)*delta
	if Vector2(next.x,next.z).length()>103:
		next=player.position
	for e in resources:
		if e.left<=0 or not e.kind in ["wood","stone"]: continue
		var p: Vector3=e.node.position
		var d=Vector2(next.x-p.x,next.z-p.z)
		if d.length()<.48:
			next.x=player.position.x
			next.z=player.position.z
			break
	if not in_water: diving=false
	var target_y=maxf(.6,height_at(next.x,next.z)+1.7)
	if diving and height_at(next.x,next.z)<-.1: target_y=maxf(-.9,height_at(next.x,next.z)+.35)
	next.y=lerpf(player.position.y,target_y,1-exp(-delta*12))
	player.position=next
	player.rotation.y=yaw
	camera.rotation.x=pitch

# Independent touch IDs allow movement, camera and action buttons simultaneously.
func _input(event: InputEvent) -> void:
	if not started or paused_game or ended: return
	if event is InputEventScreenTouch:
		if not event.pressed and event.index==sprint_finger:
			sprint_finger=-1
			sprinting=false
			get_viewport().set_input_as_handled()
			return
		if not event.pressed or event.index==move_finger or event.index==look_finger: return
		for control in action_buttons:
			if not control.is_visible_in_tree() or not control.get_global_rect().has_point(event.position): continue
			match action_buttons[control]:
				"interact": interact()
				"attack": interact(true)
				"sprint":
					sprint_finger=event.index
					sprinting=true
				"dive": toggle_dive()
			get_viewport().set_input_as_handled()
			return
	elif event is InputEventScreenDrag and event.index==sprint_finger:
		get_viewport().set_input_as_handled()

func _unhandled_input(event: InputEvent) -> void:
	if not started or ended: return
	if event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_ESCAPE:
				if paused_game: close_panel()
				else: show_pause()
			KEY_E: interact()
			KEY_F: interact(true)
			KEY_B: show_crafting()
			KEY_I: show_inventory()
	if paused_game: return
	if event is InputEventScreenTouch:
		if event.pressed:
			if event.position.x<get_viewport().get_visible_rect().size.x*.43 and move_finger<0:
				move_finger=event.index
				touch_origin=event.position
			elif look_finger<0:
				look_finger=event.index
		else:
			if event.index==move_finger:
				move_finger=-1
				joystick=Vector2.ZERO
				touch_draw.queue_redraw()
			if event.index==look_finger: look_finger=-1
	elif event is InputEventScreenDrag:
		if event.index==move_finger:
			joystick=((event.position-touch_origin)/70.0).limit_length(1)
			touch_draw.queue_redraw()
		elif event.index==look_finger:
			yaw-=event.relative.x*look_sensitivity
			pitch=clampf(pitch-event.relative.y*look_sensitivity,-1.15,1.15)
	elif event is InputEventMouseMotion and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
		yaw-=event.relative.x*look_sensitivity
		pitch=clampf(pitch-event.relative.y*look_sensitivity,-1.15,1.15)

func save_game() -> void:
	if not started or ended: return
	var placements=[]
	for b in built: placements.append({"kind":b.kind,"pos":b.pos})
	var depleted=[]
	for e in resources: depleted.append([e.left,e.regrow])
	var data={"version":1,"inventory":inventory,"stats":[stats.x,stats.y,stats.z,stats.w],"elapsed":elapsed,"position":[player.position.x,player.position.y,player.position.z],"yaw":yaw,"pitch":pitch,"built":placements,"resources":depleted}
	var file=FileAccess.open(SAVE_PATH,FileAccess.WRITE)
	if file: file.store_string(JSON.stringify(data))

func load_game() -> void:
	var file=FileAccess.open(SAVE_PATH,FileAccess.READ)
	if not file: return
	var data=JSON.parse_string(file.get_as_text())
	if not data is Dictionary or data.get("version")!=1: return
	new_game()
	for k in inventory:
		inventory[k]=maxi(0,int(data.inventory.get(k,0)))
	var s=data.stats
	stats=Vector4(s[0],s[1],s[2],s[3])
	elapsed=data.elapsed
	var p=data.position
	player.position=Vector3(p[0],p[1],p[2])
	yaw=data.yaw
	pitch=data.pitch
	for b in data.built:
		var a=b.pos
		add_building(b.kind,Vector3(a[0],a[1],a[2]))
	for i in range(mini(resources.size(),data.resources.size())):
		resources[i].left=int(data.resources[i][0])
		resources[i].regrow=float(data.resources[i][1])
		resources[i].node.visible=resources[i].left>0
	notify("Kayıt yüklendi.")

func win() -> void:
	finish(true)

func finish(success: bool) -> void:
	ended=true
	paused_game=true
	var box=open_panel("end","ADADAN KURTULDUN" if success else "HAYATTA KALAMADIN")
	box.add_child(label("Hayatta kalınan gün: %d"%(1+int(elapsed/420)),24))
	box.add_child(button("YENİ OYUN",func(): new_game()))
	box.add_child(button("ANA MENÜ",func(): close_panel(); show_main()))

func create_audio() -> void:
	sound=AudioStreamPlayer.new()
	add_child(sound)
	sound.stream=load("res://assets/audio/impact.ogg")
	sound.volume_db=-12
	footstep=AudioStreamPlayer.new()
	add_child(footstep)
	footstep.stream=load("res://assets/audio/footstep.ogg")
	footstep.volume_db=-18
	music=AudioStreamPlayer.new()
	add_child(music)
	music.stream=load("res://assets/audio/music.ogg")
	music.volume_db=-26
	music.finished.connect(func(): if audio_enabled: music.play())
	ambience=AudioStreamPlayer.new()
	add_child(ambience)
	ambience.stream=load("res://assets/audio/ambience.ogg")
	ambience.volume_db=-17
	ambience.finished.connect(func(): if audio_enabled: ambience.play())
	apply_audio()

func play_action() -> void:
	if audio_enabled and sound:
		sound.pitch_scale=rng.randf_range(.94,1.08)
		sound.play()

func apply_audio() -> void:
	if not music or not ambience: return
	if audio_enabled:
		if not music.playing: music.play()
		if not ambience.playing: ambience.play()
	else:
		music.stop()
		ambience.stop()
		footstep.stop()
		sound.stop()

func load_settings() -> void:
	var cfg=ConfigFile.new()
	if cfg.load(settings_path)==OK:
		graphics_quality=clampi(int(cfg.get_value("game","quality",1)),0,2)
		look_sensitivity=clampf(float(cfg.get_value("game","sensitivity",.0045)),.002,.009)
		audio_enabled=bool(cfg.get_value("game","audio",true))

func save_settings() -> void:
	var cfg=ConfigFile.new()
	cfg.set_value("game","quality",graphics_quality)
	cfg.set_value("game","sensitivity",look_sensitivity)
	cfg.set_value("game","audio",audio_enabled)
	cfg.save(settings_path)

func apply_quality() -> void:
	Engine.max_fps=30 if graphics_quality==0 else 60
	get_viewport().msaa_3d=Viewport.MSAA_DISABLED if graphics_quality<2 else Viewport.MSAA_2X
	sun.shadow_enabled=graphics_quality>0
	sun.directional_shadow_max_distance=35.0 if graphics_quality==1 else 65.0
	camera.far=140.0 if graphics_quality==0 else 230.0
	update_detail_visibility()

func update_detail_visibility() -> void:
	for i in range(decorative.size()):
		var detail=decorative[i]
		detail.visible=(graphics_quality>0 or i%3==0) and detail.position.distance_squared_to(player.position)<(2500.0 if graphics_quality==2 else 900.0)

func show_settings(origin: String) -> void:
	settings_return=origin
	if origin=="menu": menu.hide()
	var box=open_panel("settings","AYARLAR")
	box.add_child(label("GRAFİK KALİTESİ",18,Color("#b8beac")))
	var quality=OptionButton.new()
	quality.add_item("Düşük  /  30 FPS hedefi")
	quality.add_item("Dengeli  /  60 FPS hedefi")
	quality.add_item("Yüksek  /  Gelişmiş gölgeler")
	quality.select(graphics_quality)
	quality.custom_minimum_size.y=45
	quality.item_selected.connect(func(index): graphics_quality=index; apply_quality(); save_settings())
	box.add_child(quality)
	box.add_child(label("KAMERA HASSASİYETİ",18))
	var slider=HSlider.new()
	slider.min_value=.002
	slider.max_value=.009
	slider.step=.0005
	slider.value=look_sensitivity
	slider.custom_minimum_size.y=42
	slider.value_changed.connect(func(value): look_sensitivity=value; save_settings())
	box.add_child(slider)
	var audio=CheckButton.new()
	audio.text="Müzik ve ortam sesleri"
	audio.button_pressed=audio_enabled
	audio.toggled.connect(func(value): audio_enabled=value; apply_audio(); save_settings())
	box.add_child(audio)
	box.add_child(button("LİSANSLAR",func(): show_credits()))
	box.add_child(button("GERİ",func(): close_settings()))

func close_settings() -> void:
	close_panel()
	if settings_return=="menu":
		show_main()
	else:
		show_pause()

func show_credits() -> void:
	var box=open_panel("credits","VARLIK LİSANSLARI")
	var l=label("Poly Haven, Kenney — CC0.\nMüzik: Ragnar Random — CC0.\nAyak sesleri: Fantozzi — CC0.\nDoğa sesleri: Antoine Goumain (Antoinemax), CC BY 4.0.\nOgg formatına dönüştürüldü.\nopengameart.org/content/nature-sounds-pack\ncreativecommons.org/licenses/by/4.0/\nBarlow Condensed, Noto Sans — OFL 1.1.",16)
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x=460
	box.add_child(l)
	box.add_child(button("GERİ",func(): show_settings(settings_return)))

func update_safe_area() -> void:
	if not hud or OS.get_name()!="Android": return
	var safe=DisplayServer.get_display_safe_area()
	var window_size=DisplayServer.window_get_size()
	if window_size.x<=0 or window_size.y<=0: return
	var view=get_viewport().get_visible_rect().size
	var ratio=view/Vector2(window_size)
	hud.offset_left=maxf(0,safe.position.x*ratio.x)
	hud.offset_top=maxf(0,safe.position.y*ratio.y)
	hud.offset_right=-maxf(0,(window_size.x-safe.end.x)*ratio.x)
	hud.offset_bottom=-maxf(0,(window_size.y-safe.end.y)*ratio.y)

func set_game_controls(value: bool) -> void:
	for child in hud.get_children():
		if child!=menu and child!=panel:
			child.visible=value

func select_slot(item: String) -> void:
	if not started or paused_game or ended: return
	if item=="fruit": consume("fruit",18,4)
	elif item=="cooked": consume("cooked",35,0)
	elif inventory.get(item,0)>0: notify("Hazır: "+ITEM_NAMES[item])
	else: notify("Önce üretmelisin.")

func toggle_dive() -> void:
	if not started or paused_game: return
	if height_at(player.position.x,player.position.z)<-.1:
		diving=not diving
	else: notify("Dalmak için suya gir.")

func create_held_tool() -> void:
	if not models.has("axe"): return
	held_tool=models["axe"].instantiate() as Node3D
	camera.add_child(held_tool)
	held_tool.position=Vector3(.40,-.38,-.75)
	held_tool.rotation_degrees=Vector3(-18,0,32)
	var bounds=AABB()
	var found=false
	for child in held_tool.find_children("*","MeshInstance3D",true,false):
		var mesh=child as MeshInstance3D
		var local_box=(held_tool.global_transform.affine_inverse()*mesh.global_transform)*mesh.get_aabb()
		bounds=bounds.merge(local_box) if found else local_box
		found=true
	var factor=.62/maxf(.001,maxf(bounds.size.x,maxf(bounds.size.y,bounds.size.z))) if found else .7
	held_tool.scale=Vector3.ONE*factor
	held_tool.position-=held_tool.basis*bounds.get_center()
	held_tool.hide()

func capture_frame(path: String) -> bool:
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var image = get_viewport().get_texture().get_image()
	if image == null or image.is_empty():
		push_error("Capture returned an empty frame: " + path)
		return false
	var result = image.save_png(path)
	if result != OK:
		push_error("Capture save failed: " + path + " error=" + str(result))
		return false
	print("LOST_SHORE_FRAME_SAVED ", path, " ", image.get_size())
	return true

func capture_test() -> void:
	print("LOST_SHORE_CAPTURE_BEGIN")
	new_game()
	inventory["axe"]=1
	graphics_quality=2
	apply_quality()
	# Freeze simulation for deterministic screenshots; do not render a timed
	# sequence of expensive frames on the CI software rasterizer.
	set_process(false)
	set_physics_process(false)
	if is_instance_valid(held_tool):
		held_tool.show()
	update_ui()
	print("LOST_SHORE_CAPTURE_GAMEPLAY")
	if not await capture_frame("res://build/gameplay.png"):
		get_tree().quit(1)
		return
	show_inventory()
	if not await capture_frame("res://build/inventory.png"):
		get_tree().quit(1)
		return
	close_panel()
	show_main()
	if is_instance_valid(held_tool):
		held_tool.hide()
	if not await capture_frame("res://build/menu.png"):
		get_tree().quit(1)
		return
	print("LOST_SHORE_CAPTURE_PASS")
	get_tree().quit(0)

func smoke_test() -> void:
	new_game()
	await get_tree().process_frame
	var failures=[]
	if models.size()<6: failures.append("model import")
	if resources.size()<100: failures.append("resource population")
	for key in ["wood","stone","fiber"]: inventory[key]=100
	for key in ["axe","spear","fire","tent"]:
		if can_craft(key):
			craft(key)
		else: failures.append("missing recipe model "+key)
	player.position=Vector3(0,1.7,72)
	yaw=0
	if can_craft("boat"): craft("boat")
	else: failures.append("boat recipe")
	if not built.any(func(b):return b.kind=="boat"): failures.append("boat placement")
	save_game()
	load_game()
	if inventory.get("wood",0)<=0: failures.append("save load")
	if not built.any(func(b):return b.kind=="boat"): failures.append("building persistence")
	# Check resource interaction with an actual world entry.
	var rock_entry={}
	for entry in resources:
		if entry.kind=="stone" and entry.left>0:
			rock_entry=entry
			break
	if rock_entry.is_empty(): failures.append("stone resource")
	else:
		player.position=rock_entry.node.position+Vector3(0,1.7,1)
		player.rotation.y=0
		yaw=0
		var before_stone=int(inventory.get("stone",0))
		interact()
		if inventory.get("stone",0)<=before_stone: failures.append("resource collection")
	inventory["fruit"]=2
	stats.y=50
	consume("fruit",18,4)
	if inventory.fruit!=1 or stats.y!=68: failures.append("food consumption")
	show_inventory()
	if not paused_game or not panel.visible: failures.append("inventory modal")
	close_panel()
	show_settings("pause")
	if active_panel!="settings": failures.append("settings modal")
	close_settings()
	close_panel()
	# Synthetic touch inputs validate independent movement and camera IDs.
	var touch=InputEventScreenTouch.new()
	touch.index=1
	touch.pressed=true
	touch.position=Vector2(100,350)
	_unhandled_input(touch)
	var drag=InputEventScreenDrag.new()
	drag.index=1
	drag.position=Vector2(160,350)
	drag.relative=Vector2(60,0)
	_unhandled_input(drag)
	if joystick.x<.5: failures.append("movement touch")
	var look=InputEventScreenTouch.new()
	look.index=2
	look.pressed=true
	look.position=Vector2(900,350)
	_unhandled_input(look)
	var look_drag=InputEventScreenDrag.new()
	look_drag.index=2
	look_drag.position=Vector2(940,350)
	look_drag.relative=Vector2(40,0)
	var initial_yaw=yaw
	_unhandled_input(look_drag)
	if is_equal_approx(initial_yaw,yaw) or joystick.x<.5: failures.append("multitouch look")
	touch.pressed=false
	_unhandled_input(touch)
	look.pressed=false
	_unhandled_input(look)
	if joystick!=Vector2.ZERO or move_finger!=-1 or look_finger!=-1: failures.append("touch release")
	if not pbr_terrain or not music.stream or not ambience.stream or not footstep.stream or not sound.stream: failures.append("production assets")
	for q in range(3):
		graphics_quality=q
		apply_quality()
	win()
	if not ended or active_panel!="end": failures.append("escape ending")
	new_game()
	if ended or not started: failures.append("restart")
	await get_tree().process_frame
	if failures.is_empty():
		print("LOST_SHORE_SMOKE_PASS models=",models.size()," resources=",resources.size())
		get_tree().quit(0)
	else:
		push_error("LOST_SHORE_SMOKE_FAIL "+str(failures))
		get_tree().quit(1)
