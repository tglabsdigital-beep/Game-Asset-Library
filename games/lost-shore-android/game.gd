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

func _ready() -> void:
	smoke = "--smoke" in OS.get_cmdline_user_args()
	rng.seed = WORLD_SEED
	load_models()
	create_world()
	create_ui()
	create_audio()
	if smoke:
		call_deferred("smoke_test")

func load_models() -> void:
	for key in ["palm","tree","rock","bush","log","fire","tent","fruit","fish","boat","crate","axe","spear","animal","water"]:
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
	environment.sky = sky
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("#b3cad0")
	environment.ambient_light_energy = 0.65
	environment.fog_enabled = true
	environment.fog_light_color = Color("#b2d3ce")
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
	for i in range(94):
		var angle = rng.randf_range(0,TAU)
		var radius = rng.randf_range(9,65)
		var x = cos(angle)*radius
		var z = sin(angle)*radius
		if Vector2(x,z-55).length() < 6: continue
		var kind = "palm" if radius > 45 else "tree"
		add_resource(kind, "wood", Vector3(x,height_at(x,z),z),rng.randf_range(3.5,6.5),4)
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
			add_resource("fruit","fruit",Vector3(x,height_at(x,z)+0.1,z),0.65,2)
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
	# Nearby guaranteed starter resources.
	add_resource("rock","stone",Vector3(3,height_at(3,50),50),1.2,3)
	add_resource("tree","wood",Vector3(-4,height_at(-4,49),49),4.5,4)
	add_resource("fruit","fruit",Vector3(2,height_at(2,48),48),0.65,2)

func create_terrain() -> void:
	var st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var step = 2.5
	for iz in range(72):
		for ix in range(72):
			var x = -90.0+ix*step
			var z = -90.0+iz*step
			var points = [Vector2(x,z),Vector2(x+step,z),Vector2(x,z+step),Vector2(x+step,z+step)]
			for idx in [0,2,1,1,2,3]:
				var p: Vector2 = points[idx]
				var y = height_at(p.x,p.y)
				var color = Color("#c8b483").lerp(Color("#547b43"),smoothstep(0.6,3.0,y))
				color = color.lerp(Color("#395a35"),smoothstep(5.0,13.0,y))
				color = color.lightened(0.06*sin(p.x*1.1+p.y*0.72))
				st.set_color(color)
				st.add_vertex(Vector3(p.x,y,p.y))
	st.generate_normals()
	var terrain = MeshInstance3D.new()
	terrain.mesh = st.commit()
	var mat = StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.92
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	terrain.material_override = mat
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
	float edge = smoothstep(62.0,91.0,length(world_pos.xz));
	ALBEDO = mix(vec3(.16,.66,.62),vec3(.028,.22,.34),edge)+wave*.025;
	ROUGHNESS=.22;
	SPECULAR=.65;
	NORMAL_MAP=vec3(.5+wave*.09,.5+sin(world_pos.z+TIME)*.09,1.);
	ALPHA=.88;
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

func style(bg: Color, border: Color, radius: int = 12) -> StyleBoxFlat:
	var s = StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(1)
	s.set_corner_radius_all(radius)
	s.content_margin_left = 16
	s.content_margin_right = 16
	s.content_margin_top = 10
	s.content_margin_bottom = 10
	return s

func label(text: String, size: int = 20, color: Color = Color("#f3f1e4")) -> Label:
	var l = Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size",size)
	l.add_theme_color_override("font_color",color)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

func button(text: String, callback: Callable, size: Vector2 = Vector2(150,53)) -> Button:
	var b = Button.new()
	b.text = text
	b.custom_minimum_size = size
	b.add_theme_font_size_override("font_size",20)
	b.add_theme_stylebox_override("normal",style(Color("#d91b3033"),Color("#82b5ac")))
	b.add_theme_stylebox_override("pressed",style(Color("#c0795031"),Color("#f1cb83")))
	b.add_theme_stylebox_override("hover",style(Color("#db385452"),Color("#bde4d7")))
	b.add_theme_stylebox_override("focus",style(Color("#db385452"),Color("#f1cb83")))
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
		line.add_child(label(entry[0],13))
		var b = ProgressBar.new()
		b.custom_minimum_size=Vector2(104,12)
		b.show_percentage=false
		b.value=100
		b.add_theme_stylebox_override("background",style(Color("#b020292b"),Color("#4e6d68"),4))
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
	place(status_label,0,1,0,1,Vector4(28,-48,620,-15))
	hint_label=label("",22)
	hint_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(hint_label)
	place(hint_label,.5,.5,.5,.5,Vector4(-260,35,260,78))
	var cross=label("+",30,Color("#e4e9db"))
	cross.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(cross)
	place(cross,.5,.5,.5,.5,Vector4(-15,-21,15,21))
	notice_label=label("",22,Color("#f5ce83"))
	notice_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(notice_label)
	place(notice_label,.5,1,.5,1,Vector4(-310,-105,310,-55))
	var top_buttons=HBoxContainer.new()
	hud.add_child(top_buttons)
	place(top_buttons,1,0,1,0,Vector4(-430,25,-24,80))
	top_buttons.add_child(button("ÇANTA",func(): show_inventory(),Vector2(125,52)))
	top_buttons.add_child(button("ÜRETİM",func(): show_crafting(),Vector2(125,52)))
	top_buttons.add_child(button("DURAKLAT",func(): show_pause(),Vector2(125,52)))
	var actions=VBoxContainer.new()
	hud.add_child(actions)
	place(actions,1,1,1,1,Vector4(-210,-255,-24,-29))
	actions.add_child(button("ETKİLEŞİM",func(): interact(),Vector2(180,61)))
	actions.add_child(button("VURUŞ",func(): interact(true),Vector2(180,61)))
	var run=button("KOŞ / YÜZ",func(): pass,Vector2(180,61))
	run.button_down.connect(func(): sprinting=true)
	run.button_up.connect(func(): sprinting=false)
	actions.add_child(run)
	touch_draw=Control.new()
	touch_draw.mouse_filter=Control.MOUSE_FILTER_IGNORE
	hud.add_child(touch_draw)
	place(touch_draw,0,1,0,1,Vector4(24,-220,220,-24))
	touch_draw.draw.connect(draw_joystick)
	panel=PanelContainer.new()
	panel.add_theme_stylebox_override("panel",style(Color("#f017292b"),Color("#678b83"),18))
	hud.add_child(panel)
	place(panel,.5,.5,.5,.5,Vector4(-275,-254,275,254))
	panel.hide()
	menu=PanelContainer.new()
	menu.add_theme_stylebox_override("panel",style(Color("#ed122629"),Color("#6e9b90"),20))
	hud.add_child(menu)
	place(menu,.5,.5,.5,.5,Vector4(-330,-235,330,235))
	show_main()

func draw_joystick() -> void:
	var c=Vector2(98,98)
	touch_draw.draw_circle(c,84,Color("#30202e2e"))
	touch_draw.draw_arc(c,84,0,TAU,64,Color("#99bed4ca"),2,true)
	touch_draw.draw_circle(c+joystick*50,30,Color("#a2a8c0b3"))
	touch_draw.draw_arc(c+joystick*50,30,0,TAU,48,Color("#eadfd1a5"),2,true)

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
	box.add_child(label("T G L A B S   /   H A Y A T T A   K A L M A",16,Color("#92b6aa")))
	box.add_child(label("KAYIP KIYI",56,Color("#f0e1bc")))
	box.add_child(label("Islak kum. Yabancı bir ada. Tek bir çıkış.",21))
	box.add_child(label("Sol parmak: hareket  •  Sağ parmak: bakış",17))
	box.add_child(button("YENİ OYUN",func(): new_game()))
	var resume=button("KALDIĞIN YERDEN",func(): load_game())
	resume.disabled=not FileAccess.file_exists(SAVE_PATH)
	box.add_child(resume)
	box.add_child(label("Android  /  Çevrimdışı  /  Türkçe",15,Color("#8eb5a9")))

func new_game() -> void:
	inventory={"wood":0,"stone":0,"fiber":0,"fruit":2,"fish":0,"cooked":0,"axe":0,"spear":0}
	stats=Vector4(100,100,100,100)
	elapsed=0
	ended=false
	paused_game=false
	started=true
	menu.hide()
	panel.hide()
	player.position=Vector3(0,height_at(0,55)+1.7,55)
	yaw=0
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
	box.add_child(button("ANA MENÜ",func(): save_game(); close_panel(); show_main()))

func open_panel(id: String, title: String) -> VBoxContainer:
	active_panel=id
	paused_game=true
	joystick=Vector2.ZERO
	move_finger=-1
	look_finger=-1
	sprinting=false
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
	update_ui()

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
	next.y=lerpf(player.position.y,maxf(-.65,height_at(next.x,next.z)+1.7),1-exp(-delta*12))
	player.position=next
	player.rotation.y=yaw
	camera.rotation.x=pitch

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
			yaw-=event.relative.x*.0045
			pitch=clampf(pitch-event.relative.y*.0045,-1.15,1.15)
	elif event is InputEventMouseMotion and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
		yaw-=event.relative.x*.0045
		pitch=clampf(pitch-event.relative.y*.0045,-1.15,1.15)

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
	action_stream=AudioStreamWAV.new()
	action_stream.format=AudioStreamWAV.FORMAT_16_BITS
	action_stream.mix_rate=22050
	var data=PackedByteArray()
	data.resize(4400)
	for i in range(2200):
		var t=float(i)/22050
		var value=int(sin(t*TAU*340)*exp(-t*45)*6000)
		data.encode_s16(i*2,value)
	action_stream.data=data
	sound.stream=action_stream
	sound.volume_db=-10

func play_action() -> void:
	sound.play()

func smoke_test() -> void:
	new_game()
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
	if failures.is_empty():
		print("LOST_SHORE_SMOKE_PASS models=",models.size()," resources=",resources.size())
		get_tree().quit(0)
	else:
		push_error("LOST_SHORE_SMOKE_FAIL "+str(failures))
		get_tree().quit(1)
