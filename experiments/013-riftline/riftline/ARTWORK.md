# Riftline art and sound

## Real-time battlefield

The two armies are original 3D models. [Geometry](art/geometry.mjs), [paint and metal](art/alloy.mjs), [troops](art/troops.mjs), [vehicles](art/vehicles.mjs), [buildings](art/installations.mjs) and [geology](art/geology.mjs) are defined in JavaScript. An offline [software renderer](art/raster.mjs) shades and projects each pose with surface detail, shadows and ambient occlusion. The [packer](art/packer.mjs) trims transparent edges and saves a pivot for each frame.

The game ships 420 poses per army. The [Vanguard](assets/vanguard.webp) and [Legion](assets/legion.webp) have separate renders. Walking soldiers and the Atlas each have eight staggered steps in twelve directions. Vehicles turn in discrete views of the mesh. Each surviving infantry figure is drawn individually. The [structures](assets/installations.webp) include 43 frames for the bases, radar, silo, missile, stone and crystals.

[Formation rendering](src/formation.js) handles steering, squad spacing, recoil, lift and barrel positions. [Field effects](src/effects.js) render the projectiles, light, fragments and smoke. The [plumes](assets/smoke.webp) and [worn steel](assets/steel.webp) are procedural textures created with [smoke.mjs](art/smoke.mjs) and [metal.mjs](art/metal.mjs). The menu runs a local exhibition battle. [The opening frame](art/opening.mjs) uses that same simulation to render both orientations while the full animation sheets download. Combat footage uses the same renderer.

Run `npm run bake` from a checkout with development dependencies installed to rebuild both armies, the structures and the procedural textures. The normal build reads the finished assets and does not run the renderer. `node art/cards.mjs` renders the model reference sheet. `node art/catalog.mjs` shows three camera angles per unit in `qa-output/`.

## Illustration

The ten illustrations below were made for Riftline with ImageGen. The portrait terrains use their corresponding landscape as a reference. The six card portraits use the original model sheet. The [app icon](assets/avatar.png) and [Home Screen icon](assets/home-icon.png) are cut from the Rifle portrait. The client uses local WebP files for the illustrations, PNG for icons and local Barlow and Barlow Condensed fonts under the [SIL Open Font License](assets/OFL.txt). The wordmark, interface icons and indicators are SVG, CSS or Canvas.

## Audio

The [original score](assets/line.mp3), [weapons and machinery](assets/arsenal.mp3) and [English radio calls](assets/radio.mp3) were generated with Sound. The voice is synthetic. The effects combine two recording passes, with the first cut just before its final detonation and the second supplying heavy impacts. The radio is band-limited and compressed. Web Audio schedules individual clips and synthesizes the selection and timing sounds. [Samples](src/samples.js) stores offsets and priority rules. [AudioBus](src/audio.js) handles the master, music, voice and effects levels.

### Radio direction

One close, dry, centered studio performance of distinct short tactical game callouts. A composed, decisive battlefield officer guiding a commander under pressure. Natural connected words in each compact phrase, clearly articulated with conviction. Each sentence is an independent response, followed by a distinct silent pause. Brisk and focused. Sharpen the warnings with genuine urgency. The victory is quiet satisfaction. Keep the recording level and microphone distance consistent throughout.

| Event | Line |
| --- | --- |
| standby | Standing by, Commander. |
| start | Take those relays. |
| gotit | Copy that. |
| onway | Moving out. |
| enemy | Target confirmed. |
| ore | Supplies secured. |
| raid | Our mine's under attack! |
| support | Support ready. |
| warning | Incoming strike! |
| lock | Hold that lock! |
| break | Break their lock! |
| strike | Missile away! |
| ahead | Direct hit! |
| behind | Our shields are down! |
| victory | Sector secure. |
| defeat | All units, fall back! |

### Effects direction

A clean sound effects library reel for a near-future real-time strategy game. Eight discrete single effects, one at a time, separated by clean quiet gaps. Tight and readable impacts. Mid-distance, outdoor battlefield perspective with sharply defined metallic transients over powerful, clearly pitched body. Stopped dead between cues. Silent background throughout. Effects only.

- Three sharp dry rifle reports in a very short, tight automatic burst. Short metallic ticks.
- A meatier rattling staccato burst of four vehicle machine gun rounds.
- A single tank cannon with a loud hard metallic crack over a deep, punchy thud and fast outdoor air tail.
- One small rocket launch. Close punchy pop followed by a fast jet swoosh receding away.
- A quick vehicle destruction explosion. Crunch, mid-bass impact and short scattering metallic debris.
- Two-part mechanical power-up. Rising high servos ending in the solid thunk of a metal bay locking.
- A large rocket boosting away, sudden ignition then broad, intense roaring air trail.
- A huge cinematic bass-rich detonation. A fast sharp cracking attack, rolling body and scattering rubble falling away to silence.

Three separated massive explosion sound effects for a military real time strategy game. Realistic bright debris crack over deep rolling detonations, strong concussive bass transients. Close in the open air, loud and dense. Each blast dies down completely into quiet before the next. Pure effects on a silent background.

- A sharp, punchy single heavy cannon discharge. Fast attack, deep initial boom, crisp outdoor slapback.
- A mid-sized vehicle blows up in a sharp fiery blast, metal shrapnel clattering in the tail.
- Enormous subsonic detonation, a massive concussive crack immediately followed by a long rolling thunderous boom and crumbling rubble.

## Image prompts

### [Dust Basin terrain](assets/basin.webp)

```text
Create an original premium 3D real-time strategy videogame TERRAIN BACKPLATE. Very wide LANDSCAPE 16:9 or wider. A stunning bright, highly detailed, believable real-time 3D game orthographic level render. ENTIRE FRAME is viewed from the sky looking STEEPLY DOWN, exactly 60 degrees from horizontal, from very far away, no perspective, absolutely no horizon. A level, sunlit red-ochre earth clearing at a remote high desert volcanic reservoir. This is empty terrain for tiny animated troops to fight on. A top tier PC RTS game's lovingly art-directed hand-textured sculpted natural environment, beautifully shaded ambient occlusion, appealing chunky broken rock strata, saturated warm light from upper left, short cool directional shadows to lower right. Like a very realistic stylized physical miniature diorama forest on a graphics engine with impeccable details, atmospheric but sharp. Never a flat drawing.
Composition absolutely crucial: this is a WIDE OPEN combat arena. At least 78% of image area must be flat, even, open bare dusty clay ground uninterrupted from left to right edge. The MIDDLE 72 percent vertically is ENTIRELY FLAT empty land from left edge to right edge. Nothing in the way. The large central ground is beautiful naturally mottled matte warm muted terracotta golden brown compacted dirt with patches of sun-bleached fine sand, subtle wind-blown streaks, deep earthen variations, sparse tiny pebbles, fine eroded cracks, worn old faint criss-crossing parallel tire track marks blended into dirt, broad areas of low contrast. Nothing large, absolutely no central shapes. A natural asymmetrical top edge of vivid deep turquoise lake water and a couple of side waterfalls far in upper margin over rounded fractured basalt/sandstone bluffs, fringed by lush clusters of tiny dark emerald conifer trees and vivid chartreuse tufts of scrub at contact with dusty earth, and several fallen trunks. Each tree is at most 4% of the image height. Keep all this strictly IN THE UPPERMOST 12% STRIP. At bottom narrow 10% edge a few clusters of sunlit tan layered rock shelves and tiny dark pines interspersed with lush patches of grass and two or three boulders, most cropped by lower edge. The very corners can be dense. Keep left and right center completely flat and open. Real natural asymmetry.
No game pieces. No units, no characters, no buildings, no bases, no visible grid, no text, no user interface, no circle, no road, no car, no crystals. No lens blur. Full bleed.
```

### [Dust Basin portrait terrain](assets/basin-tall.webp)

```text
Create a matching new terrain for the portrait phone view of this original game environment. Use the attached original level as a reference for the rendering style, scale, ochre ground color and lighting. COMPOSITION MUST BE TALL VERTICAL 9:16. High above looking down at the ground from a 64 degree angle, orthographic, no horizon. The entire playable large center must be an uninterrupted vertical expanse of empty fine terracotta ochre earth and patches of dry sand, with sparse tire tread marks and detailed natural mottling just like the original. A few tall slim conifers, tiny scrub, grass, small sandstone outcrops and partial cliffs enter only the LEFTMOST and RIGHTMOST 6% edge here and there. Absolutely no large objects in the middle or near the top-center; at least 84 percent of the image needs to be empty naturalistic dirt. Use top 8 percent and lowest corners for clusters of dark green pine trees, and a narrow vivid turquoise lake channel peeking past crags. Keep a wide open path right through the center from top to bottom. Sublime sculpted detailed AAA real-time 3D strategy game terrain, sunlight from upper left, no sketch or drawn outlines. No buildings units text logos grid UI. Full bleed.
```

### [Glacier terrain](assets/glacier.webp)

```text
Make a full-bleed landscape 16:9 TERRAIN ONLY plate for a premium military-tactics 3D videogame. Orthographic strategic camera high above the ground, 60 degrees from the horizon looking steeply DOWN, absolutely no sky, no horizon, very far away. Gorgeous pristine arctic tundra in bright high mountain sunshine from top left, short cool shadows. Supreme highly detailed sculpted and textured AAA 3D PC strategy game realism with beautifully exaggerated terrain for readability, wonderful physical miniature quality. This image is the flat open natural field upon which a battle is to be played later.
Most of the image is a very wide empty expanse of flat blue ice with patches of pale snow, a skating lake. Keep it level across the whole width. The uppermost 12% of the image ONLY shows a narrow strip of rugged mountain wilderness, blue shadowed snowdrifts, chunky sculptural broken dark gray cliff rocks dusted in fresh white snow, dense little pointed spruce trees with snow-laden boughs, angular glacial crags, very dark blue deep glacial fissures. A similar irregular strip of terrain scattered snow-covered rocks and groups of little conifers, confined to the BOTTOM 9% edge with a few tiny ice floes. Each tree is only 3-5% image height. The middle 76% of the frame vertically is entirely unobstructed edge to edge: beautiful clear calm blue-teal flat frozen lake ice in medium steel-blue values, not too dark, uneven veils of windblown white snow powder, subtle fine glints, detailed natural ice texture, sparse gleaming hairline spidery fracture lines under the flat translucent surface, organic patches of frosted pale white scuffing outwards from the edges. No main focus point. Allow the ice to flow all the way out the left edge and right edge without interruptions. High-end natural environment level.
No units, structures, icons, roads, tracks, people, bases, snow in the air or visible grid. Absolutely no text. No mountains rising in perspective. No vignette or lens blur. Empty environment map only.
```

### [Glacier portrait terrain](assets/glacier-tall.webp)

```text
Create a matching new terrain plate for the PORTRAIT phone view of this original game environment, using the given image as an art reference. Vertical 9:16. Orthographic military strategy camera looking down on a large frozen lake with blue ice between edges of snow-covered pine forest. High above, 64 degrees from horizontal, no horizon. Frame this vertically. The wide central 84% of the image is uninterrupted, flat blue ice from top to bottom, a playable frozen lake, and the top-center must be flat too. Exquisite ice with tiny hairline fractures, natural patterns of pale frost and windswept traces of snow as in the provided reference. Lining the left and right side edges, clustered angular sculpted rocks covered with snow and a number of charming, very small snow-covered spruce trees. Trees are just 2-4 percent the height of the image. Do not let either edge of scenery encroach more than 6-8% of the width except in the four corners. Uneven and natural. Bright top left sunlight, cool directional shadows, excellent ambient occlusion. A very realistic high-end miniature game level in a AAA PC 3D engine. ABSOLUTELY NO units or buildings, no icons or text, no watermark or graphics. Full bleed.
```

### [Delta terrain](assets/delta.webp)

```text
Create one extremely polished full-bleed 16:9 landscape military PC game 3D environment terrain plate. Orthographic long-lens camera VERY HIGH ABOVE looking steeply down from a 60 degree angle to ground. No horizon, no sky. A remote tropical green island river delta, enormous flat open warm green-tan grass and sandy earth playing field. Beautiful sculpted physically dimensional stylized realism of a AAA real-time strategy game with lush tropical foliage and convincing ambient occlusion, layered eroded rocks, incredible texture detail all through the frame, sunlight from upper left and cool rich shadows cast towards bottom right.
This is a battlefield environment. Keep the whole center a broad FLAT clearing, nothing in the middle to obstruct view. Across the MIDDLE 74% of the image vertically, all the way across the image from LEFT EDGE TO RIGHT EDGE there is nothing except a subtle mix of flattened warm green grass turf and sunlit fine pale beige sandy patches and little ferns at the extreme edges. Beautiful picturesque grassland with rich natural organic patterns, irregular areas of bare sand, warm dry dirt, subtle worn tire tracks, tiny pebbles and mottling. The value should be medium, low contrast to allow units to stand out. No large-scale directional streaks.
In the topmost narrow 12% strip ONLY a stunning jungle inlet with deep rich tropical aquamarine lagoon, sculpted dark basalt and taupe rocks, tiny water foam around shore and lush green jewel-tone and lime palm trees, banana trees, little grass tufts. At BOTTOMMOST 10% edge scatter palm trees and mangroves interspersed with detailed half buried fortress ruins and a few glimmers of water in the corners. All trees are miniature, at most 4-6% image height. No objects along the left or right edges except very corners. Natural irregular asymmetrical arrangement.
Absolutely no UI, no text, no troops, no vehicles, no roads, no weapons, no crystals, no grid, no buildings, no light flares, no blur. Only a breathtaking playable background.
```

### [Delta portrait terrain](assets/delta-tall.webp)

```text
Create a new matching terrain plate for the PORTRAIT phone view of this original 3D RTS game environment, using this original asset as the art reference. Tall vertical 9:16. Orthographic camera very high above looking DOWN at 64 degrees to the very wide empty ground, an exceptionally high-end polished real time strategy videogame background. No horizon, no sky. Must match the warm sunlit grassy green terrain tones and the scale of the plants in the given image. The middle of this image is a long and VERY wide uninterrupted open clearing of naturally richly mottled patches of short green grass and dry sandy brown worn earth, sandy crisscross gentle faint tire tracks. Keep the center 86% of image area completely flat from the top center to bottom edge. The left and right EDGES of the composition are fringed with very small palm trees, detailed natural rocky outcrops, snatches of tropical turquoise water, and overgrown cut stone formations. Each tiny palm tree is at MOST 3% image height. All those things confined to narrow strips of at most 6% of image width along leftmost and rightmost edges, with a little more in the corners. Strong sunlight from upper left. Gorgeous crisp physically rendered shadows and sculpted details. Full bleed. No text, no grid, no vehicles, no buildings or units, no graphic overlays. Pure playable terrain only.
```

### [Officers](assets/leaders.webp)

```text
A professional videogame asset sheet of FOUR different dramatic sci-fi military commander headshots, precise 2 x 2 grid, square canvas, each quadrant a full-bleed perfect square, absolutely NO gutters NO dividers NO borders NO lettering NO overlays. Perfectly centered faces all the same scale, slightly turned toward center, with each head filling most of its quadrant, eyes 43% down each quadrant. Tight crops from top of hair or headgear to shoulder. Fictional adults. Stunning professional AAA PC strategy game 3D character art, hyper-detailed sculpted realistic faces with character and subtle stylization, lifelike natural skin pores, strong personality, wind, campaign-worn rough metal gear, intense sharply focused gazes. Studio film lighting with warm sunlight grazing from the upper left, rich soft occlusion, sparks, shafts of dust, cinematic shallow depth in background. Glint of light on cheekbones. Rich values, perfectly clear silhouettes at icon size. Imaginary near future, practical military utilitarian machined hardware. No caricature or illustration lines. No brand insignia.
UPPER LEFT: the player commander. A tough confident near-future 37 year old olive-complexioned woman with dark hazel-green eyes, short dark chestnut hair swept back, a cobalt-blue armored tank crew communications headset with small silver earpiece and boom mic, faint diagonal cheek scar, blue accents on the collar of worn khaki ceramic ballistic armor, sunlight on face, turned just slightly towards right. Cool blue gray overcast background, cobalt rim light. A heroic forceful gaze.
UPPER RIGHT: antagonist. Charismatic brooding 50 year old stern male commander with swept-back salt and pepper hair, rugged greying trimmed beard, thick angular harsh brows, high dark metal armored gorget with tactical crimson details, looking a little toward left, angry and intense. Warm red side lighting on face, smoky dark background with orange embers.
LOWER LEFT: seasoned Black male pilot age 34 wearing an open tactical black flight helmet with orange mirrored visor flipped up, few tight black curls, deep brown skin, tactical respirator dangling loosely well below chin, clean shaven, strong jawline, cobalt markings, facing slightly to right, blue-gray cloudy background.
LOWER RIGHT: imposing female ace general age 42 with very short white asymmetrical silver hair, Asian features, vivid red catch light in the left eye, grim expression, a graphite and carmine high flight suit collar, facing slightly to left, dramatic firelit red smoke in background.
Make all four have different silhouettes, gear and character, painted with light. Exact four even full-bleed squares.
```

### [Unit portraits](assets/cards.webp)

```text
Transform this layout of six prototype models into finished premium military RTS game unit icon portraits. A full-bleed LANDSCAPE 3:2 1536 x 1024px contact sheet of six EXACTLY EQUAL square character and vehicle art tiles, three columns, two rows. Preserve the grid layout and the unit type in each position, the palette identifiers, silhouette and orientation from these original prototypes, but completely reinterpret with refined realistic proportions, detailed technical shapes, contemporary military influences and imposing authentic gritty cinematic 3D hard-surface rendering. Do not preserve the toy-like simplicity of the rough prototypes. Do not draw any boxes or borders or separators between the six images. Absolutely NO text, numbers, labels, letters, logos, emblems or watermarks. All six images have a luminous pale desaturated grey-blue overcast sky and softly blurred dusty battlefield as background so subjects pop at small sizes. High-end mature serious science fiction RTS box art, vibrant blue and muted ivory ceramic armor over dark graphite steel, gold kill stripes, chipped paint, exposed hydraulic mechanisms, sharp bevels, detailed seamed plates, specular glints, glowing optics. Warm rays from upper right, strong rich shadow side. Perfect crisp silhouette of every unit. All images depict ONE unit each. Confident grounded and aggressive. Action poses. Premium photoreal 3D render, no illustration outlines, no flat colors. Center each subject slightly higher within each tile. Nothing crosses the boundaries.
TOP LEFT: IMMEDIATE imposing tactical military rifleman, close medium bust, correctly proportioned realistic human adult soldier in contemporary combat fatigues with cobalt plated dusty metallic body armor, military combat helmet with sealed faceplate, striking narrow amber-tinted ballistic goggles, respirator, aiming his compact tactical carbine to the right.
TOP MIDDLE: chest-up different heavy armored adult anti-tank soldier, shoulder-fired huge single round blue and off-white rocket launcher tube with a black and yellow striped front, aiming at the viewer slightly angled to right, massive tube as main subject. Distinct heavier full-face helmet with a cobalt ridge, orange darkened shield, separate from tube.
TOP RIGHT: lethal off-road armored 4x4 attack buggy, squat wide powerful angular vehicle driving towards us at left, four huge deeply treaded wheels and a menacing raised machinegun on the roof, blue body panels, yellow marker stripes.
BOTTOM LEFT: imposing hulking powerful modern main battle tank with a low wide angular cobalt blue and bone armor turret, prominent long gun and heavy tracks, viewed from an intimidating low front 3/4 angle, aimed to right.
BOTTOM MIDDLE: menacing fast blue and ivory tilt-rotor attack aircraft banking to left, two annular ducted fans for wings and a sleek black glass cockpit.
BOTTOM RIGHT: one towering bipedal artillery robot, powerful cobalt blue chassis plated with bone shoulder panels, rectangular six-rocket pod on its right shoulder, pairing of gun barrels instead of hands. A narrow orange optical sensor slit in its squat head. Low angle dramatic close crop at the knees.
Consistency, cinematic realism and legibility in each square is vital. Six perfect squares, no frame line.
```

### [Rock formations](assets/outcrops.webp)

```text
Create an original videogame asset atlas. SQUARE transparent PNG. Exactly 9 small detailed 3D rock-outcrop terrain obstacles in a precise regular 3 by 3 grid of equal square cells, no text no lines no framing. Each object entirely isolated against TRANSPARENT alpha, each centered within its own cell, ample breathing space 12% transparent margin on all sides within its cell. Entire object must fit within its cell. All nine are the same size, same camera and lighting: AAA real-time strategy game, sculpted and textured realism with beautifully exaggerated forms and strong ambient occlusion, orthographic camera 52 degrees down from horizontal, looking steeply down diagonally from above. Bright warm light upper left and cool shadows on right. No outline or hand drawing. Tiny uneven clusters of layered rugged boulders on a bed of gravel with a few smaller eroded stones around the base. Low profile (roundish broken irregular silhouettes about as high as half their width in world space). Gorgeous modeled material detail and striations, clearly readable form with large angular weighty foreground shapes. No giant blocks, no vertical thin pillars, no tree taller than rock.
TOP ROW: three different variations of sunlit warm red-brown sandstone with ochre sunbleached tops, little dry yellow grasses and one or two agave plants, one an eroded ledge with smaller rocks around, one a pair of big fractured sandstone boulders, one a tall layered weathered desert butte, all low.
MIDDLE ROW: three different variations of cool slate-gray boulders with very distinct snow piled on the upper faces, blue shadows and a few little icy crystals, gravel scattered by the base. One main block cloven in two, one conical shape with small descending rocks, one cluster of closely spaced slabs.
BOTTOM ROW: three different squat clusters of tropical jungle dark taupe basalt boulders with vivid green moss, a couple of bright little fern fronds, small palm leaves and grass sprouting in cracks, different shapes.
No sky, no base plate, no terrain backdrop, no floating stones, no padding between cells beyond transparent margins. Transparent cutouts only.
```

### [Support controls](assets/abilities.webp)

```text
A WIDE 3:1 horizontal, full bleed contact sheet of exactly THREE equal square military RTS game ability icons, side-by-side. No lettering, no text, no graphics over the images, no separators, no borders. This will be sliced into the 3 squares. Each square has a single iconic subject in the center posed against a nearly black cinematic battlefield background. Gorgeous photoreal 3D render of modern gritty tactical military science fiction, highly detailed hard surfaces, chipped paint, dynamic lighting, strong color coding.
LEFT THIRD ability icon: a breathtaking brilliant narrow white-hot gold lance of orbital energy striking downward from the sky at a slight diagonal, straight into ground, radiating outward yellow orange and red concentric expanding shockwave rings, rising blaze of golden sparks, dark earth and rocks thrown up, high angle looking down onto the explosive ground strike. Dominant gold.
MIDDLE THIRD: A striking close-up of one mechanized boxy white and dark grey futuristic medical repair drone with four short arms and luminous green plus symbol, hovering in the air projecting bright electric emerald green welding beams down, flickering green sparks. Dominant emerald green.
RIGHT THIRD: extreme close-up of a chunky blue gunmetal advanced military backpack power cell with a brilliant jagged white blue glowing electrical lightning bolt splitting it diagonally, forked arcs crackle out of its glowing core, kinetic explosion of light against midnight blue smoke. Dominant blue.
Three big clear separate action stills, slightly higher than center focus, readable as tiny icons. Three panels across. Absolutely no typography.
```
