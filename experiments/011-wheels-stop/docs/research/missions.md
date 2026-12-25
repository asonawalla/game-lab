# TRACK C - Real landings, real sites, real trivia

Research date 2026-12-22. For a sim-cade orbiter landing game. The two loss-of-crew flights are deliberately excluded; all fleet statistics cover the 133 successful landings only.

**Status tags.** CONFIRMED = read directly in the cited source. DERIVED = computed here from CONFIRMED inputs. APPROX = general knowledge or eyeballed, not directly confirmed. In a table, the tag in the heading or the note above it covers every cell unless a cell says otherwise.

## Source keys

| Key | Source |
|---|---|
| TM | Legler & Bennett, *Space Shuttle Missions Summary*, NASA/TM-2011-216142, https://ntrs.nasa.gov/citations/20110001406 (all 133 landing blocks parsed for this file) |
| MR-nn | NASA Space Shuttle Mission Report for STS-nn, https://ibiblio.org/apollo/Shuttle/Reports/Mission%20Reports/ |
| MSE-37 | NASA Mission Safety Evaluation, STS-37 postflight edition, https://ntrs.nasa.gov/citations/19920012134 |
| KSC-FS | NASA Facts FS-2005-08-026-KSC, *Landing the Space Shuttle Orbiter*, https://www3.nasa.gov/centers/kennedy/pdf/167415main_LandingatKSC06.pdf |
| DFRC-FS | NASA Facts FS-2003-11-086, *The Lake Beds*, https://www.nasa.gov/centers/dryden/pdf/120328main_FS-086-DFRC.pdf |
| HAER-27 / HAER-28B | Historic American Engineering Record, White Sands Space Harbor, https://www.loc.gov/pictures/item/nm0341/ and https://www.loc.gov/pictures/item/nm0344/ |
| FAA | FAA airport record via https://www.airnav.com/airport/KTTS , /KEDW , /KHMN |
| OA | OurAirports runway table (runway-end coordinates), https://ourairports.com/data/ |
| OSM | OpenStreetMap geometry via Overpass, (c) OpenStreetMap contributors, ODbL. Attribute if outline points ship in the game |
| WP-x | Wikipedia article x (secondary) |

Conventions: distances are from the runway threshold; sink is main-gear rate, positive down; wind is the official wind as components, H head, T tail, L or R crosswind from the left or right, X crosswind with no side given, pk peak. KEAS = knots equivalent airspeed.

---

## 1. Fleet statistics worth tuning against (DERIVED from TM)

133 landings: 78 Kennedy, 54 Edwards, 1 White Sands (site counts CONFIRMED, HAER-27/FAA/TM).

| Quantity | Min | P10 | Median | Mean | P90 | Max |
|---|---|---|---|---|---|---|
| Main-gear touchdown from threshold, ft | -623 | 1,195 | 2,295 | 2,246 | 3,138 | 6,053 |
| same, m | -190 | 364 | 700 | 685 | 956 | 1,845 |
| Touchdown speed, KEAS | 155 | 189 | 199 | 199.7 (sd 10) | 212 | 222 |
| same, km/h EAS | 287 | 350 | 369 | 370 | 393 | 411 |
| Sink rate, ft/s | 0.0 | 1.0 | 1.7 | 1.9 | 3.4 | 6.0 |
| same, m/s | 0.0 | 0.30 | 0.52 | 0.59 | 1.04 | 1.83 |
| Rollout, ft (122 flights) | 6,015 | - | 9,263 | 9,213 | - | 13,737 |
| same, m | 1,833 | - | 2,823 | 2,808 | - | 4,187 |
| Rollout time, s | 36 | - | 58 | 59 | - | 106 |

- 103 of 133 (77%) touched down between 1,500 and 3,500 ft (457-1,067 m). A "perfect" band centred on 2,500 ft is historically honest.
- Sink-rate histogram: 37 flights at 1 ft/s or less, 51 at 1-2, 27 at 2-3, 11 at 3-4, 3 at 4-5, 4 above 5 ft/s. "Greaser" = under 1 ft/s is about a quarter of real landings.
- Hardest five: STS-90 (6.0), STS-3 (5.7), STS-114 (5.5; MR-114 says 6.04), STS-120 (5.4), STS-77 (4.6).
- Fastest: STS-114 at 222 KEAS; STS-3 and STS-120 at 220. Slowest: STS-28 at 155.
- Only three flights rolled less than 6,500 ft in the 122 parsed rollouts: STS-28, STS-51-I, STS-37.
- Speed and distance trade off (correlation -0.45): short landings were fast ones. NASA itself normalised this as "TD NORM 195", the touchdown range the flight would have had if held to 195 KEAS. That is a ready-made, authentic scoring metric.

Suggested scoring bands (design suggestion): distance 2,000-3,000 ft gold, 1,000-3,500 silver, 0-5,000 bronze; speed 190-205 gold, 185-215 silver; sink under 1.7 gold, under 3.4 silver, under 6 bronze, 6-9 "inspection", above 9 failure (structural limit APPROX; check against Track A).

---

## 2. Landings

### 2.1 Master table (CONFIRMED in TM unless noted)

Sun elevation is DERIVED from the touchdown GMT and site coordinates. Weight is landing weight.

| Flight | Orbiter | CDR / PLT | Local touchdown | Sun elev, light | Site, runway |
|---|---|---|---|---|---|
| STS-1 | Columbia | Young / Crippen | 14 Apr 1981 10:20:57 PST | +57 deg, high morning sun | EDW lakebed 23 |
| STS-3 | Columbia | Lousma / Fullerton | 30 Mar 1982 09:04:45 MST | +38 deg, mid-morning | Northrup Strip 17 |
| STS-8 | Challenger | Truly / Brandenstein | 5 Sep 1983 00:40:43 PDT | -48 deg, NIGHT (1st) | EDW 22 |
| STS-41-B | Challenger | Brand / Gibson | 11 Feb 1984 07:15:55 EST | +2 deg, SUNRISE, sun almost dead ahead-left | KSC 15 |
| STS-51-D | Discovery | Bobko / Williams | 19 Apr 1985 08:54:28 EST | +39 deg, morning | KSC 33 |
| STS-26 | Discovery | Hauck / Covey | 3 Oct 1988 09:37:11 PDT | +32 deg, morning | EDW lakebed 17L |
| STS-28 | Columbia | Shaw / Richards | 13 Aug 1989 06:37:09 PDT | +4 deg, just after sunrise | EDW lakebed 17L |
| STS-37 | Atlantis | Nagel / Cameron | 11 Apr 1991 06:55:29 PDT | +5 deg, just after sunrise | EDW lakebed 33 |
| STS-39 | Discovery | Coats / Hammond | 6 May 1991 14:55:35 EDT | +65 deg, high afternoon sun | KSC 15 |
| STS-49 | Endeavour | Brandenstein / Chilton | 16 May 1992 13:57:39 PDT | +68 deg, early afternoon | EDW 22 |
| STS-90 | Columbia | Searfoss / Altman | 3 May 1998 12:08:59 EDT | +69 deg, noon | KSC 33 |
| STS-114 | Discovery | Collins / Kelly | 9 Aug 2005 05:11:23 PDT | -11 deg, NIGHT, first hint of dawn | EDW 22 |
| STS-117 | Atlantis | Sturckow / Archambault | 22 Jun 2007 12:49:37 PDT | +78 deg, midday, sun overhead | EDW 22 |
| STS-126 | Endeavour | Ferguson / Boe | 30 Nov 2008 13:25:09 PST | +28 deg, low winter afternoon sun | EDW 04 (temporary) |
| STS-125 | Atlantis | Altman / Johnson | 24 May 2009 08:39:04 PDT | +34 deg, morning | EDW 22 |
| STS-130 | Endeavour | Zamka / Virts | 21 Feb 2010 22:20:29 EST | -53 deg, NIGHT | KSC 15 |
| STS-133 | Discovery | Lindsey / Boe | 9 Mar 2011 11:57:15 EST | +56 deg, near noon | KSC 15 |
| STS-134 | Endeavour | Kelly / Johnson | 1 Jun 2011 02:34:50 EDT | -36 deg, NIGHT | KSC 15 |
| STS-135 | Atlantis | Ferguson / Hurley | 21 Jul 2011 05:56:58 EDT | -9 deg, pre-dawn, nautical twilight | KSC 15 |

| Flight | Main touchdown from threshold | KEAS / km/h | Sink ft/s / m/s | Nose down at | Wheels stop at | Rollout | Time | Weight lb / kg | Official wind, kt |
|---|---|---|---|---|---|---|---|---|---|
| STS-1 | 6,053 ft / 1,845 m | 183 / 339 | 1.5 / 0.46 | 9,152 ft | 15,046 ft | 8,993 ft / 2,741 m | 60 s | 195,473 / 88,665 | 1H 1R |
| STS-3 | 1,092 ft / 333 m | 220 / 407 | 5.7 / 1.74 | 6,261 ft | 14,824 ft | 13,732 ft / 4,186 m | 84 s | 207,073 / 93,927 | 13H 1L |
| STS-8 | 2,793 ft / 851 m | 195 / 361 | 1.2 / 0.37 | 5,515 ft | 12,164 ft | 9,371 ft / 2,856 m | 50 s | 203,945 / 92,508 | 5H 2L |
| STS-41-B | 1,930 ft / 588 m | 196 / 363 | 2.0 / 0.61 | 5,789 ft | 12,737 ft | 10,815 ft / 3,296 m | 64 s | 201,239 / 91,280 | 3T 2L |
| STS-51-D | 1,639 ft / 500 m | 200 / 370 | 3.2 / 0.98 | 4,303 ft | 11,937 ft | 10,430 ft / 3,179 m | 63 s | 198,014 / 89,818 | 4T 7R |
| STS-26 | 2,569 ft / 783 m | 187 / 346 | 0.5 / 0.15 | 5,671 ft | 10,020 ft | 7,451 ft / 2,271 m | 50 s | 194,184 / 88,080 | 5H 1L |
| STS-28 | 5,311 ft / 1,619 m | 155 / 287 | 1.0 / 0.30 | 7,393 ft | 11,326 ft | 6,015 ft / 1,833 m | 46 s | 200,214 / 90,816 | 1H 6L |
| STS-37 | -623 ft / -190 m | 168 / 311 | 2.0 / 0.61 | 1,200 ft | 5,741 ft | 6,364 ft / 1,940 m | 56 s | 190,098 / 86,227 | 15H 8R |
| STS-39 | 169 ft / 52 m | 218 / 404 | 2.0 / 0.61 | 4,700 ft | 9,403 ft | 9,234 ft / 2,815 m | 56 s | 211,512 / 95,940 | 14H 2R |
| STS-49 | 2,156 ft / 657 m | 194 / 359 | 1.0 / 0.30 | 5,770 ft | 11,646 ft | 9,490 ft / 2,893 m | 55 s | 201,235 / 91,279 | 4H 0X |
| STS-90 | 1,561 ft / 476 m | 218 / 404 | 6.0 / 1.83 | 6,288 ft | 11,559 ft | 9,998 ft / 3,047 m | 58 s | 232,979 / 105,677 | 1T 4L |
| STS-114 | 1,311 ft / 400 m | 222 / 411 | 5.5 / 1.68 | 6,573 ft | 12,657 ft | 11,346 ft / 3,458 m | 68 s | 226,199 / 102,602 | n/a in TM |
| STS-117 | 1,443 ft / 440 m | 205 / 380 | 4.0 / 1.22 | 5,379 ft | 11,422 ft | 9,979 ft / 3,042 m | 64 s | 199,305 / 90,403 | 5T 3L |
| STS-126 | 2,040 ft / 622 m | 211 / 391 | 1.1 / 0.34 | 6,761 ft | 11,180 ft | 9,140 ft / 2,786 m | 53 s | 221,712 / 100,567 | 6H 0X |
| STS-125 | 3,863 ft / 1,177 m | 200 / 370 | 2.5 / 0.76 | 7,134 ft | 12,367 ft | 8,504 ft / 2,592 m | 74 s | 225,898 / 102,466 | 16H 2X, pk 20H |
| STS-130 | 2,760 ft / 841 m | 190 / 352 | 1.9 / 0.58 | 5,219 ft | 12,966 ft | 10,206 ft / 3,111 m | 91 s | 201,084 / 91,210 | 7H 1X, pk 10H |
| STS-133 | 2,446 ft / 746 m | 197 / 365 | 1.4 / 0.43 | 5,439 ft | 9,641 ft | 7,195 ft / 2,193 m | 56 s | 205,022 / 92,996 | 18H 2X, pk 25H |
| STS-134 | 3,138 ft / 956 m | 191 / 354 | 1.0 / 0.30 | 6,034 ft | 9,712 ft | 6,574 ft / 2,004 m | 42 s | 204,463 / 92,743 | 2T 1X |
| STS-135 | 1,649 ft / 503 m | 216 / 400 | 2.1 / 0.64 | 6,713 ft | 11,361 ft | 9,712 ft / 2,960 m | 51 s | 226,270 / 102,634 | 1T 0X |

Table notes and source conflicts:

- Crew names are APPROX (general knowledge), except where a source below names them.
- STS-37: TM prints "5:55:29 AM PST"; daylight time had already begun, so the wall clock read 6:55 PDT (MSE-37 gives 9:55 EDT). MR-37 lists a slightly different touchdown: -537 ft, 156.6 kt, 4 ft/s.
- STS-90: TM (1,561 ft, 218 KEAS, 6.0 ft/s, runway 33) is used. The table in MR-90 (2,796 ft, 196 KEAS, 3.2 ft/s, runway 15, 216,635 lb) contradicts the same report's own touchdown and wheels-stop times and looks like a leftover from STS-89. Do not use it.
- STS-114: MR-114 has 1,386 ft, 221.5 KEAS, 6.04 ft/s.
- STS-125: MR-125 has 3,980 ft, 200.1 KEAS, 1.6 ft/s, wheels stop 12,485 ft, weight 232,591 lb. Rollout time is from MR-125; TM prints 69 s.
- STS-130: MR-130 has 2,719 ft, 191 KEAS, 1.7 ft/s, rollout 10,498 ft in 94 s.
- STS-133: MR-133 has 2,504 ft, 196 KEAS, 1.1 ft/s, rollout 7,209 ft in 55 s.
- STS-134: MR-134 has 3,186 ft, 191 KEAS, 1.2 ft/s, rollout 6,596 ft.
- STS-3: TM prints rollout 13,737 ft; its own positions give 13,732 ft, which is also what NASA's web page says.
- STS-1: both radar altimeters lost lock at 75 ft (TM), so treat its sink rate as soft data.

### 2.2 Story cards

**STS-1, Columbia. The long float.** Touched down 6,053 ft (1,845 m) in, more than double the fleet median, and needed 15,046 ft of lakebed before stopping. On a Kennedy-length runway that is 46 ft past the end. CONFIRMED TM. Mission aim point was special: 6,500 ft nominal on STS-1 and STS-2 (TM). Young's line at EAFB, as captioned in TM: "That's the world's greatest flying machine".

**STS-3, Columbia. The wheelie in the gypsum.** The only White Sands landing.
- Edwards lakebed was wet, so the landing moved (TM). It then slipped a day: John Young flew the weather aircraft, found near-zero visibility in a sandstorm and radioed "I think we ought to knock this off", 39 minutes before the deorbit burn. CONFIRMED https://ntrs.nasa.gov/citations/19830001835
- 220 KEAS, 5.7 ft/s, 1,092 ft from the threshold, then the longest rollout of the programme: stopped at 14,824 ft, 176 ft short of the end of the 15,000 ft strip (10,000 ft overrun beyond). CONFIRMED TM, HAER-28B.
- Autoland was flown well into final and oscillated the speedbrake. Lousma took over late; the gear came down at about 150 ft (46 m) and locked roughly 5 s before touchdown; the nose dropped, pitched back up, then came down. CONFIRMED only at WP-STS-3, which cites Lousma, Fullerton and Bolden oral histories.
- Two trains of convoy equipment went from Edwards to White Sands and about 2,000 civil servants deployed (HAER-27). Lousma's oral history says about 40 carloads (WP-STS-3). Later sandstorms got gypsum into the orbiter (HAER-27).

**STS-8, Challenger. First night landing.** Dead of night on Edwards 22, sun 48 degrees below the horizon. No landing lights on the orbiter; the runway was lit by xenon arc lamps (WP-STS-8). A model landing by the numbers: 195 KEAS, 1.2 ft/s, 2,793 ft. CONFIRMED TM.

**STS-41-B, Challenger. First Kennedy landing.** First spacecraft to land at its launch site (WP-STS-41-B; first KSC landing CONFIRMED TM). The sun was 1.5 degrees above the horizon at azimuth 107, about 43 degrees left of the nose on runway 15 (DERIVED): a gorgeous golden-hour level. TM records that people in Houston saw the entry trail.

**STS-51-D, Discovery. The blown tyre.** Right inboard main tyre burst and right brakes locked. This single rollout stopped Kennedy landings until nose-wheel steering and better brakes arrived. CONFIRMED TM, KSC-FS. Crosswind from the right pushed it 19 ft left of centreline at touchdown and 65 ft left during rollout; the commander steered with right brake, because there was no usable nose-wheel steering. The inboard tyre locked about 134 ft before the stop (WP-STS-51-D). Note how modest the wind was: 7 kt crosswind, 4 kt tailwind.

**STS-26, Discovery. Return to flight.** Textbook: lakebed 17 left, 187 KEAS, 0.5 ft/s sink. The gentlest of the featured set. CONFIRMED TM.

**STS-28, Columbia. The slowest landing.** 155 KEAS (WP says 154), 40+ kt below normal, floating to 5,311 ft on the lakebed. Fleet minimum CONFIRMED in TM. WP-STS-28 attributes it to a weight-on-wheels software worry: the crew were told to touch down as softly as possible. Great "land it like a feather" challenge.

**STS-37, Atlantis. The short one.** The only orbiter to touch down before the threshold: 623 ft (190 m) short.
- An 80 kt wind shear between 14,000 and 9,000 ft, outside the 3-sigma database, blew the heading alignment turn wide. Atlantis was about 1,000 ft low at preflare, worth 3,200 ft of range, and a second shear near 1,000 ft took another 850 ft. The crew spent every knot to protect the nose-gear slapdown. CONFIRMED MSE-37, MR-37.
- The Shuttle Training Aircraft had measured the shear and the information was not passed on (MSE-37).
- On a lakebed this was a shrug. Nagel said Kennedy's 1,000 ft underrun would have saved it with "a few more gray hairs", and that "being written up in Aviation Week for a short landing was not one of my career goals". CONFIRMED https://aviationweek.com/defense-space/space/astronaut-steve-nagels-unforgettable-landing

**STS-39, Discovery. Paint on the wheels.** 169 ft (52 m) past the threshold at 218 KEAS, the shortest on-runway touchdown ever. Diverted to KSC on the planned rev because of Edwards winds. The right outboard tyre wore through three cords. CONFIRMED TM. The Aerospace Safety Advisory Panel blamed speed, drift and crossing the runway crown twice (search summary of the 1991 ASAP report, not opened).

**STS-49, Endeavour. First drag chute.** Chute out after the nose was already down, at 160-165 KEAS. Speeds CONFIRMED TM, MR-49; "first use" from WP-STS-49. Later flights deployed it at about 185-195 KEAS during derotation (TM blocks).

**STS-90, Columbia. Heavy, fast, hard.** 232,979 lb (105,678 kg), 218 KEAS, and 6.0 ft/s: the hardest sink rate in the TM. Light wind, high noon. CONFIRMED TM. It is one of the heaviest landings, just behind STS-83 at 235,421 lb (TM).

**STS-114, Discovery. Return to flight, in the dark, at the other coast.** Kennedy waved off for weather over two days, so Collins landed at Edwards before dawn. The fastest touchdown on record, 222 KEAS, with 5.5-6.0 ft/s sink. CONFIRMED TM, MR-114.

**STS-117, Atlantis. Diversion day.** Edwards, sun almost overhead, density altitude 5,169 ft (1,576 m): 205 KEAS was 219 kt over the ground. CONFIRMED TM.

**STS-126, Endeavour. The short runway.** The only landing on Edwards' temporary runway 04L, 12,000 x 200 ft (3,658 x 61 m), built while the main runway was resurfaced. Stopped at 11,180 ft, leaving 820 ft (250 m). Florida had tornado watches. CONFIRMED TM; runway size WP-Edwards and OA, so the 820 ft margin is DERIVED. Best natural "hard mode" in the list: 20% shorter, one third narrower.

**STS-125, Atlantis. Hubble's last house call.** Three days of Florida weather, then Edwards. Long touchdown at 3,863 ft into a 16 kt headwind gusting 20, with inadvertent brake inputs producing puffs of tyre smoke in the rollout. CONFIRMED TM, MR-125.

**STS-130, Endeavour. Night at Kennedy.** 22:20 EST. Six minutes from touchdown a payload-bay-door latch indication dropped out (one of two channels). CONFIRMED MR-130. Good false-alarm caution light for a night level.

**STS-133, Discovery. Sporty finale.** 18 kt headwind gusting 25, 197 KEAS but only 180 kt over the ground, stopped in 7,195 ft. CONFIRMED TM. Lindsey described a roughly 12 kt crosswind gust at about 15 ft (search extract of https://spaceflightnow.com/shuttle/sts133/anniversary ; page not readable here).

**STS-134, Endeavour. Fire under the wing.** 02:34 EDT. Stopped in 6,574 ft, the shortest Kennedy rollout in the parsed TM data (STS-129 is 12 ft behind). Each left brake absorbed about 24 million ft-lb (33 MJ), against 4-8 on STS-130 and STS-133, and a brief fire was seen between the left main tyres after chute jettison. It went out by itself and no root cause was found. CONFIRMED TM, MR-130, MR-133, MR-134.

**STS-135, Atlantis. The last one.** 05:56:58 EDT, sun 9 degrees below the horizon. 216 KEAS, 2.1 ft/s. TM counts it as night landing number 25. Ferguson radioed that the shuttle had "earned its place in history" and had "come to a final stop" (search extract, CBS/NASA). A black granite plaque marks the nose-wheel stop at 11,361 ft (3,463 m). CONFIRMED TM, https://www.space.com/16460-final-space-shuttle-landing-plaque-sts-135.html

### 2.3 Extra seeds for scenarios (CONFIRMED TM)

| Flight | Hook |
|---|---|
| STS-51-G (EDW lakebed 23, 1985) | 11 kt left crosswind; wheels sank about 6 in (15 cm) into the lakebed at the end of a 7,433 ft rollout |
| STS-30 (EDW 22, 1989) | "First crosswind landing test": 11 kt right crosswind, winds variable and gusty |
| STS-33 (EDW 04, 1989) | First use of the opposite direction at Edwards; touchdown at 740 ft |
| STS-44 (EDW lakebed 05, 1991) | An IMU failed, mission cut short. Brakes not applied until 15 kt: 106 s rollout, longest in time |
| STS-55 (EDW 22, 1993) | 15 kt head, 12 kt left crosswind at 217 KEAS |
| STS-86 (KSC 15, 1997) | 11,947 ft rollout, the longest at Kennedy in the parsed data |
| STS-98 (EDW 22, 2001) | 20 kt headwind, peak 27 |
| STS-120 (KSC 33, 2007) | 21 kt head, 6 kt right, 220 KEAS, 5.4 ft/s: strongest steady headwind noticed |
| STS-124 (KSC 15, 2008) | 12 kt left crosswind |

No parsed landing block shows an official steady crosswind above 12 kt (DERIVED; not every flight's wind was extracted). The flight-rule limits were 15 kt by day and 12 kt at night (KSC-FS). A 15 kt crosswind level is therefore already beyond anything in the record.

Data caveat: TM contains at least one copy error. STS-110 and STS-111 print identical touchdown figures although they landed at different sites, so do not feature either without a second source.

---

## 3. Sites

All map offsets are **(x east, y north) in km from the runway midpoint**, true north up. Coordinates OSM/OA; offsets and bearings DERIVED. Ready to paste into a stylised map.

### 3.1 Runway data

| | Kennedy SLF | Edwards main | Edwards temporary | White Sands 17/35 | White Sands 23/05 |
|---|---|---|---|---|---|
| Name in shuttle era | 15 / 33 | 22 / 04 (now 23L / 05R) | 04 in TM, i.e. 04L / 22R (now 05L / 23R) | "Kennedy" 17 / 35 | "Edwards" 23 / 05 |
| Midpoint | 28.61484 N, 80.69437 W | 34.90543 N, 117.88371 W | 34.91142 N, 117.88780 W | 32.9427 N, 106.4201 W | 32.9418 N, 106.4254 W |
| End coordinates | 15: 28.63275, -80.70606; 33: 28.59693, -80.68268 | 04: 34.89457, -117.90500; 22: 34.91629, -117.86242 | 34.90274, -117.90481; 34.92010, -117.87079 | full strip: N 32.9922, -106.4126; S 32.8932, -106.4275 | full strip: NE 32.9626, -106.3739; SW 32.9209, -106.4768 |
| True heading | 150.2 / 330.2 | 238.1 / 58.1 | 58.1 / 238.1 | 187.2 / 7.2 | 244.3 / 64.3 |
| Elevation | 8.5 ft / 2.6 m | 2,303 ft (04 end) to 2,282 ft (22 end); field 2,311 ft / 704 m | 2,312 to 2,289 ft | 3,913 ft / 1,193 m | same |
| Length | 15,001 ft / 4,572 m | 15,024 ft / 4,579 m | 12,000 ft / 3,658 m | 15,000 ft / 4,572 m usable | same |
| Width | 300 ft / 91 m | 300 ft / 91 m | 200 ft / 61 m | 300 ft / 91 m + 300 ft graded shoulders each side (900 ft total) | same |
| Overruns | 1,000 ft / 305 m paved, each end | about 9,000-9,600 ft / 2.7-2.9 km of lakebed off the north-east end | none found | 10,000 ft / 3,048 m graded each end (35,000 ft total) | same |
| Shoulders | 50 ft / 15 m asphalt | APPROX paved | - | see width | same |
| Surface | concrete, 16 in thick at centre; crown falls 24 in centre to edge | concrete | asphalt | compacted gypsum, asphalt-painted markings | same |

Sources: KSC FAA, KSC-FS; Edwards OA, DFRC-FS, WP-Edwards; White Sands HAER-28B, OSM, elevation WP-WSSH. CONFIRMED, except true headings and midpoints (DERIVED) and as marked.

Useful extras:
- **White Sands is a set of copies.** 17/35 was laid out to replicate Kennedy, 23/05 to replicate Edwards, and 20/02 (19,800 x 200 ft as documented in 2012; about 39/219 true) to replicate the overseas abort runways. CONFIRMED HAER-28B. One map can legitimately teach all the others. 17/35 and 23/05 cross at roughly their centres, making an X.
- **Runway names drift.** Edwards 22 is now 23L because magnetic north moved. Use "22" for historical levels.
- **Kennedy surface.** Cross grooves were ground off the first 3,500 ft (1,067 m) at each end and the whole surface was smoothed in 1994 to save tyres (KSC-FS). FAA remarks still say only the middle 8,000 ft is grooved.

### 3.2 Landing aids to draw (CONFIRMED KSC-FS, HAER-28B)

| Aid | Position | Look |
|---|---|---|
| Outer glideslope aim points | 7,500 ft (2,286 m) nominal and 6,500 ft (1,981 m) high-wind, **before** the threshold | Large ground markings at White Sands; PAPI lights calibrated for 18-20 degrees |
| Ball-bar inner glideslope light | Bar: 24 red lamps in sets of four at 2,200 ft (671 m) past the threshold. Ball: 3 white lights, 500 ft (152 m) nearer the threshold and higher | On 1.5 degree slope, white sits on red. White above red = low; white below red = high |
| Xenon floodlights | 16 lights, up to 1 billion candela each, on trailers, 8 at each end. Only those behind the orbiter are lit | White Sands trailers stood 1,000 ft into the overrun, one each side |
| Distance-to-go boards | runway side | lighted |
| Nominal touchdown target | 2,500-2,700 ft (762-823 m) past the threshold | |

### 3.3 Kennedy SLF map

**One-line picture:** a pale concrete stripe in a dark-green swamp, water on three sides. On final to 33 the VAB cube slides past on the right; the Atlantic beach is about 9 km east.

| Feature | Bearing / distance from midpoint | Offset km (x, y) |
|---|---|---|
| Runway 15 threshold (NW end) | 330 / 2.3 km | (-1.1, +2.0) |
| Runway 33 threshold (SE end) | 150 / 2.3 km | (+1.1, -2.0) |
| Parking apron and Mate-Demate Device (150 x 93 x 105 ft tall) | 140 / 2.2 km | (+1.4, -1.7) |
| Control tower | 072 / 0.4 km (current tower) | (+0.4, +0.1) |
| Tow-way to the Orbiter Processing Facility, 2 mi (3.2 km) | runs SE | (+1.2,-1.9) (+2.3,-2.3) (+3.8,-2.9) (+4.0,-3.0) |
| Vehicle Assembly Building (160 m / 525 ft tall) | 127 / 5.3 km (2.9 nm) | (+4.2, -3.2) |
| Launch Control Center | 127 / 5.5 km | (+4.4, -3.3) |
| Crawlerway | VAB east, fork, then to both pads | (4.3,-3.0) (6.5,-2.2) (7.3,-2.1); north branch (7.4,-0.4) (7.2,+1.3) |
| LC-39A | 095 / 8.8 km (4.8 nm) | (+8.8, -0.7) |
| LC-39B | 079 / 7.3 km (3.9 nm) | (+7.2, +1.4) |
| Banana Creek | 176 / 3.0 km, just off the 33 end | (-3, -2) through (+0.2, -3) to (+3.3, -3) |
| Apollo/Saturn V Center | 113 / 2.6 km | (+2.4, -1.1) |
| Visitor Complex | 173 / 10.1 km | (+1.2, -10.1) |
| Titusville | 269 / 11.1 km (6.0 nm) | (-11.1, -0.2) |
| Max Brewer bridge (Indian River) | 273 / 10.2 km | (-10.2, +0.6) |
| NASA Causeway, Indian River bridge | 215 / 12.0 km | (-6.9, -9.7), runs east-west |
| NASA Causeway, Banana River bridge | 144 / 13.9 km | (+8.1, -11.3), runs NW-SE |
| Haulover Canal | 337 / 14.7 km | (-5.9, +13.5) |
| Cape Canaveral lighthouse (black and white bands, APPROX) | 139 / 22.6 km (12.2 nm) | (+14.8, -17.2) |

Shorelines (DERIVED from OSM; x in km at each y). Interpolate linearly for a clean stylised coast.

| y km | Indian River west shore | Indian River east shore | East-side lagoon | Atlantic beach |
|---|---|---|---|---|
| +21 | -15.9 | -9.9 | Mosquito -9.7 to -4.7 | -4.5 |
| +18 | -14.8 | -11.2 | Mosquito -8.0 to -3.4 | -2.8 |
| +15 | -14.5 | -7.5 | Mosquito -6.1 to -1.2 | -1.0 |
| +12 | -13.9 | -4.9 | Mosquito -4.1 to +0.8 | +1.1 |
| +9 | -13.2 | -6.3 | Mosquito -1.6 to +3.0 | +3.2 |
| +6 | -12.7 | -8.4 | Mosquito +1.5 to +4.7 | +5.2 |
| +3 | -12.2 | -8.9 | land | +7.1 |
| 0 | -10.7 | -7.8 | land | +9.2 |
| -3 | -10.5 | -2.8 | Banana River arms +5.8 to +9.4 | +11.3 |
| -6 | -10.1 | -2.5 | Banana River +8.5 to +10.2 | +12.4 |
| -9 | -8.5 | -3.3 | Banana River +7.7 to +9.2 | +13.0 |
| -12 | -8.5 | -3.4 | Banana River +5.4 to +10.7 | +14.1 |
| -15 | -7.3 | -3.3 | Banana River +4.8 to +10.0 | +15.4 |
| -18 | -6.6 | -2.9 | Banana River +3.9 to +9.6 | +16.4 |
| -21 | -5.8 | -2.8 | Banana River +3.3 to +9.0 | +12.0 |

Simplified Atlantic coast polyline: (-10.7,31.9) (-0.9,14.8) (11.7,-3.2) (13.7,-11.2) (16.5,-17.1) (16.4,-18.3) (12.6,-20.1) (10.3,-23.0) (8.8,-29.7). The sharp point near (16.5,-17.5) is Cape Canaveral itself.

Approach flavour: orbiters cross the Titusville-Mims area, swing out over the Atlantic, and circle to 33 from the south-east or 15 from the north-west; they go subsonic over the Indian River (KSC-FS).

Ground colours (APPROX, eyeballed palette): concrete #C9C6BC, asphalt shoulders #6B6A66, palmetto/scrub #4F6B3A, marsh #6F7F4A, lagoon #2F5B66 with tannin-brown shallows #5B5A3C, Atlantic #1F5F85, beach #E8DDC0, crawlerway river-rock #B9AE97.

### 3.4 Edwards AFB map

**One-line picture:** a concrete runway whose north-east end simply runs out on to a vast cream-coloured dry lake, ringed by low brown buttes.

Lakebed runways on Rogers (current layout; lengths WP-Edwards, geometry OSM). TM uses the shuttle-era names 17L, 23L and so on.

| Runway | Length | Marked width | True heading | Ends, km (x, y) |
|---|---|---|---|---|
| 17/35 | 39,097 ft / 11.9 km (7.5 mi) | 900 ft, as three 300 ft lanes | 189 / 009 | N (+4.1, +2.9) to S (+2.2, -8.9) |
| 15/33 | 29,487 ft / 9.0 km | 300 ft | 168 / 348 | N (+1.1, +7.9) to S (+3.1, -0.8) |
| 05L/23R | 22,175 ft / 6.8 km | 300 ft | 064 / 244 | W (0.0, +4.0) to E (+6.0, +6.9) |
| 05R/23L | 14,999 ft / 4.6 km | 300 ft | 064 / 244 | beside 05L/23R at its east end |
| 18/36 | 23,086 ft / 7.0 km | 900 ft, three lanes | 199 / 019 | N (+3.4, +9.9) to S (+1.1, +3.2) |
| 07/25 | 23,100 ft / 7.0 km | 300 ft | 084 / 264 | W (-1.3, -7.2) to E (+5.7, -6.4) |
| 09/27 | 9,991 ft / 3.0 km | 300 ft | 111 / 291 (OSM) | near (+1.3, -8.0) |
| 12/30 | 9,235 ft / 2.8 km | 600 ft | 136 / 316 | runs NW on to the compass rose |

The 17/35 end positions come from map markers quoted in WP-Edwards; the heading is DERIVED from them. Lakebed lines are black (WP-Edwards).

| Feature | Bearing / distance | Offset km |
|---|---|---|
| Main runway lakebed overrun, far end | 058 / 5.8 km | (+4.9, +3.0) |
| NASA Dryden (now Armstrong) ramp, NW shore of the lake | 357 / 5.1 km APPROX | (-0.3, +5.0) |
| Compass rose, about 4,000 ft (1.2 km) across, billed as the world's largest (WP-Edwards) | 010 / 5.5 km APPROX | (+1.0, +5.4) |
| Main base hangars | along the NW side of the main runway APPROX | (-1.5, +1.5) |
| South Base strip 07/25 | 125 / 1.6 km | (+1.3, -0.9) |
| North Base strip 06/24 | 011 / 9.7 km | (+1.9, +9.5) |
| Rosamond Dry Lake, 21-22 sq mi | 255 / 17 km | centre (-17, -8) |
| North Edwards / Boron | 024 / 17.7 km and 058 / 23.3 km | (+7.3, +16.2) and (+19.6, +12.5) |
| Mojave (town) | 293 / 30.3 km | (-27.9, +11.8) |
| Soledad Mountain, 1,262 m, sharp cone | 287 / 29.1 km | (-27.8, +8.5) |
| Rosamond / Lancaster | 263 / 30.5 km and 225 / 32.6 km | (-30.3, -3.7) and (-23.1, -23.0) |
| Haystack Butte, 1,030 m | 100 / 24.7 km | (+24.3, -4.3) |
| Castle Butte, 949 m | 001 / 23.2 km | (+0.4, +23.2) |
| Red Buttes, 1,037 m / Kramer Hills, 1,010 m | 107 / 32.8 km and 091 / 34.2 km | (+31.4, -9.6) and (+34.2, -0.6) |
| Tehachapi Mountains, Double Mountain summit | 285 / 56.8 km | (-54.9, +14.4); blue-grey ridge across the whole west-north-west horizon |
| San Gabriel Mountains | about 170-215, 55-65 km APPROX | long high southern skyline, snow-capped in winter |

Rogers outline, main mapped body (DERIVED, OSM, simplified): (5.2,-3.4) (1.4,-3.3) (2.3,-0.9) (2.9,-0.6) (2.0,1.0) (2.4,1.6) (0.7,3.2) (0.7,7.6) (3.3,10.1) (6.4,8.4) (9.1,5.6) (8.5,3.8) (9.3,1.5) (8.0,0.3) (7.5,-1.2) (7.3,-2.1) (5.7,-3.3).

The OSM shape omits the southern lobe. The lake is described as a rough figure eight, 12.5 mi (20 km) by up to 5.5 mi (8.9 km) (WP-Rogers), and marked runways extend to y = -9, so add an APPROX lobe: (1.4,-3.3) (0,-5) (-1.8,-7) (-0.5,-9.5) (3,-10) (6,-8) (6,-5.5) (5.2,-3.4).

Rosamond outline (DERIVED, OSM): (-16.4,-4.5) (-14.9,-5.2) (-13.5,-7.2) (-12.9,-9.3) (-13.3,-11.2) (-19.4,-12.2) (-20.9,-11.8) (-21.6,-10.0) (-21.0,-4.5).

Area quoted for Rogers is 44 sq mi (114 km2) by NASA (DFRC-FS) and 65 sq mi by Wikipedia.

Ground colours (APPROX): lakebed clay #D9CBB0 (bleached, almost white at noon; pink-gold at dawn), polygonal mud-crack texture; desert scrub #A8926B with dark creosote dots #6F6A4A; runway concrete #BDB8AD; painted lines #2B2926; buttes #8A6B4F; distant ranges #7E8AA0.

### 3.5 White Sands Space Harbor map

**One-line picture:** a giant dark X drawn on a blinding white plain, dunes to the east, jagged brown mountains close on the west.

| Feature | Bearing / distance from 17/35 midpoint | Offset km |
|---|---|---|
| Full-strip ends of 17/35, overruns included | 007 and 187 / 5.5 km | (+0.7, +5.5) and (-0.7, -5.5) |
| Full-strip ends of 23/05 | 063 / 4.8 km and 245 / 5.8 km | (+4.3, +2.2) and (-5.3, -2.4) |
| Runway 20/02 ends | NW quadrant of the X | (+0.2, +3.5) and (-3.6, -1.0) |
| Tow-way, about 400 ft wide, to the deservice pad | leaves the south end of 17/35 to the SW | |
| White gypsum dune field | begins 3-9 km east, reaches about 20 km east | outline below |
| Alkali Flat | around the runways and to the south-east | centre of mapped patch (+13.7, -13.7) |
| Lake Lucero (seasonal playa) | 180 / 28.1 km | (0, -28.1) |
| White Sands NP visitor centre | 128 / 29.4 km | (+23.2, -18.1) |
| Holloman AFB | 109 / 30.8 km (16.6 nm) | (+29.1, -10.1) |
| Alamogordo | 096 / 43.2 km | (+42.9, -4.7) |
| San Andres Mountains (N-S wall along the west) | nearest named peaks: Black Top 306 / 23.2 km (2,147 m); San Andres Peak 200 / 31.6 km (2,459 m); Salinas Peak 345 / 40.9 km (2,715 m) | (-18.9,+13.5) (-10.9,-29.7) (-10.4,+39.5) |
| Organ Mountains needles | 191 / 67.7 km (2,708 m) | (-13.3, -66.4) |
| Sacramento Mountains (N-S wall along the east) | Alamo Peak 098 / 57 km (2,820 m); Sacramento Peak 107 / 58.6 km (2,821 m) | (+57, -8) (+56.0, -17.1) |
| Sierra Blanca, snow-capped in winter APPROX | 050 / 74.4 km | (+56.7, +48.1) |
| Trinity Site | 356 / 81.8 km | (-5.2, +81.7) |

Dune-field outline (DERIVED, OSM): (18.0,-15.2) (17.3,-16.6) (18.2,-18.4) (11.8,-21.5) (6.4,-20.9) (10.2,-16.5) (12.4,-6.2) (9.1,-5.6) (3.6,-1.4) (3.3,2.9) (4.2,5.0) (1.9,8.8) (9.6,11.4) (13.3,9.6) (16.0,3.9) (17.6,0.7) (16.8,-5.3) (21.1,-9.9).

Dunes are up to 60 ft (18 m) high, the active ones march north-east by more than 30 ft (9 m) a year, and winds can pass 50 mph (HAER-27, CONFIRMED). Prevailing wind direction from the south-west is therefore a safe default for blowing-sand effects. Runway top layer: a thin soft skin of gypsum over a hard-packed base (HAER-28B; its thickness is garbled in the scan, probably 1-2 in).

Ground colours (APPROX): gypsum dunes #F4F2EC with cool blue shadows #C9D3DE; alkali flat #DCD6C8; markings #2A2A2A; sparse yucca #7D8455; San Andres #8C6E5A by day, violet #6C5B7B at dusk; Sacramentos forested blue-green #5E7268.

---

## 4. Loading tips and easter eggs

| # | Tip | Status and source |
|---|---|---|
| 1 | Kennedy's runway is nicknamed the "gator tanning facility". Some of the centre's 4,000 or so alligators like to sunbathe on it. | WP-Shuttle_Landing_Facility (cites NASA "Alligators and Rocketships" and Palm Beach Illustrated) |
| 2 | The twin sonic boom is two claps a fraction of a second apart, from shock waves off the nose and the wing. NASA compared the peak with half the force on your ears of slamming a car door with the windows shut. | CONFIRMED KSC-FS |
| 3 | Jack Lousma said he would have liked Kennedy's runway "half as wide and twice as long". | WP-Shuttle_Landing_Facility, citing his 2010 oral history |
| 4 | Kennedy is a wildlife refuge with over 330 bird species. Runway crews used pyrotechnics, noise-makers and careful grass cutting to keep birds away. | CONFIRMED KSC-FS |
| 5 | After a vulture hit Discovery's tank at launch in 2005, Kennedy launched a roadkill clean-up to make the place less attractive to vultures. | CONFIRMED https://www.cbsnews.com/news/for-astronauts-sake-pick-up-roadkill/ |
| 6 | No engines, no go-around. The orbiter gets exactly one try. | CONFIRMED KSC-FS |
| 7 | An airliner glides down at 3 degrees. The orbiter comes down at 18-20. | CONFIRMED KSC-FS |
| 8 | To practise, astronauts flew a Gulfstream II with its main wheels down and both engines in reverse thrust, in flight. | CONFIRMED https://www.aopa.org/news-and-media/all-news/1997/march/pilot/shuttle-training-aircraft |
| 9 | Commanders logged roughly 900-1,000 practice landings in that jet without touching the ground. A green light meant "you have landed", with the wheels still about 22 ft up, because that is where a shuttle pilot's eyes would be. | CONFIRMED AOPA (about 900); HAER-27 says 500 to 1,000 approaches |
| 10 | White Sands had look-alikes of the Kennedy, Edwards and overseas abort runways, drawn in the gypsum. | CONFIRMED HAER-28B |
| 11 | The orbiter only landed at White Sands once. Gypsum was still falling out of Columbia years later. | Landing CONFIRMED TM; dust WP-STS-3, quoting Charles Bolden |
| 12 | Atlantis once landed 623 ft before the runway began. On a dry lake, nobody minds much. | CONFIRMED TM, MSE-37 |
| 13 | The slowest shuttle landing was 155 knots, the fastest 222. | CONFIRMED TM |
| 14 | The most delicate touch in the record book is listed as 0 ft/s (STS-47, 1992). | CONFIRMED TM (rounded or soft data; 0.3 ft/s on STS-52 is the next) |
| 15 | The Edwards compass rose is about 4,000 ft across and still points to where magnetic north was in the 1950s. | WP-Edwards |
| 16 | In the Second World War, Edwards' lake had a 650 ft fake Japanese cruiser on it, nicknamed "Muroc Maru". | WP-Rogers_Dry_Lake (cites the National Park Service) |
| 17 | Rosamond Dry Lake is so flat that it curves less than 18 inches in 30,000 feet. | CONFIRMED DFRC-FS |
| 18 | Kennedy's night-landing lights: 16 xenon lamps of up to a billion candela each. Only the ones behind you are switched on. | CONFIRMED KSC-FS |
| 19 | Three black granite plaques beside Kennedy's runway mark where Discovery, Endeavour and Atlantis stopped for the last time. | CONFIRMED https://www.space.com/16460-final-space-shuttle-landing-plaque-sts-135.html |
| 20 | Landing at Kennedy saved about five days compared with Edwards and avoided the ferry flight home on a 747. | CONFIRMED KSC-FS |
| 21 | About 25 special vehicles and 150 people were waiting for every landing. They first stopped 1,250 ft away and sniffed for toxic gas. | CONFIRMED KSC-FS |
| 22 | The drag chute is 40 ft wide, pulled out by a 9 ft pilot chute fired from a mortar, and dropped at about 30 knots. | CONFIRMED KSC-FS. As flown, jettison was mostly 45-60 kt groundspeed (TM) |
| 23 | Kennedy's runway is not flat: it falls 24 inches from the centre line to the edge so rain runs off. | CONFIRMED KSC-FS |
| 24 | STS-79 was the first US spaceflight with a woman, Linda Ham, as entry and landing flight director. | CONFIRMED TM |
| 25 | Pilots called it the "flying brick" (also "flying brickyard", for the tiles). | APPROX: widely repeated, no primary source found. Subsonic glide ratio about 5:1, hypersonic about 1:1 (https://www.aopa.org/news-and-media/all-news/1999/april/pilot/no-go-around ) |
| 26 | The orbiter has no landing lights. They would have had to survive re-entry. | WP-STS-8 |

Easter-egg ideas grounded in the above: a sunbathing alligator on the overrun; three granite plaques, with Atlantis' at 11,361 ft on runway 15; a white STA jet flying the approach ahead of you and calling the winds, in contrast to STS-37; a "Muroc Maru" silhouette on the lakebed; the compass rose used as a bonus target; a gypsum puff that never quite leaves the cockpit after a White Sands level.

---

## 5. Gaps and cautions

- Peak or gust winds were not extracted for every flight. STS-114's official wind was not found in the parsed pages.
- Not verified here: the exact position of the compass rose, Dryden ramp, base hangars, the southern lobe of Rogers Dry Lake, all hex colours, and crew first/last pairing in the master table.
- OSM and FAA data describe today's layout. During the shuttle era Kennedy's tower stood elsewhere (a portable tower mid-field, then a new one from 2003), and the hangars beside the apron changed over time.
- A few TM entries contain typos. Values here were cross-checked with stop position minus touchdown position; STS-41-B and STS-51-D differ from their printed rollouts by 8 ft and 132 ft, and the printed values are kept.
