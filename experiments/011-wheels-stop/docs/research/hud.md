# Track B: Orbiter HUD, cockpit displays, windows, landing lights

Scope: everything a developer needs to draw the HUD as vector strokes, mode it correctly from TAEM to wheel stop, and dress the cockpit and the runway lights.

**Confidence tags**

| Tag | Meaning |
|---|---|
| CONFIRMED [n] | Stated in the numbered source (list at the end) |
| MEASURED [n] | Scaled by us off a figure in that source. Good to about 0.1 deg for the HUD figures |
| DERIVED | Computed from confirmed numbers; the working is shown |
| APPROX | General knowledge or a judgement call, not confirmed |

**Conventions.** HUD coordinates are degrees from the centre of the HUD field of view (FOV): `x` right, `y` up. "Rel VV" means relative to the flight-director / velocity-vector symbol. Speeds are KEAS unless noted. 1 ft = 0.3048 m, 1 kt = 0.5144 m/s.

---

## 1. Quick build spec

1. Circular FOV, 20 deg diameter, **centred 5 deg below the nose**. The boresight cross sits at (0, +5).
2. Everything is 1:1 with the outside world: 1 HUD degree = 1 real degree. Do not scale the HUD independently of the camera FOV.
3. Pre-PRFNL: a fixed **square** airplane at FOV centre. Fly the vehicle so the diamond sits inside the square.
4. At PRFNL: the square becomes a **round** velocity vector and starts moving. The -20 deg triangles appear.
5. Mode word (lower left): `S-TRN` `ACQ` `HDG` `PRFNL` `CAPT` `OGS` `FLARE` `FNLFL`.
6. Around 3500 ft a second pair of triangles rises from the bottom of the FOV, meets the fixed pair at about 2000 ft, replaces it and carries on up. Keep the VV between them: that is the preflare.
7. At FNLFL in manual (CSS) flight the diamond and triangles **vanish**. The last 30 to 80 ft are visual.
8. At main gear touchdown almost everything blanks. Left: boresight, speed, speedbrake, decel scale, and the pitch ladder until nosewheel touchdown.

---

## 2. Optics and hardware

| Item | Value | Status |
|---|---|---|
| Total FOV | 20 deg diameter circle (+/-10.0 deg) | MEASURED [1] p.2-38, 2-39. Two separate figures both give 10.0 deg radius when scaled by the stated 5 deg boresight offset. No source states the number in text |
| FOV centre | 5 deg below the orbiter X axis | CONFIRMED [1] |
| FOV relative to nose | +5 deg to -15 deg vertical, +/-10 deg lateral | DERIVED |
| Focus | Infinity; head movement does not shift symbols against the world | CONFIRMED [6] |
| Image source | Small CRT, 4 in (102 mm) exit diameter, mirrors and lenses, **dual combiner** glass | CONFIRMED [6] |
| Units | Two, CDR (panel F6) and PLT (panel F8), independent | CONFIRMED [2] |
| Colour | Monochrome green | APPROX (photographs) |
| Drawing style | Stroke/vector; single line weight, except the horizon, which is double width | Horizon CONFIRMED [1]; rest APPROX |
| Data lag | About 1 s behind the real flight path | CONFIRMED [1] section 5.3 |
| Brightness | MAN DAY (full range), AUTO (tracks ambient), MAN NIGHT (0 to 2 percent of full) | CONFIRMED [1] |
| MODE switch | TEST / NORM / DCLT (DCLT is momentary) | CONFIRMED [1][2] |
| TEST pattern | 5 s of rotating lines and circles, ends with the word `COMPLETE` | CONFIRMED [3][6] |
| Power-on | About Mach 2.7, 89,000 ft (27.1 km), 66 nm (122 km) | CONFIRMED [3] |
| First format shown | Automatically at TAEM interface (major mode 305), about Mach 2.5. Blank before that | CONFIRMED [3] |
| Backup flight system | HUD unsupported when BFS is engaged (2005 handbook) | CONFIRMED [1] |

**Combiner shape** (for the 3D model), MEASURED/visual from [2] p.2.7-22: two stacked flat glass plates in a slim frame. The lower plate is a wide rectangle, the upper a trapezoid with chamfered top corners, leaning back. Below it is a grey control box: MODE switch on the left, big DIM-BRT knob in the centre, BRIGHT switch on the right.

---

## 3. Symbol inventory

Numbering follows JSC-23266 figure 2.12.1-1 [1]. Behaviour is CONFIRMED [1] unless tagged.

| # | Symbol | Shape | Behaviour | Removed |
|---|---|---|---|---|
| 1 | Boresight | Plus sign | Orbiter X axis. Fixed. Horizontal bar always parallel to the wings | Never |
| 2 | Runway overlay | 4-sided outline, plus centreline with a circle at each end | Real perspective, 1:1. 300 ft wide (91 m), up to 15,000 ft long (4572 m). Position comes from **navigation**, so nav error shows as an offset from the real runway | DCLT 1, WOW |
| 3 | Upper right window | Two lines of 5 large characters | Alerts: `CSS`, `MLSNV`, `B/F`. **Flash** for 5 s, then move to the situation line | WOW |
| 3 | Situation line | One line of 29 small characters, bottom centre | Steady text for alerts that persist beyond 5 s | WOW |
| 4 | Digital altitude | Number, rides with the VV | Main-gear wheels above runway. A large `R` alongside when radar altimeter is the source (below 5000 ft / 1524 m) | see 3.3 |
| 5 | GS indicator | Triangle pointing left, right of altitude tape | Altitude error against the guidance profile, "fly-to" | WOW, DCLT 2 |
| 6 | Altitude tape | Numbers alternating with ticks; fixed solid rectangle pointer | Moving tape, increases **upward** | WOW, DCLT 2 |
| 7 | FD / VV | Square (caged) or circle (uncaged), both with wings and a tail | See 4 | WOW |
| 8 | Attitude reference | Broken pitch lines every 5 deg | Rotates about FOV centre with roll; pitch is read at the boresight | WONG, DCLT 2 |
| 9 | Speedbrake scale | Horizontal line with 5 ticks | Actual above, command below | Stays after WOW |
| 10 | Lower left window | Mode word | See 5 | WOW |
| 11 | OGS / flare triangles | Two pairs of opposed triangles | See 6 | FNLFL if CSS |
| 12 | Nz | e.g. `1.2G` | Below and left of VV, moves with it. Range +9.9 to -5.1. Shown around the HAC | At PRFNL (see note) |
| 13 | Airspeed tape | Mirror of altitude tape | Moving tape, 0 to 500 kt. **Increases downward** | WOW, DCLT 2 |
| 14 | Digital airspeed | Number, rides with the VV | 1 kt steps | see 3.3 |
| 15 | Guidance | Diamond | See 4 | WOW, or FNLFL if CSS |
| 16 | Upper left window | `GEAR` / `GR` / `GR-DN` | See 5.2 | WOW |
| 17 | Deceleration | Vertical 5-tick scale, right side | Actual on the left, command on the right | Appears at WOW |

Nz note: [1] says it is "blanked at TAEM preflare". TAEM has a prefinal phase, not a preflare, and the OGS figure in [3] shows no Nz, so we read this as PRFNL.

There is **no heading tape or compass rose** on the HUD. The 17-item list and every figure omit it; heading is read on the HSI. (Magnetic heading is sent to the HUD electronics [5], but no figure shows it drawn.)

WOW = weight on main wheels. WONG = weight on nose gear.

### 3.1 Geometry table (degrees)

MEASURED from [1] figures 2.12.1-1/-2 unless noted. Those figures are labelled "not a valid flight configuration" (everything is lit at once) but the scale is self-consistent: the boresight is at +5.0 and the pitch lines are 5.0 apart.

| Element | Position (x, y) | Size |
|---|---|---|
| FOV clip circle | (0, 0) | radius 10.0. A clip limit, **not a drawn line** |
| Boresight cross | (0, +5.0) | 0.66 x 0.66 overall |
| VV circle | moves; caged at (0, 0) | ring diameter 0.55 |
| VV wings | rel VV | from ring edge to +/-0.9 to 1.0 |
| VV tail (up) | rel VV | from ring edge to +0.9 to 1.0 |
| FD square | (0, 0) | about 0.7 to 1.0 per side; same wings and tail |
| FOV-limited VV | at the limit | same symbol with an `X` in the ring. CONFIRMED [1] |
| Guidance diamond | moves | 0.59 tip to tip, both axes |
| Gamma / flare triangle | tips at rel VV x = +/-1.2, bases at +/-1.75, tips pointing **inward** (MEASURED [3] fig 5-25) | 0.52 long x 0.45 high |
| Digital airspeed | centre rel VV (-2.0, +0.8) | text |
| Digital altitude | centre rel VV (+2.1, +0.9) | text |
| Nz readout | centre rel VV (-2.1, -1.0) | text |
| Airspeed tape numbers | centred x = -5.6 | text |
| Airspeed tape ticks | x = -6.2 to -5.9 | 0.3 to 1.0 wide |
| Airspeed pointer | centre (-6.75, 0) | solid 0.65 x 0.3 |
| Altitude tape numbers | centred x = +5.8 | text |
| Altitude pointer | centre (+6.7, 0) | solid 0.63 x 0.3 |
| GS indicator | tip at x = +7.1, base x = +7.65, y moves | 0.52 x 0.45, tip points left |
| `R` flag beside tape | about (+7.5, -0.5), just under the GS indicator (MEASURED [3]) | one character |
| Tape visible height | about +/-4.3 | |
| Pitch line, inner dash | x = 3.3 to 3.8 each side | 0.5 |
| Pitch line, outer dash | x = 4.4 to 5.0 each side | 0.6 |
| Pitch line end tick | outer end, 0.2 long, **pointing toward the horizon** (up, for nose-down lines) | |
| Pitch label | above the right outer dash only | text, no minus sign (`10`, `15`, `20`) |
| Upper left window | x = -4.0 to -1.8, y = +3.4 to +3.85 | 5 characters |
| Upper right window | x = +2.65 to +5.0; line 1 y = +3.5 to +3.95, line 2 y = +2.35 to +2.8 | 2 x 5 characters |
| Lower left (mode) window | starts x = -3.7, y = -6.95 to -6.5 | 5 characters |
| Speedbrake scale | x = +0.05 to +2.95, y = -6.65 | 2.9 long; end ticks 0.55 tall, inner ticks 0.25 |
| Situation line | x = -4.6 to +4.9, y = -8.7 to -8.35 | 29 small characters |
| Decel scale (after WOW) | x = +5.15 to +5.7, y = +0.93 to +5.46 | 4.5 tall, tick spacing 1.13; end ticks wider |
| Digital groundspeed (after WOW) | right edge at x = -0.7, y = +5.0 to +5.45 | `G 160` |
| Large character | | 0.31 wide x 0.45 high, pitch 0.42 |
| Small character | | about 0.2 wide x 0.33 high, pitch 0.33 |

### 3.2 Tape formats

| | Airspeed | Altitude |
|---|---|---|
| Side | Left | Right |
| Direction | **Larger values lower on the tape** (250 above 260 above 270). MEASURED in [1][3][4][7], all agree | Larger values higher |
| Numbers | Every 10 kt, plus a tick every 5 kt. CONFIRMED [1] | 10,000 ft steps above 100,000; 1000 ft steps from 1000 to 100,000; 100 ft steps from 500 to 1000; 50 ft steps from 0 to 500. CONFIRMED [1] |
| Suffix | none | `K` above 1000 ft. In the figures some labels drop it (`17`, `16`, `15K`) |
| Scale | 3.1 deg per 10 kt. MEASURED [1] | 3.1 deg per 1000 ft in the 1000 ft band. MEASURED [1]. For the lower bands assume the same 3.1 deg per printed number (APPROX) |
| Range | 0 to 500 kt | 0 to 400,000 ft |

Why the airspeed tape is upside down: pitch down to go faster, so "down is faster" is a fly-to cue. That reasoning is ours (APPROX); the layout itself is well evidenced.

### 3.3 Digital readouts

Digital airspeed shows before WOW when altitude is **at or below 1000 ft, or DCLT 2 is selected** (CONFIRMED [1]). Treat digital altitude the same way (APPROX; the source gives no explicit rule).

Digital altitude is truncated, not rounded (CONFIRMED [1]):

| Height above runway | Step |
|---|---|
| 1000 to 32,767 ft | 200 ft |
| 400 to 1000 ft | 100 ft |
| 50 to 400 ft | 10 ft |
| 0 to 50 ft | 1 ft |

Crew technique worth teaching the player: match digital altitude to digital airspeed in the final flare: 40 ft / 240 kt, 30 / 230, 20 / 220 (CONFIRMED [2]). Real readings were 4 to 7 ft at touchdown because of radar altimeter error (CONFIRMED [1]).

---

## 4. Flight director, velocity vector, diamond

| Phase | Symbol | Motion |
|---|---|---|
| S-TRN, ACQ, HDG | **Square** with wings and tail | Fixed at FOV centre (0, 0), i.e. 5 deg below boresight. It is a steering reference only, not flight path |
| PRFNL onward (about 13,000 ft / 4 km) | **Circle** with wings and tail | True velocity vector: where the vehicle is actually going |

- Transition is automatic at TAEM prefinal. CONFIRMED [1][2]. The manual quotes 13 kft in a HUD warning.
- The handbook says the symbol uncages in **pitch** automatically, while the lateral axis can be caged or uncaged with the ATT REF pushbutton, useful in crosswinds. CONFIRMED [1]. For a game: uncage both, and offer lateral cage as an option.
- With VV active, the sideways gap between boresight and VV is the crosswind correction angle.
- VV limited by the FOV edge shows an `X` in its centre. CONFIRMED [1]
- The transition usually happens in a bank, so the symbol visibly "floats" toward the turn, and the diamond may jump sideways as roll guidance switches from HAC radius to centreline. CONFIRMED [1]

**Guidance diamond**

- Shows the direction to fly. Diamond above the FD: pitch up. Diamond left: roll left. CONFIRMED [4]
- Equivalent to the intersection of the ADI pitch and roll error needles. CONFIRMED [3]
- Clamped inside the FOV; **flashes while limited**. CONFIRMED [1]
- "Very small deflections can indicate a large error." CONFIRMED [4]. No scale factor found. APPROX starting point: 1 deg of HUD per 0.25 g pitch command error and per 10 deg roll error.
- Guidance is deliberately low gain. It will not drag you back onto the glide path after a bad preflare. CONFIRMED [1]
- Removed at FNLFL if flying CSS. Kept if on autoland. CONFIRMED [1]

**Where the VV sits on a nominal approach (DERIVED)**

| Phase | Pitch | Flight path | VV position in HUD | Horizon position in HUD |
|---|---|---|---|---|
| OGS | -13 deg | -20 deg | y = -2 | +18, out of view |
| Mid preflare | 0 | -10 | y = -5 | +5 |
| Inner glide slope | +4 | -1.5 | y = -0.5 | +1 |
| Touchdown | +8 | -0.5 | y = -3.5 | -3 |

Formula: `y = 5 + gamma - theta` for the VV, `y = 5 - theta` for the horizon (wings level). Pitch on the OGS is APPROX -12 to -14: a cockpit photo in [1] p.5-41 shows pitch 348 (-12), alpha 6.0, 304 KEAS, altitude rate -164 ft/s at 2105 ft.

---

## 5. Mode words and annunciations

### 5.1 Guidance descriptor (lower left)

Mnemonics CONFIRMED [1][4]. The task brief's guesses were right, plus three TAEM modes.

| Word | Phase | Nominal entry condition | Status |
|---|---|---|---|
| `S-TRN` | TAEM S-turn | Energy above the S-turn line. Rare | CONFIRMED [1] |
| `ACQ` | HAC acquisition | TAEM start, about Mach 2.5; 85,000 ft (25.9 km), 60 nm (111 km) from the runway | CONFIRMED [1][3] |
| `HDG` | Heading alignment | HAC tangency, 20,000 to 50,000 ft depending on turn angle | CONFIRMED [1][2] |
| `PRFNL` | Prefinal | Nearing the centreline, about 13,000 ft | CONFIRMED [1][2] |
| `CAPT` | Trajectory capture | 10,000 ft if errors are in limits; **forced at 5000 ft** | CONFIRMED [1] |
| `OGS` | Outer glide slope | Altitude error under 50 ft and gamma error under 2 deg, or gamma error under 2 deg for 4 s. Usually seconds after CAPT | CONFIRMED [1] |
| `FLARE` | Preflare + inner glide slope | 2000 ft (610 m) | CONFIRMED [1] |
| `FNLFL` | Final flare | 80 ft at the highest, forced at 30 ft, typically 50 ft | CONFIRMED [1] |

CAPT entry limits at 10,000 ft include gamma error +/-4 deg and 288 to 312 KEAS (CONFIRMED [1]).

### 5.2 Landing gear window (upper left)

| Text | Shown when | Style |
|---|---|---|
| `GEAR` | Gear still up, below 300 ft **and** below 300 KEAS | Flashing |
| `GR` | Gear in transit | Steady (APPROX) |
| `GR-DN` | All three down and locked | 5 s, then blank |

CONFIRMED [1]; the 300 ft and 300 KEAS values are mission-loadable. One figure in [1] prints `GR-ON`; the text and the Displays Reference Guide [7] say `GR-DN`. Nominal gear deploy is 300 +/-100 ft, about 20 s before touchdown, with roughly 1 s for doors and 3 s of travel (CONFIRMED [1]).

### 5.3 Alerts (upper right, then situation line)

| Text | Meaning |
|---|---|
| `CSS` | Manual (control stick steering) flight in all axes |
| `MLSNV` | Navigation is not using microwave landing system data: do not trust the runway overlay or diamond |
| `B/F` | Body flap not at trail |

Rules (CONFIRMED [3]): two at most in the upper right. `CSS` and `MLSNV` outrank `B/F`. They flash there; after 5 s they move to the bottom line and are steady.

### 5.4 Declutter

| Presses | Before touchdown | After touchdown |
|---|---|---|
| 0 | Everything | Everything |
| 1 | Runway overlay off | Attitude scales and horizon off |
| 2 | Tapes, GS indicator and pitch lines off. Digital airspeed and altitude forced on. **Horizon line stays when in view** | Boresight only |
| 3 | Boresight only | Back to full |
| 4 | Back to full | |

CONFIRMED [1][2][3]. Crews usually check the overlay against the real runway, then go to level 1 or 2. Level 2 was a common choice for the final approach (CONFIRMED [1]), and it makes a good default "clean" HUD.

---

## 6. OGS reference and flare triangles

**Fixed pair (OGS reference, "gamma reference")**

- Appears when the VV goes active at PRFNL. CONFIRMED [1]
- Marks a flight path of **-20 deg**, or **-18 deg** for vehicles over 222,000 lb (100,700 kg). CONFIRMED [1]
- It is world-referenced: draw at `y = 5 + gamma_ref - theta`. Laterally it stays with the VV.
- How to read it: triangles next to the aim point means on glide slope. Triangles short of the aim point means you are **low / shallow**: put the VV beyond the aim point until they come back, then return the VV to the aim point. CONFIRMED [1]

**Moving pair (flare index)**

| Altitude | Behaviour |
|---|---|
| About 3500 ft (1070 m) | Enters at the bottom of the FOV, rising |
| About 2000 ft (610 m) | Meets the fixed pair. **The fixed pair disappears** |
| 2000 ft down | Keeps rising. VV should stay between them: about a 1.3 g pull |
| FNLFL | Follows a sink-rate profile on autoland; removed in CSS |

CONFIRMED [1][5]. It is a function of **altitude only**, not of how well you are flying, so it is an open-loop cue.

**Flight software form** (CONFIRMED [5] p.825; the constants are mission loads and are not printed):

```
A. circle       gamma2 = asin((H_K2 - h)/RH) - 90
B. exponential  gamma2 = GAMMA_REF_2 - atan(TEMP * HDECAY / SIGMA)     GAMMA_REF_2 = -1.5
C. final flare  hdot_ref = HDOT_TD - |H_NO_ACC - h|/TAU ; gamma2 = atan(hdot_ref / Vx)
```

**Game constants (DERIVED).** Fitting A to "2000 ft at -20 deg" and "3500 ft at the bottom of the FOV (theta -15 = -28 deg)" gives `RH = 26,400 ft` (8047 m) and `H_K2 = 26,800 ft` (8169 m). Below 600 ft use `gamma2 = -1.5 - 5.4 * exp((h - 600)/300)`, which joins smoothly.

| h (ft) | 3500 | 3000 | 2500 | 2000 | 1700 | 1500 | 1200 | 1000 | 800 | 600 | 400 | 200 | 100 | 50 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gamma2 (deg) | -28.0 | -25.6 | -23.0 | -20.0 | -18.0 | -16.5 | -14.1 | -12.2 | -9.9 | -6.9 | -4.3 | -2.9 | -2.5 | -2.4 |

Cross-check: the guidance pull-up circle in [1] is tangent to the OGS at 1700 ft and joins the inner slope through an exponential starting 4562 ft (1390 m) before the threshold [4]. Solving that geometry gives a radius of 25,600 to 26,000 ft, within 3 percent of the HUD fit, and about 0.33 g incremental at 310 KEAS, matching the text.

---

## 7. Runway overlay

- Rectangle 300 ft wide, up to 15,000 ft long, drawn in true perspective; clip to the FOV, partial runways are allowed. CONFIRMED [1]
- Centreline runs from the **steep** aim point to the **shallow** aim point, a small circle at each. CONFIRMED [1]
- Steep (OGS) aim point: 7500 ft (2286 m) before the threshold, or 6500 ft (1981 m) for the close-in option. CONFIRMED [2]
- Shallow (IGS) intercept: 1000 ft (305 m) **past** the threshold. CONFIRMED [1]
- So the line extends out of the front of the runway toward you, about 8500 ft (2591 m) long. Circle diameter about 0.3 deg (MEASURED).
- Drawn from the nav state. Without MLS it can sit visibly off the real runway: a cheap, authentic difficulty knob.
- Visible through cloud: the manual describes the outline appearing in overcast at 9000 ft and matching the runway on breakout at 8000 ft. CONFIRMED [2]

---

## 8. Glide slope indicator, speedbrake, rollout scales

**GS indicator** (left-pointing triangle, right of altitude pointer)

- Fly-to: triangle **above** the pointer means you are below glide slope. CONFIRMED [4]
- Full scale +/-5000 ft (1524 m) down to 10,000 ft, then shrinks linearly to +/-500 ft (152 m) at 5000 ft and stays there. CONFIRMED [2][4]
- No tick marks. Full travel is about the tape half-height, 4.3 to 5 deg (MEASURED).

**Speedbrake scale**

- Horizontal, 5 equally spaced ticks: 0, 25, 50, 75, 100 percent. Ticks CONFIRMED [1]; labels are not drawn, percentages APPROX.
- **Actual**: plain triangle above the line, tip down. **Command**: arrow (triangle with a short stem) below the line, tip up. CONFIRMED [1][4]
- Difference over 20: the actual pointer **flashes**. CONFIRMED [1]
- Available through the whole approach and rollout. At touchdown the command goes full open.

**Rollout format after WOW**

| Item | Behaviour | Status |
|---|---|---|
| Boresight | Stays | CONFIRMED [1] |
| VV, tapes, runway, diamond, mode word, alerts | Blank at WOW | CONFIRMED [1] |
| Pitch lines | Stay until WONG, to help the derotation | CONFIRMED [1] |
| Digital airspeed | Jumps to the upper left of the boresight. Plain KEAS until WONG | CONFIRMED [1] |
| Digital groundspeed | `G` prefix added at WONG, e.g. `G 160` | CONFIRMED [1] |
| Decel scale, actual | Triangle on the left of the scale, tip right | CONFIRMED [1] |
| Decel scale, command | Arrow with stem on the right, tip left | CONFIRMED [1] |
| Command logic | Decel needed to stop **1000 ft (305 m) before the runway end**, capped at **16 ft/s2 (4.9 m/s2, 0.5 g)** | CONFIRMED [1][5] |
| Scale range | 0 to 16 ft/s2, 4 per tick, zero at the bottom | APPROX, inferred from the cap |

`a_cmd = min(16, V^2 / (2 * max(10, distance_to_end - 1000)))` in ft and ft/s. The 1000, 10 and 16 are CONFIRMED [5]; the formula is DERIVED.

Rollout targets the player should see on this scale (CONFIRMED [1]): brake below 140 kt groundspeed and past midfield, at 8 to 10 ft/s2 (2.4 to 3.0 m/s2, 0.25 to 0.3 g). Drag chute jettison at 60 kt groundspeed.

There is no wheel-speed readout; ground speed is the only speed shown after nosewheel touchdown.

---

## 9. State machine summary

| Element | S-TRN/ACQ/HDG | PRFNL | CAPT/OGS | FLARE | FNLFL (CSS) | WOW | WONG |
|---|---|---|---|---|---|---|---|
| Boresight | on | on | on | on | on | on | on |
| FD/VV | square, fixed | circle, free | circle | circle | circle | off | off |
| Diamond | on | on | on | on | **off** | off | off |
| Fixed triangles | off | on | on | until h = 2000 ft | off | off | off |
| Flare triangles | off | off | from about 3500 ft | on | **off** | off | off |
| Nz | on | **off** | off | off | off | off | off |
| Tapes, GS indicator | on | on | on | on | on | off | off |
| Digital speed/alt by VV | DCLT 2 | DCLT 2 | DCLT 2 | at or below 1000 ft | on | speed moves to boresight | `G` groundspeed |
| Runway overlay | if in FOV | on | on | on | on | off | off |
| Pitch lines, horizon | on | on | on | on | on | on | off |
| Speedbrake | on | on | on | on | on | on | on |
| Decel scale | off | off | off | off | off | on | on |

---

## 10. Head-down displays

### 10.1 Primary Flight Display (glass cockpit)

One 6.7 in (170 mm) square colour LCD per display, black/dark blue background. Layout read from the photo in [1] p.5-41 and [2] section 2.7:

| Zone | Content |
|---|---|
| Top left | `Pitch: CSS` / `R/Y: CSS` or `Auto` |
| Top right | `MM: 305`, `SB: Auto` |
| Left | KEAS tape, then alpha tape (green bar marks the allowed band). Mach box under them (`M/VR`) |
| Centre top | ADI ball: white above horizon, dark grey below. Digital R / P / Y at upper right (`R 000 P 348 Y 000`) |
| Right | Altitude tape (digital value with `R` when on radar altimeter; tape background is **yellow** below 2000 ft in the photo), then altitude rate tape |
| Bottom left | G-meter dial, -1 to +4 g, digital Nz. Shows deceleration after touchdown |
| Bottom centre | HSI, top half visible |
| Bottom right | Runway name and range box (e.g. `KSC15 2.4`), HAC-C range box, glide slope scale |

Text tapes and ADI rate pointers are white/green; **error needles are magenta** (CONFIRMED [2]).

The PFD airspeed tape in the photo reads 310 above 300, i.e. **normal** direction, opposite to the HUD tape.

**ADI in TAEM** (CONFIRMED [2]):

| Pointer | Meaning in TAEM | Full scale |
|---|---|---|
| Pitch error needle | Nz command error | 1.25 g (0.5 g on LOW); one tick = 0.25 g |
| Roll error needle | Roll command error | 25 deg (10 on LOW); one tick = 5 deg |
| Yaw error needle | Estimated sideslip | 2.5 deg |
| Top (roll rate) pointer, MED | Time to HAC intercept, then blank | 10 s |
| Right (pitch rate) pointer, MED | Glide slope altitude error | 5000 ft, 1000 ft from prefinal |
| Bottom (yaw rate) pointer, MED | HAC crosstrack error | 5000 ft, 1000 ft from prefinal |

Below 7000 ft the three pointers revert to body rates, 5 deg/s full scale. All needles are fly-to.

**HSI** (CONFIRMED [1][2]): compass card under a fixed lubber line; magenta course arrow at runway heading; green `H` pointer to HAC tangency (then runway), `C` pointer to HAC centre. Course deviation full scale 10 deg in TAEM, 2.5 deg on approach. Glide slope full scale 5000 ft, then 1000 ft. Range is distance to fly around the HAC. Upper-right number is delta azimuth, then HAC turn angle remaining.

### 10.2 VERT SIT 1 and 2 (altitude vs range)

| | VERT SIT 1 | VERT SIT 2 | Status |
|---|---|---|---|
| Altitude, top to bottom | 100,000 to 30,000 ft (30.5 to 9.1 km) | 30,000 ft to runway | CONFIRMED [3]; lower limit of 2 APPROX |
| Range, right to left | 70 to 10 nm (130 to 18.5 km) | not found | CONFIRMED [3] |
| Lines | Three: max dynamic pressure (upper left), nominal, max L/D (lower right) | same, converging at the bottom | CONFIRMED [4] |
| Printed KEAS, top to bottom | high 300, 255; nominal 255, 230; low 220, 190, 210 | high 315; nominal 255, 270, 290; low 210 | MEASURED [2] p.2.13-73 |

- The vehicle descends **right to left**.
- Shuttle bug: small orbiter silhouette plotted at altitude and range to go, **rotated to show descent angle**. Keep it on the middle line and parallel to it.
- Text block lower right: `SPD BK`, `CMD`, `NY`, `NY TRIM`, `AIL`, `RUD`, `TGT NZ`.
- `A/L` flashes when approach guidance takes over.

**Energy-over-weight scale** (vertical line at the right edge, CONFIRMED [2][4]):

| Mark, top to bottom | Meaning |
|---|---|
| `STN` | Above this, S-turn is commanded; pointer flashes |
| overbright tick | +8000 ft energy |
| short tick, `NOM` | Nominal energy |
| overbright tick | -4000 ft energy |
| hollow left arrow | Switch to straight-in HAC (`OTT ST IN`). Disappears inside 45 nm (83 km) |
| `MEP` | Switch to the minimum entry point (`SW TO MEP`); pointer flashes below it |

- Energy triangle on the **right** side of the line pointing left. Pitch (theta) triangle on the **left** side between `NOSE HI` and `NOSE LO`.
- Pointer inside the +8000 / -4000 band: guidance steers glide slope. Outside: it steers energy.
- Energy symbols blank below **20,000 ft** (6.1 km).

Energy height for the pointer: `E/W = h + V^2 / (2g)`.

### 10.3 HORIZ SIT (SPEC 50)

God's-eye view, CONFIRMED [2][4]:

- Orbiter symbol **fixed at the bottom, pointing up**; the world rotates and slides under it.
- HAC is a plain **circle**, its size the cone radius at the current altitude, so it **shrinks** as you descend.
- Runway end is a small circle; a line runs from it, tangent to the HAC, as the extended centreline.
- **Three predictor dots** (small circles) at 20, 40 and 60 s ahead. On the HAC, keep them just **inside** the circle.
- Scale expands as you get closer.
- Top bar, before HAC intercept: 3-2-1-0 countdown. A triangle appears, flashing, 20 s out and moves for the last 10 s. Zero is on the left for a left HAC, on the right for a right HAC.
- Top bar, on the HAC: radial error +/-5000 ft, +/-2500 ft from prefinal.
- Right bar: glide slope error +/-5000 ft, arrow pointer, rescales on final.
- HAC geometry: final radius 14,000 ft (4267 m), can shrink to 5000 ft (1524 m). Tangent to the centreline about 7 nm out at 12,000 ft (nominal), or 4 nm at 6000 ft (minimum entry point).

---

## 11. Forward windows and flight deck

Six forward panes, **W1 to W6, left to right facing forward** (CONFIRMED [8]). CDR has W1, W2, W3; PLT has W4, W5, W6. W3 and W4 are the front panes, separated by a wide centre panel (F1) rather than a thin post.

**Exact corner directions seen by the commander** (CONFIRMED [8] fig 3.28-5). Eye point is 26.5 in (0.673 m) aft of W3. Azimuth is from straight ahead, negative = left / outboard. 0 deg elevation is the figure's reference; we take it as the orbiter X axis (APPROX).

| Pane | Top outboard | Top inboard | Bottom inboard | Bottom outboard |
|---|---|---|---|---|
| W3 (front) | -18, +10 | +14, +10 | +15, -18 | -14.7, -19 |
| W2 (quarter) | -63, +7 | -26, +7 | -26, -21 | -61, -27.6 |
| W1 (side) | -103, +5.5 | -71, +6.3 | -75, -27.5 | -103, -18 |

(azimuth, elevation in degrees)

- W4, W5, W6 are the mirror image **from the pilot's seat**. From the CDR seat they are further off-axis: model the glass in 3D once and view it from either eye point rather than mirroring angles.
- Posts: W3 to W2 gap is about 8 to 11 deg wide; W2 to W1 is about 8 to 14 deg.
- **The windows are short and wide-set: only +10 deg of view above the nose and about -19 deg below.** The HUD circle (+5 to -15) fits inside W3 with little to spare.
- On the OGS (pitch -13, path -20) the aim point is 7 deg below the nose, comfortably in W3. At touchdown attitude (+8) the horizon is 8 deg below the nose and the runway still shows below it.
- Pane shapes: W3 is close to a rectangle; W2 and W1 have slanted lower edges that meet at a low point near the W1/W2 post.

| Glass | Value | Status |
|---|---|---|
| Panes per window | 3: outer 0.625 in (15.9 mm), centre 1.3 in (33 mm), inner 0.625 in | CONFIRMED [2] |
| Outer pane diagonal | 42 in (1.07 m) | CONFIRMED [2] |
| Inner and centre pane diagonal | 35 in (0.89 m) | CONFIRMED [2] |

The thickness gives deep window tunnels: draw a chunky inner reveal, not a thin frame.

**Panel map** (CONFIRMED [8] fig 2.2-2): glareshield F2 (left) and F4 (right) above F6 (CDR), F7 (centre), F8 (PLT); F5 and F9 at the outer corners; F1 between W3 and W4; centre console C1 to C7; overhead O1 to O20. The CDR HUD sits on the glareshield above F6, the PLT HUD above F8. Drag chute `ARM` / `DPLY` / `JETT` pushbuttons sit beside each HUD (CONFIRMED [1]); landing gear `ARM` and `DN` pushbuttons are on the same panels (location APPROX).

---

## 12. Landing lights and visual aids

### 12.1 PAPI, outer glide slope

- Four units in a row, **40 ft (12.2 m) apart**, perpendicular to the centreline. A full set at **7500 ft** (2286 m) and another at **6500 ft** (1981 m) before the threshold. CONFIRMED [1][9]
- Set angles, **left to right: 23, 21, 19, 17 deg**. A unit is red if you are below its angle, white if above. CONFIRMED [1]

| Your angle | Left to right | Meaning |
|---|---|---|
| Above 23 | W W W W | very high |
| 21 to 23 | R W W W | high |
| **19 to 21** | **R R W W** | **on the 20 deg slope** |
| 17 to 19 | R R R W | on slope for a heavyweight (18 deg) |
| Below 17 | R R R R | low |

- They lie on the extended centreline out in front of the runway, not beside it (at one overseas site, 170 ft offset). CONFIRMED [1]
- Intensity settings: day, dawn/dusk, night, each with bright and dim (KSC has no dawn/dusk dim). CONFIRMED [1]
- Do not confuse these with the 3 deg PAPI listed today for the same runway [10].

**Aim point markings:** nominal is a 100 x 200 ft rectangle (30 x 61 m; one figure in [2] shows 240 ft), close-in is a 110 x 240 ft triangle (34 x 73 m) that looks equilateral from the 20 deg slope. Edwards and White Sands have them. **KSC has none** (CONFIRMED [1]): at KSC the player has PAPIs only. Black on light lakebed, white on vegetation.

### 12.2 Ball-bar, inner glide slope

| Part | Layout | Status |
|---|---|---|
| **Bar** | 6 assemblies x 4 lamps = **24 red** 200 W lamps, 15 ft (4.6 m) apart in a line **outboard** from 200 ft (61 m) **left** of centreline; 2200 ft (671 m) past the threshold; 2 ft (0.6 m) high | CONFIRMED [1][9] |
| **Ball** | **3 white** 200 W lamps on one stand, 200 ft left of centreline, **1700 ft** (518 m) past the threshold; 15 ft (4.6 m) high | CONFIRMED [1] |
| Slope | (15 - 2) / 500 = **1.5 deg** | DERIVED, matches text |

| Player sees | Means |
|---|---|
| Ball **above** bar | Low |
| Ball on bar | On the 1.5 deg slope; 26 ft (7.9 m) threshold crossing |
| Ball **below** bar | High |

Because the bar extends outboard, the ball appears to slide left along the bar as you near touchdown. CONFIRMED [1]. Simple 3D placement of the lamps produces all of this for free; no special logic needed.

One source drawing [2] shows a 50 ft dimension on the bar without explanation; use the table above.

### 12.3 Xenon floodlights (night)

- **16 lights** at KSC, up to **1 billion candela each**, on flatbed trailers holding 8 each (two groups of four), at each end of the runway. CONFIRMED [9]
- **Only the end behind the landing orbiter is lit**, to avoid blinding the crew. CONFIRMED [9]
- Placed on both sides of the runway, raised, lighting the touchdown and rollout area from behind. CONFIRMED [1]
- Look: cold white, long orbiter shadow thrown down the runway, visible beams in humid air (APPROX, supported by NASA photo captions).
- For the game: 8 spotlights near the threshold, 4 each side, aimed down the runway, colour about 6000 K (APPROX).

### 12.4 Runway and approach lights, KSC 15/33

| Item | Value | Status |
|---|---|---|
| Runway | 15,001 x 300 ft (4572 x 91 m), 1000 ft (305 m) overruns | CONFIRMED [9][10] |
| Approach lights | ALSF-2, 2400 ft (732 m), both ends, sequenced flashers | CONFIRMED [10] (current listing) |
| ALSF-2 content | 49 green threshold lights, 9 red side-row bars (54 lamps), 144 steady white, 15 flashers running toward the runway | CONFIRMED [11] |
| ALSF-2 spacing | White 5-lamp bars every 100 ft; red side rows over the inner 1000 ft; crossbars at 500 and 1000 ft; flashers twice a second | APPROX (FAA standard) |
| Edge lights | High intensity, 85 ft (26 m) **outside** the runway edge | CONFIRMED [10] (current listing) |
| Edge spacing | 200 ft (61 m), white | APPROX |
| Centreline lights | 200 ft spacing over the middle 10,050 ft (3063 m). A later upgrade: leave them out for early missions | CONFIRMED [1] |
| Touchdown marks | Rectangles 200 x 40 ft (61 x 12 m), leading edge 2500 ft (762 m) from threshold | CONFIRMED [2] |
| Distance markers | Lighted, thousands of feet remaining | CONFIRMED [1][9] |
| Touchdown zone lights | None listed | CONFIRMED [10] |

Night approach note: at the start of preflare the vehicle is still about 13,000 ft (4 km) short of the threshold, so the picture is PAPIs close below, then black swamp, then the ALSF-2 and runway. Crews treat night approaches as instrument approaches; sink rate is not apparent until after preflare (CONFIRMED [2]).

### 12.5 Distances along track, threshold = 0

| Feature | Along track |
|---|---|
| Nominal PAPI / aim point | -7500 ft (-2286 m) |
| Close-in PAPI | -6500 ft (-1981 m) |
| Exponential flare start | -4562 ft (-1390 m) |
| ALSF-2 outer end | -2400 ft (-732 m) |
| Threshold | 0 |
| Inner slope ground intercept | +1000 ft (+305 m) |
| Ball | +1700 ft (+518 m) |
| Bar | +2200 ft (+671 m) |
| Nominal touchdown | +2500 ft (+762 m) |

---

## 13. Design notes

1. **Default to declutter 2 below 10,000 ft** for a cinematic view, with full symbology as the "simmer" option. It is what many crews flew.
2. **The square-to-circle change is a free tutorial beat.** Before it, chase the diamond. After it, put the circle on the aim point.
3. **The flare triangles are the core mechanic**: an authentic, moving, altitude-driven target that needs no invented UI.
4. **Guidance leaves you at 30 to 80 ft.** The hand-off to eyes-only at final flare is real and is good drama. Provide the ball-bar and the digital altitude as the remaining cues.
5. **Nav error as difficulty:** offset the overlay, diamond and fixed triangles together, light `MLSNV`, and force the player onto PAPI and ball-bar.
6. **Invert the airspeed tape** on the HUD only. Offer a "conventional tape" accessibility toggle; new players will misread it.
7. Glow: single-pass bright core plus soft bloom, additive blend, clipped to the 10 deg circle and to the combiner glass outline. Rendering at infinity means no parallax when the head bobs.

## 14. Open gaps

- FOV 20 deg is measured from two official drawings, not quoted in text.
- Diamond gain, decel scale range, VERT SIT 2 axis range and the flare constants (`H_K2`, `RH`, `HEXP`) are not printed in any source found.
- HUD phosphor colour is from photographs only.
- ALSF-2 and edge light data are from the present-day airport listing, not from a Shuttle-era document.

## Sources

1. JSC-23266 Rev B, *Flight Procedures Handbook: Approach, Landing and Rollout*, May 2005. https://www.ibiblio.org/apollo/Shuttle/Crew%20Training/Flight%20Procedures%20App%20Land%20Roll.pdf
2. USA007587 Rev A, *Shuttle Crew Operations Manual* (OI-32), sections 1.2, 2.7, 2.13, 7.4. https://www.ibiblio.org/apollo/Shuttle/Space%20Shuttle%20Crew%20Operations%20Manual%20OI-32.pdf
3. JSC-11542 Rev D, *Flight Procedures Handbook: Entry*, pp. 5-24 to 5-37, 5-100 to 5-120. https://www.ibiblio.org/apollo/Shuttle/JSC-11542,%20Rev.D%20-%20Flight%20Procedures%20Handbook%20-%20Entry.pdf
4. USA005512, *Entry, TAEM and Approach/Landing Guidance Workbook*, sections 3 and 4. https://www.ibiblio.org/apollo/Shuttle/Crew%20Training/Entry,%20TAEM%20and%20Approach%20Workbook.pdf
5. STS 83-0020V3-34, *Displays and Controls Appendices* (flight software requirements), F.4.108 and F.4.252, December 2007. https://www.ibiblio.org/apollo/Shuttle/sts83-0020v3-34%20-%20Displays%20and%20Controls%20Appendices.pdf
6. USA006082 Rev B, *Star Tracker / HUD / COAS Workbook*, section 7. https://www.ibiblio.org/apollo/Shuttle/Crew%20Training/S-TRK%20HUD%20COAS%20Workbook.pdf
7. *Orbiter Displays Reference Guide* (OI-34), p. 15. https://www.ibiblio.org/apollo/Shuttle/Orbiter%20Displays%20Reference%20Guide%20OI-34.pdf
8. JSC-12770, *Shuttle Flight Operations Manual Vol. 12, Crew Systems*, figs 2.2-2 and 3.28-5. https://www.ibiblio.org/apollo/Shuttle/46635652-Shuttle-Flight-Operations-Manual-Vol-12-Crew-Systems.pdf
9. NASA KSC fact sheet, *Landing the Space Shuttle Orbiter at KSC*, 2000. https://webharvest.gov/peth04/20041030060047/http:/www-pao.ksc.nasa.gov/kscpao/nasafact/pdf/LandingSSatKSC-2000.pdf (2006 edition: https://www3.nasa.gov/centers/kennedy/pdf/167415main_LandingatKSC06.pdf)
10. AirNav, KTTS runway data (from FAA records, current). https://www.airnav.com/airport/KTTS
11. FAA, *Approach Lighting Systems*. https://www.faa.gov/about/office_org/headquarters_offices/ato/service_units/techops/navservices/lsg/als
