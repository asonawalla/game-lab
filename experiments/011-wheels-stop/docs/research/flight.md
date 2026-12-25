# Track A - Orbiter vehicle and flight technique

Status tags used on every number:

- **C** = CONFIRMED: read directly in the cited source. `[..]` = source key, table at the bottom.
- **C-fig** = CONFIRMED but read off a chart by eye, so about +/-5% reading error.
- **D** = DERIVED: computed here from confirmed numbers. Treat as APPROX.
- **A** = APPROX: general knowledge, not confirmed by a source opened in this research.

Units: KEAS = knots equivalent airspeed, KGS = knots ground speed. 1 kt = 0.5144 m/s, 1 ft = 0.3048 m, 1 klb = 453.6 kg. Dynamic pressure `q[psf] = 0.003389 * KEAS^2`.

Best single source: **JSC-23266 Rev B (May 2005), Approach, Landing and Rollout Flight Procedures Handbook** `[ALH]`. If anything conflicts, prefer it for a post-2005 game setting.

---

## 0. Quick-start numbers for the sim

| Item | Value | Tag |
|---|---|---|
| Default landing weight | 205,000 lb (93,000 kg) | D, fleet mean about 204,700 lb |
| Light / heavy breakpoint | 220,000-222,000 lb (99.8-100.7 t) | C [ALH] uses both figures |
| Outer glide slope (OGS) | 20 deg light, 18 deg heavy | C [ALH] |
| OGS speed | 300 KEAS (555 km/h EAS), q = 305 psf (14.6 kPa) | C [ALH] |
| OGS sink rate | about 185 ft/s (56 m/s, 11,100 ft/min) | C [ALH] |
| Aim point | 7,500 ft (2,286 m) short of threshold; close-in 6,500 ft (1,981 m) | C [ALH] |
| Preflare start | 2,000 ft (610 m) AGL, about 1.3 g | C [ALH] |
| Gear | arm 2,000 ft, down at 300 +/-100 ft (91 +/-30 m) | C [ALH] |
| Inner glide slope (IGS) | 1.5 deg, sink about 12 ft/s (3.7 m/s) | C [ALH] |
| Final flare | starts 30-80 ft (9-24 m), typically 50 ft | C [ALH] |
| Touchdown | 195 KEAS light / 205 heavy, 2,500 ft (762 m) past threshold, 2-3 ft/s | C [ALH] |
| Tail scrape | 14.6 deg pitch on the ground (body flap in trail) | C [ALH] |
| Chute / derotate / jettison | 195 KEAS / 185 KEAS / 60 KGS | C [ALH] |
| 10,000 ft to touchdown | about 75 s | C [ALH] |
| 3,000 to 500 ft; 500 ft to surface | about 16 s; about 23 s | C [ALH] |

---

## 1. Vehicle

### 1.1 Dimensions and mass

| Item | Imperial | SI | Tag |
|---|---|---|---|
| Length overall | 122.17 ft | 37.24 m | C [NR81] |
| Wingspan | 78.06 ft (936.68 in) | 23.79 m | C [NR81][RSS] |
| Height on static gear | 56.58 ft | 17.25 m | C [NR81] |
| Height, gear up, belly to fin tip | 46.33 ft | 14.12 m | C [NR81] |
| Wing reference area S | 2,690 ft^2 | 249.9 m^2 | C [RSS][AC] |
| Mean aerodynamic chord | 474.81 in (39.57 ft) | 12.06 m | C [RSS][STI] |
| Aspect ratio / LE sweep | 2.265 / 81 deg glove, 45 deg wing | | C [RSS] |
| Reference body length | 107.5 ft (1,290.3 in) | 32.8 m | C [AC][STI] |
| Vertical tail area | 413.25 ft^2 | 38.4 m^2 | C [AC] |
| Design landing-weight range (I-loads) | 190,000-248,000 lb | 86.2-112.5 t | C [ALH] |
| Lightest / heaviest end-of-mission to date (2005) | about 187,000 / 235,000 lb | 84.8 / 106.6 t | C-fig [ALH] fig B.2-2 |
| Pitch inertia Iyy (at 184,000 lb) | 6.38e6 slug-ft^2 | 8.65e6 kg-m^2 | C [STI] |
| Roll / yaw inertia Ixx / Izz | about 0.9e6 / 6.7e6 slug-ft^2 | 1.2e6 / 9.1e6 kg-m^2 | A |
| CG limits (Xo station) | 1,075.2-1,109 in | 64.9-67.5% body length | C [ALH] |

### 1.2 Control surfaces

| Surface | Deflection | Rate limit (3 hydraulic systems) | Tag |
|---|---|---|---|
| Elevons (4) | -35 (up) to +20 deg hardware; software -33 to +18 | 20 deg/s (30 deg/s listed below 600 ft/s TAS) | C [RSS][ALH] |
| Rudder | +/-22.8 deg | 14 deg/s (12 with one system out, 7 with two out) | C [RSS][ALH] |
| Speedbrake | 0-87.2 deg hardware; software full open = 98.6, minimum 15 | opens 6.1 deg/s, **closes 10.86 deg/s** | C [RSS][ALH] |
| Body flap | -11.7 to +22.55 deg; "trail" = 34% = 0 deg | slow trim device | C [RSS][ALH] |

Speedbrake "percent" (cockpit) and "degrees" (handbook) are used almost interchangeably. One 0-100 scale is fine in the game.

### 1.3 Gear geometry and eye point

| Item | Imperial | SI | Tag |
|---|---|---|---|
| Main gear station | Xo 1,172.3 in | | C [ALH] sec 4.10 |
| Main gear aft of CG | 63-97 in (5.3-8.1 ft) | 1.6-2.5 m | D |
| Pilot station | Xo about 469 in | | C-fig [STI] fig A-1 (label read as pilot station) |
| **Pilot ahead of main gear** | about 58.6 ft | 17.9 m | D |
| Pilot ahead of CG | about 51-53 ft | 15.5-16.3 m | D |
| Wheelbase | about 65-66 ft | about 20 m | D, scaled from [RSS] drawing |
| Main gear track (centre to centre) | about 22.7-22.9 ft | about 6.9-7.0 m | D, scaled from [RSS]; 22.67 ft is the commonly quoted figure (A) |
| Static attitude, all wheels down | about 3.5-4 deg **nose down** | | D, "static ground line" in [RSS] |
| Eye height above main wheels: theta 0 / touchdown (8 deg) / rolled out | about 24 / 32 / 20 ft | 7.3 / 9.8 / 6.1 m | D, drawing scale, +/-2 ft |
| Main tyres / nose tyres | 4 x 44.5x16 in / 2 x 32x8.8 in | 1.13 m / 0.81 m dia. | A (secondary source) |

Camera consequence: at main-gear touchdown the pilot's eyes are roughly 32 ft up and 59 ft ahead of the wheels. The cockpit stays high while the wheels touch, then drops about 12 ft during derotation.

**Tail scrape:** 14.6 deg `[ALH]` C; the SCOM figure rounds to 15 deg `[SCOM]` C. Nominal touchdown alpha is about 8 deg `[GW]` C. Handbook margin: at least 4 s, about 5 s nominal, of flying time (about 22 kt) between target touchdown speed and scrape speed C.

---

## 2. Aerodynamics

### 2.1 Low-speed model (Mach 0.6 and below) - recommended for code

Trimmed equations published for the orbiter `[STI]` appendix A (alpha in degrees, reference area 2,690 ft^2, out of ground effect, speedbrake closed) C:

```
CL = 0.0194 + 0.0516*alpha
CD = 0.0642 - 0.00104*alpha + 0.000560*alpha^2
elevon_trim_deg = 2.985 + 0.2166*alpha
untrimmed: CL = -0.0361 + 0.0476*alpha + 0.0186*elevon      (elevon + = trailing edge down)
```

| alpha deg | CL | CD | L/D | Tag |
|---|---|---|---|---|
| 0 | 0.02 | 0.064 | 0.3 | D |
| 2 | 0.12 | 0.064 | 1.9 | D |
| 4 | 0.23 | 0.069 | 3.3 | D |
| 6 | 0.33 | 0.078 | 4.2 | D |
| 8 | 0.43 | 0.092 | 4.7 | D |
| 10 | 0.54 | 0.110 | **4.9** | D |
| 12 | 0.64 | 0.132 | 4.8 | D |
| 14 | 0.74 | 0.159 | 4.7 | D |
| 16 | 0.85 | 0.191 | 4.4 | D |

Cross-check: Approach and Landing Test flight data at Mach 0.4 peak at L/D about 4.75 near CL 0.5, against 5.1 predicted `[ALT]` fig 4-20 C-fig. The crew cue card puts subsonic best L/D at alpha 10-11 deg `[ALH]` C. No stall break appears below 16-18 deg in the data. The practical limits are tail scrape and running out of energy.

Caveat: `[STI]` labels its equations "gear down", yet they match the ALT gear-up curve. Use them as the clean model and add the gear increment below.

### 2.2 Increments

| Effect | Value | Tag |
|---|---|---|
| Speedbrake dCD above closed | 25 deg +0.009; 33 +0.016; 43 +0.021; 50 +0.030; 68 +0.047 | C-fig [ALT] fig 4-21, re-zeroed to closed |
| Speedbrake fully open (87 deg) | about +0.066 | A, extrapolated |
| Landing gear drag (axial coefficient dCA) | +0.019 to +0.022, nearly constant with alpha; the single flight points scatter 0.016-0.021 | C-fig [ALT] fig 4-23 |
| Gear equivalent | same drag as about 40 deg more speedbrake | C [ALH] |
| L/D as gear extends (alpha about 7) | 4.5 falling to about 3.4 | C-fig [ALH] fig 4.5.2-1 |
| Ground effect dCL (wheel height) | about +0.11 at 0 ft; +0.08 at 3 ft; +0.07 at 4 ft; +0.03 at 9 ft; +0.01 at 17 ft; 0 above about 20 ft (Free Flight 4) | C-fig [ALT] fig 4-22 |
| Ground effect dCD | about +0.01 or less; called negligible in [ALTP] | C |
| Ground effect overall | L/D up about 25%, "powerful", exponential with height | C [ALH] |
| Up-elevon lift loss | about 2,000 lb per degree, immediately | C [ALH] |

### 2.3 Does the model reproduce the real aeroplane? (D)

| Check | Model | Documented |
|---|---|---|
| Speedbrake to hold 300 KEAS, 205 klb, 20 deg | 49 deg | about 62 deg (fig B.2-2) |
| OGS sink rate | 190 ft/s | about 185 ft/s |
| OGS pitch attitude | -15.8 deg | about -14 deg [GW] |
| Decel, gear down, 230 KEAS | 4.7 kt/s | "just over 4 KEAS/s" |
| Touchdown alpha at 195 KEAS | 8-9 deg | about 8 deg |

Good enough for a sim-cade. To match trimmed speedbrake better, lower CD0 by about 0.008.

### 2.4 Transonic and supersonic

| Mach | Flown L/D | Notes | Tag |
|---|---|---|---|
| 0.35-0.55 | 4.1-4.3 | as flown, with speedbrake activity | D from [FEF] fig III-11 (dL/D divided by percent dL/D) |
| 0.65 | 3.5 | | D |
| 0.75 | 3.0 | | D |
| 0.85-0.95 | 2.2-2.4 | sharp drag rise | D |
| 1.05-1.15 | 1.8 | | D |
| 1.25-1.95 | 1.65-1.75 | | D |

- Flight L/D was 5-10% better than predicted below Mach 1 `[AC]` C.
- Supersonic CL is about 0.33 at alpha 12-14 deg at Mach 2.5 / 83,000 ft (D, level-flight balance), so lift slope is about 0.026/deg.
- At Mach 1.5 the orbiter diverges in pitch at alpha 15 deg, "only a few degrees above nominal" `[GW]` C.
- Supersonic speedbrake acts mainly as a trim device: 80 deg at Mach 10, closing to 65 deg at Mach 3.2, then on a Mach schedule until 0.95 `[GW]` C.

### 2.5 Speed limits (Mach < 1)

| Limit | Value | Tag |
|---|---|---|
| Flight-control certified | 375 psf = 333 KEAS | C [ALH] |
| Flight-rule limit (Vne) | 350 psf = 321 KEAS | C [ALH] |
| Gear door limit | 330 psf = 312 KEAS | C [ALH]; KEAS is D |
| Minimum (best L/D, clean, no wind) | about 215 KEAS light, 230 KEAS heavy | C [ALH] |
| Load factor | 2.5 g at or below 211 klb; above that 4.563 - 9.778e-6 * W(lb) | C [FR] |

---

## 3. TAEM and the HAC

### 3.1 Timeline (all C `[ALH]` sec 5.3.6 unless noted)

| Event | Altitude | Speed | Range | Time |
|---|---|---|---|---|
| TAEM interface | 82,000-85,000 ft (25-26 km) | Mach 2.5 (2,500 ft/s) | 60 nm (111 km) | about 5.5 min before touchdown [KSC] |
| Subsonic; CDR takes CSS | 50,000 ft (15.2 km) | Mach 1.0 | 25 nm (46 km) | 5:00 before wheels stop |
| HAC intercept (typical) | 40,000 ft (12.2 km) | Mach 0.83 | 20 nm (37 km) | 4:10 |
| 270 deg to go | 38,000 ft (11.6 km) | | | |
| **180 deg to go** | 28,000 ft (8.5 km) | | | |
| **90 deg to go** | 20,000 ft (6.1 km) | 275 KEAS | 9 nm (17 km) | 2:45 |
| Rollout on final | 12,000 ft (3.7 km) | 300 KEAS | 41,500 ft to Waypoint 2, about 7 nm | 2:00 |
| A/L interface | 10,000 ft (3.0 km) | 300 KEAS | about 6 nm | about 75-86 s before touchdown |
| Preflare | 2,000 ft (610 m) | 300-310 KEAS | 14,000 ft to Waypoint 2 | 1:12 |
| Final flare | 30-80 ft | about 240 KEAS | just before threshold | 0:48 |
| Touchdown | 0 | 195 KEAS | 2,500 ft down runway | 0:38 |

Waypoint 2 = 1,000 ft past the threshold. Rule of thumb: the orbiter loses 8,000-10,000 ft per 90 deg of turn (from the table); a flown STS commander quotes about 12,000 ft per 90 deg and over 12,000 ft/min `[PRE]`.

### 3.2 HAC geometry

- Inverted cone; ground track is a tightening spiral. It was a cylinder/circle through STS-4 C `[ALH]`.
- Guidance radius runs from about 4.5 nm (27,300 ft, 8.3 km) down to about 2.3 nm (14,000 ft, 4.3 km) C `[ALH]`. The HSI simplifies it to a 15,500 ft (4.7 km) cylinder C.
- Suggested code form: `R = 14000 + k*psi^2` ft, reaching about 27,000 ft at 360 deg (A).
- Tangent to final at the entry point:
  - **NEP** (nominal): 7 nm from threshold, about 12,000 ft C `[GW]`.
  - **MEP** (minimum): 4 nm, about 6,000 ft; subtract 5,000 ft from the altitude rules of thumb C `[GW]`.
- **Overhead** (default): cross the extended centreline, turn 180-360 deg. **Straight-in**: same side, always under 180 deg C `[GW]`.
- Intercept altitude varies from 50,000 ft (360 deg turn) to 20,000 ft (90 deg) C `[SCOM]`.
- Energy bought back: straight-in saves about 13 nm on a 270 deg turn; MEP about 3 nm C `[SCOM]` (figure text partly garbled by OCR).
- HAC automatically shrinks if very low, but not with under 90 deg to go C `[GW]`.
- S-turn (energy dump): only if range > about 26 nm and turn < 200 deg; ends at +10,000 ft energy C `[GW]`.

### 3.3 Bank and load limits

| Phase | Bank command limit | Tag |
|---|---|---|
| Supersonic | 30 deg (limits sonic boom footprint) | C [GW] |
| Subsonic acquisition / S-turn | 50 deg | C |
| On the HAC and prefinal | 60 deg, nominal about 42-45 deg | C [ALH][SCOM] |
| OGS above 7,500 ft | 45 deg | C [ALH] |
| Below 7,500 ft | 20 deg | C [ALH] |

- Typical max on the HAC is 1.6-1.7 g; guidance adds no more than +/-0.5 g to equilibrium C `[ALH]`.
- A HAC cannot be flown at 30 deg of bank C `[GW]`.

### 3.4 Prefinal and A/L capture box

Prefinal starts about 8 nm out (NEP), or 5 nm (MEP), or below 7,000 ft C. Transition to A/L happens when **all** are met, otherwise it is forced at 5,000 ft C `[ALH]`:

| Error | At 10,000 ft | At 5,000 ft |
|---|---|---|
| Flight path angle | < 4 deg | < 0.5 deg |
| Crossrange | < 1,000 ft (305 m) | < 100 ft (30 m) |
| Altitude | < 1,000 ft (305 m) | < 50 ft (15 m) |
| Airspeed | 288-312 KEAS | 288-312 KEAS |

This table is a ready-made scoring gate.

---

## 4. Approach and landing

### 4.1 Outer glide slope and visual aids

- Slope 20 deg (light) or 18 deg (heavy), 300 KEAS, pitch holds the slope, speedbrake holds the speed C `[ALH]`.
- **PAPI** at 7,500 ft and 6,500 ft short of the threshold, four lights set at 23, 21, 19, 17 deg. On 20 deg: two white, two red. On 18 deg: three red, one white C `[ALH]`.
- Aim-point ground marks: rectangle 100 x 200 ft (nominal), triangle 110 x 240 ft (close-in). **KSC has none**; White Sands and some Edwards runways do C `[ALH]`.
- Close-in aim point is for strong headwind or low energy; used on about a quarter of missions through STS-97 C `[ALH]`.

### 4.2 Preflare to touchdown

| Step | Value | Tag |
|---|---|---|
| Open-loop pull-up | 2,000 ft (610 m) | C [ALH] |
| Closed-loop 1.3 g circle | from 1,700 ft (518 m); real load about 0.33 g above 1 | C [ALH] |
| Pitch rate | about 1 deg/s, from -14 deg to about the horizon | C [GW] |
| Speed peak | about 310 KEAS near 1,300 ft, because the speedbrake has closed | C [ALH] |
| Transition to IGS | about 176-200 ft | C [GW][ALH] |
| Speed at gear call (300 ft) | about 282 KEAS (HUD example) | C [GW] |
| IGS | 1.5 deg, aimed 1,000 ft past threshold, about 8 s nominal, 5 s minimum | C [ALH] |
| Speed at 100 ft | about 212 KEAS (HUD example) | C [GW] |
| Decel on IGS, gear down | just over 4 KEAS/s; 90 ft of runway per knot | C [ALH][SCOM] |
| Final flare trigger | normally 50 ft; limits 80 and 30 ft | C [ALH] |
| Flare sink schedule | linear: 13 ft/s at 52 ft to 3 ft/s at 2 ft | C [ALH] |
| Threshold crossing | 20-30 ft (6-9 m) main wheels | C [ALH] |
| Last 5 ft | can lose up to 15 kt | C [ALH] |

**Ball-bar** (IGS aid): red bar 2,200 ft and white ball 1,700 ft past the threshold, 200 ft left of centreline. Ball on bar = on slope; ball below bar = high; ball above bar = low C `[ALH][GW]`.

### 4.3 Landing gear

- Arm at 2,000 ft; down at 300 +/-100 ft; never later than 200 ft per SCOM C.
- Animation: 1 s door delay + 3 s extension = 4 s aerodynamic; about 20 s from gear call to touchdown; must be locked at least 5 s before touchdown C `[ALH]`.
- Pyros fire if hydraulics do not move the gear within 1 s C.
- 100 ft change in deploy height = about 250 ft of touchdown distance C.
- Gear cannot be retracted in flight (A).
- STS-1 to STS-4 used 270 KEAS as the cue; altitude replaced it from STS-5 C.

### 4.4 Touchdown targets and limits

| Weight | Nominal speed | Short-field option |
|---|---|---|
| < 200 klb (90.7 t) | 195 KEAS (185 acceptable on low-energy days) | 185 KEAS |
| 200-220 klb | 195 KEAS | 185 KEAS |
| 220-245 klb (99.8-111 t) | 205 KEAS | 195 KEAS |
| > 245 klb | 205 KEAS | 205 KEAS at 1,500 ft |

All C `[ALH][SCOM]`. Nominal point 2,500 ft; SCOM asks for 2,000-3,000 ft.

| Limit | Value | Tag |
|---|---|---|
| Speed tolerance | +5/-10 kt [ALH]; +5/-15 kt [SCOM] | C |
| Sink rate goal | 2-3 ft/s (0.6-0.9 m/s) | C |
| Sink rate design limit, no crosswind | 9.6 ft/s (2.9 m/s) up to 211 klb, falling linearly to 6.0 ft/s (1.8 m/s) at 240 klb and above | C-fig [ALH] fig 4.7.2-2 |
| Same, 20 kt crosswind | 6.0 ft/s to 211 klb, falling to 5.0 ft/s at 240 klb | C-fig |
| Main strut load / nose gear load | 207,000 lb per strut / 90,000 lb | C |
| Tyre speed, main / nose | 225 KGS (116 m/s) / 217 KGS; planning limit 214 KGS | C |
| Minimum energy | target speed must still exist 1,000 ft past threshold | C |
| Nose slapdown rate | < 8.5-11.5 deg/s | C |
| Lateral | crab all the way to touchdown, no decrab; zero drift | C |

**Fleet history** (parsed here from `[SSMS]`, about 130 landings; treat as D):

| | Mean | Range |
|---|---|---|
| Touchdown distance | 2,270 ft (692 m) | 169 ft (STS-39) to 6,053 ft (STS-1) |
| Speed | 200 KEAS | 155 (STS-28) to 222 |
| Ground speed | 201 KGS | 156 to 233 (STS-3) |
| Sink rate | 1.9 ft/s (0.6 m/s); [ALH] gives 2.0 through STS-89 (C) | up to about 6 ft/s; [ALH] max 5.7 on STS-3 (C) |
| Rollout | 9,240 ft (2,816 m) | 6,015 ft (STS-28) to 13,737 ft (STS-3) |

### 4.5 Speedbrake auto logic

| Phase | Logic (all C `[ALH][GW]`) |
|---|---|
| Mach > 0.95 | fixed schedule vs Mach, about 65 deg |
| Mach 0.95 to 14,000 ft | controls **energy**: above nominal opens past 65, below nominal closes |
| 14,000 to 9,000 ft | linear blend from energy to airspeed |
| 9,000 to 3,000 ft | controls 300 KEAS; opens early if accelerating; mid value about 65 |
| **3,000 ft** | one "smart" retract to a computed value, limits 15 to 80 |
| **500 ft** | one adjustment for wind and density altitude, max 50 (80 for short field) |
| Weight on wheels | full open |
| Wheels stop | closed |

Sensitivities for the 3,000 ft computation, slopes read from fig 4.4.3-1 (C-fig):

| Input | Effect on touchdown point |
|---|---|
| Wind | about 85 ft per knot (tailwind long, headwind short) |
| Speed error at 3,000 ft | about 74 ft per KEAS |
| Density altitude | about 230 ft per 1,000 ft |
| Speedbrake setting | about 80 ft shorter per degree above 15 |
| Close-in aim point / short-field option | +1,000 ft added to the energy sum (C, text) |

Code recipe (D): `excess_ft = sum of effects; SB = clamp(15 + excess_ft/80, 15, 80)`.

A real example call: "Three thousand, speed brake 35 percent" `[PRE]`. A command of 15 means there may be no energy margin left.

---

## 5. Rollout

| Step | Value | Tag |
|---|---|---|
| Attitude hold | about 8 deg alpha after main touchdown, speedbrake full open | C [ALH] |
| Chute arm + deploy | 195 KEAS, both buttons together; not above 230 KEAS or below 80 KGS | C |
| Chute timeline | mortar +1 s; reefed 40% at +2.5 s; full 40 ft (12.2 m) at +6 s | C |
| Shear pin | releases at 105,000-125,000 lb; load passes 100,000 lb above 205 KEAS | C |
| Derotate | 185 KEAS, never after about 175; beep trim commands 1.5 deg/s, flight average 2.1 deg/s | C |
| Nose touchdown | about 140 KEAS design profile; about 160 kt per KSC fact sheet | C, sources differ |
| Peak decel | 11-13 ft/s^2 (0.34-0.40 g) at chute disreef | C |
| Whole-rollout average decel | about 6.2 ft/s^2 (0.19 g) | D, from fleet mean 201 KGS and 9,240 ft |
| Coast decel (no chute, no brakes) | no figure found; decel is lowest near 4 deg pitch, then rises until the nose touches | C for the trend [ALH] |
| Braking | after midfield **and** below 140 KGS, 8-10 ft/s^2 (0.25-0.3 g); crews average 110 KGS with chute | C |
| Maximum braking | if 5,000 ft (1,524 m) remain and speed > 140 KGS | C |
| Chute jettison | 60 +/-20 KGS, never below 40 | C |
| Ease off brakes | 40 KGS, below 6 ft/s^2; antiskid drops out at 9-14 KGS | C |
| Wheels stop | typically 9,000-11,000 ft (2.7-3.4 km) down the runway | C |
| Chute benefit | about 1,000 ft shorter | C |
| Brake energy limit | 42M ft-lb per wheel (57 MJ) normal, 82M aborts | C |

- Below theta 0 the wing pushes **down**, so main gear load peaks just before the nose touches C `[GW]`.
- Crosswind response reverses: in two-point attitude the orbiter drifts downwind; once the nose wheel is down it weathervanes into wind C `[ALH]`.
- Blown tyre: turns toward the failed side C `[SCOM]`.
- HUD switches from airspeed to ground speed at nose-gear touchdown, and shows decel C `[ALH]`.

---

## 6. Winds and weather

| Limit | Value | Tag |
|---|---|---|
| Crosswind, day | 15 kt (7.7 m/s) peak | C [FR][ALH] |
| Crosswind, night, or very long mission | 12 kt (6.2 m/s) peak | C [FR] |
| Crosswind, one APU failed before deorbit | 10 kt | C [FR] |
| Nominal chute deploy | crosswind 15 kt or less | C |
| Headwind | 25 kt (12.9 m/s) peak | C |
| Tailwind | 10 kt average, 15 kt peak | C |
| Handling in simulator | good to about 12 kt, moderate at 15-17.5, poor at 20-25 | C [FR] |
| Cloud at KSC, go/no-go | no more than 25% below 8,000 ft; visibility 5 miles; no rain or storms within 30 nm | C [KSC] |

DEL PAD wind levels read up to the crew: 50k, 38k, 28k, 20k, 12k, 7k, 3k, 1k, surface C `[ALH]`. These suit a layered wind model.

---

## 7. Control feel

- **CSS is a rate command system** with attitude hold. Stick out of detent = pitch or roll rate; stick centred = rates go to zero. "Crisp response and essentially deadbeat damping" C `[SCOM]`.
- AUTO flies the same guidance. Real crews took CSS at about Mach 1 and hand-flew to the ground; autoland was never used to touchdown (first half C `[GW]`, last clause A).
- Pitch stick shaping, ALT-era, detent about 1.15 deg C `[PIOS]`: `rate_cmd[deg/s] = 0.4 * (0.36 + 0.0484*|d|) * d`, d = stick degrees. That gives about 1.2 deg/s at 5 deg and 3.4 deg/s at 10 deg (D).
- Turn coordination is automatic; no pedal needed before touchdown C `[SCOM]`.
- **Lags:** stick to elevon about 40 ms; to CG motion about 80 ms; **to flight path 1-2.5 s**; HUD about 1 s behind C `[ALH]`.
- **Backwards initial response:** pulling back near the ground first pushes the wheels *down* for about 0.5 s because up-elevon kills lift. The cockpit feels almost nothing because it sits near the rotation centre C `[ALH]`.
- PIO compensator: stick inputs faster than about 1 Hz are progressively faded, possibly to zero C `[ALH]`.
- Body flap: auto, moves to trail at A/L; no gameplay needed beyond a callout C.

### PIO history

| Event | What happened | Tag |
|---|---|---|
| ALT Free Flight 5, 26 Oct 1977 (date A) | Pitch oscillation for the last 8 s while chasing sink rate. Elevons hit the 20 deg/s limit, which also blocked roll control. Touched down softly, skipped, rolled right, about 4 s of roll PIO, then stopped when the pilot froze the stick. Second touchdown 6 s later; about 1,000 ft long, then 2,900 ft long. | C [ALT][TM81366] |
| Analysis | Critical near 3.5 rad/s; stick of 5 deg or less stays linear, 10 deg saturates the elevons above 4 rad/s | C [TM81366] |
| STS-3, 30 Mar 1982 | 220 KEAS / 233 KGS, 5.7 ft/s sink, only 1,092 ft past threshold, gear locked about 5 s before touchdown. Nose started down fast, rose again ("wheelie"), then came down. Longest rollout, 13,737 ft. | C [SSMS][ALH]; nose behaviour from Wikipedia |

---

## 8. Voice

### 8.1 Crew protocol, 15,000 ft to wheels stop

Verbatim from `[ALH]` table 5.3.6-II (C). CDR = commander, PLT = pilot, MS = mission specialist (flight engineer).

| Cue | Who | Words |
|---|---|---|
| MLS incorporated (about 15,000-18,000 ft) | MS | "MLS" |
| A/L transition (10,000 ft) | MS | "Approach and land, body flap trail" (printed "BF TRAIL") |
| about 5,000 ft | PLT | "Radar altimeter 1 and 2 check good" (printed as an action line) |
| 4,000 ft | PLT | "4000 feet" |
| 3,000 ft | PLT / MS | "3000 feet" / "Boards __ percent" |
| 2,000 ft | PLT | "2000 feet, preflare next" |
| 2,000 ft | CDR | "Preflare, arm the gear" |
| | PLT | "Gear is armed" |
| 1,000 ft | PLT | "1000 feet, __ knots" (max airspeed in preflare) |
| 500, 400 ft | PLT | "500 feet", "400 feet" |
| 300 +/-100 ft | CDR | "Gear down" |
| | PLT | "Gear coming" |
| | MS | "Boards __ percent, gear is down" |
| 300, 200, 100, 70, 50, 40, 30, 20, 10, 5 ft | PLT | "__ feet, __ knots" in a steady rhythm |
| Main gear | PLT | "Touchdown" |
| 195 kt | CDR | "Chute" |
| 185 kt | PLT | "185, derotate" |
| Derotation | PLT | "Pitch rate __" repeated. SCOM variant: "down at 1, down at 1 and a half" |
| Nose gear | PLT / MS | "WOW set" / "Load relief" (or "No load relief") |
| Midfield | PLT | "Midfield" |
| 5,000 ft left | PLT / MS | "5,000 feet remaining" / "Boards __ percent" |
| 140 down to 50, every 10 | PLT | "__ knots, __" (decel reading) |
| 60 kt | CDR | "Chute" (jettison) |
| 40 kt | PLT | "40 knots, ease off" |
| Stop | CDR | "Wheels stopped" |

Other documented wording: CDR "two red and two white"; MS "speedbrakes commanded to __ percent"; CDR "preflare next" `[GW]` C. STS-84 used "Okay, 13,000 feet rolling out on final, you have MLS", "Ten thousand, body flap trail", "Three thousand, speed brake 35 percent", "Two thousand preflare", "Fifteen feet. Ten. Five. Touchdown." `[PRE]` C.

### 8.2 Mission Control

Rule C `[SCOM]`: before the HAC, Houston calls **energy**. On the HAC it calls **altitude vs glideslope**: error under 1,000 ft = "on"; 1,000-2,000 ft = "slightly high/low"; over 2,000 ft = "high/low".

| Point | Words | Tag |
|---|---|---|
| Before HAC | "Atlantis, Houston. You're on energy approaching the HAC. Winds for Runway 33 are 090 at 8 gusting 15. You're go for nominal aimpoint and nominal drag chute deploy. We're predicting touchdown 2,600 feet at 195 knots." | C [PRE], from the commander's memory |
| Reply | "Houston, Atlantis copies, on energy." | C [PRE] |
| 180 deg to go | "Atlantis, Houston, you're on energy at the 180." / "Roger, on at the 180." | C [PRE] |
| 90 deg to go | "[Orbiter], Houston, on at the 90." | A; an STS-114 broadcast transcript has only "Discovery, Houston, (inaudible) 90" |
| Off nominal | "slightly low at the 180", "high at the 90" | D from the SCOM rule |
| Stop | "Houston, Endeavour, wheels stopped." / "Copy, wheels stopped, Endeavour." | C, press transcripts of STS-134 |
| STS-133 | "And Houston, Discovery, for the final time, wheels stopped." | C, press |
| STS-135 | "Mission complete, Houston." / "We copy your wheels stopped." | C, press (outlets vary slightly) |

Public-affairs commentary C `[CNN05]`: "Main gear touchdown. Drag chute deployed. Nose gear touchdown. And Discovery is home." It also carries "The landing gear is down and locked."

Mission Control says little below about 12,000 ft; the cockpit protocol fills the audio (A).

---

## 9. Sonic boom

- Two distinct booms (nose and tail shocks) C `[SB]`; spacing about half a second (secondary source).
- Overpressure 1.25 psf (60 Pa) at Mach 1.5, 60,000 ft (18 km), on approach C `[SB]`. No structural damage expected at 1 psf.
- Carpet width about 1 mile per 1,000 ft of altitude C `[SB]`.
- Loudness: like a car backfiring a block away, or thunder half a mile off C `[KSC]`.
- The orbiter goes subsonic near 50,000 ft and 25 nm of track from landing, about 4.4 min before touchdown (C/D). Ground observers near the runway hear the boom roughly 3-4 min before touchdown (D).
- Supersonic bank is limited to 30 deg specifically to protect the ground from the boom C `[GW]`.

---

## 10. Conflicts and gaps

| Topic | Conflict or gap | Suggested choice |
|---|---|---|
| Heavy/light breakpoint | 220 klb and 222 klb both appear | 220 klb |
| Derotation cue | 185 KEAS (cue card) vs 185 KGS (one paragraph) | 185 KEAS |
| Gear timing | KSC sheet says "wheels down" 14 s / 89 ft; handbook says command at 300 ft, about 20 s | handbook |
| Preflare height | KSC sheet 1,749 ft; handbook 2,000 ft | 2,000 ft |
| Chute jettison | KSC sheet 30 kt; handbook 60 KGS | 60 KGS |
| Track and wheelbase | no printed value found, scaled from drawing only | 22.7 ft / 65 ft |
| Ixx, Izz, supersonic CL/CD tables | not found in opened sources | tune by feel |
| "On at the 90" exact wording | not confirmed verbatim | use it, low risk |
| Flight rules copy | 1996-98 edition | limits match the 2005 handbook |

---

## Sources

| Key | Document |
|---|---|
| ALH | JSC-23266 Rev B, Approach, Landing and Rollout FPH, 2005 - https://ibiblio.org/apollo/Shuttle/Crew%20Training/Flight%20Procedures%20App%20Land%20Roll.pdf |
| GW | USA005512, Entry, TAEM and A/L Guidance Workbook 21002, 2006 - https://ibiblio.org/apollo/Shuttle/Crew%20Training/Entry,%20TAEM%20and%20Approach%20Workbook.pdf |
| SCOM | Shuttle Crew Operations Manual OI-28, part 4, sec 7.4 - https://ibiblio.org/apollo/Shuttle/Shuttle%20Crew%20Operations%20Manual%20OI-28%20Part%204.pdf |
| FR | NSTS-12820 Vol A, Flight Rules, rule A2.1.1-6 - https://ibiblio.org/apollo/Shuttle/NSTS-12820,%20Vol.A,%20PCN-8%20-%20Space%20Shuttle%20Operational%20Flight%20Rules,%20Volume%20A,%20All%20Flights%20(Final,%201996-06-06).PDF |
| ALT | JSC-13864, ALT Final Evaluation Report, 1978 - https://ntrs.nasa.gov/api/citations/19780011246/downloads/19780011246.pdf |
| ALTP | Aerodynamic Challenges of ALT - https://ntrs.nasa.gov/api/citations/19850008602/downloads/19850008602.pdf |
| AC | Aerodynamic Challenges of the Orbiter - https://ntrs.nasa.gov/api/citations/19850008600/downloads/19850008600.pdf |
| STI | NASA CR-163108, Orbiter Approach and Landing Conditions, 1981 - https://ntrs.nasa.gov/api/citations/19810018575/downloads/19810018575.pdf |
| FEF | NASA CR-172440, First Eleven Flights aero comparisons, 1984 - https://ntrs.nasa.gov/api/citations/19870001451/downloads/19870001451.pdf |
| PIOS | PIO suppression filter memo - https://ntrs.nasa.gov/api/citations/19800012870/downloads/19800012870.pdf |
| TM81366 | NASA TM-81366, ALT PIO analysis, 1981 - https://ntrs.nasa.gov/api/citations/19820005276/downloads/19820005276.pdf |
| SSMS | Space Shuttle Missions Summary, NASA/TM-2011-216142 (local text copy, parsed by script) |
| NR81 | Space Shuttle News Reference, 1981, fig 3-2 - https://ntrs.nasa.gov/api/citations/19810022734/downloads/19810022734_Update.pdf |
| RSS | Rockwell SSV80-1, Shuttle System Summary, 1980, p. 89 - https://ibiblio.org/apollo/Shuttle/Rockwell%20SSV80-1%20-%20Space%20Shuttle%20System%20Summary%201980.pdf |
| KSC | Landing the Space Shuttle Orbiter at KSC, 2006 - https://www3.nasa.gov/centers/kennedy/pdf/167415main_LandingatKSC06.pdf |
| SB | NASA Dryden FS-016, Sonic Booms - https://www.nasa.gov/centers/dryden/pdf/120274main_FS-016-DFRC.pdf |
| PRE | C. Precourt, Landing the Space Shuttle (STS-84), EAA - https://inspire.eaa.org/2019/05/16/landing-the-space-shuttle-an-incredible-flying-machine-and-the-thrill-of-a-lifetime/ |
| CNN05 | STS-114 landing broadcast transcript - https://transcripts.cnn.com/show/se/date/2005-08-09/segment/02 |
| Press | STS-134: https://transcripts.cnn.com/show/bn/date/2011-06-01/segment/01 ; STS-133 and STS-135 quotes seen in search-result excerpts of CBS News and Space.com, pages not opened |
| Wiki | STS-3 - https://en.wikipedia.org/wiki/STS-3 |
