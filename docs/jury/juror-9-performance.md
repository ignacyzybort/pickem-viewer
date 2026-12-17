# Juror 9 - The Performance Engineer

Grading every idea 0-10 for runtime cost, memory, battery and smoothness on low-end phones.
Higher is better: 10 = free at runtime, 8-9 = light and trivially smooth, 6-7 = moderate per-frame
work that a frame budget can absorb, 4-5 = heavy per-frame or continuous work, 2-3 = severe
(encoding, mass simulation), 0-1 = not viable on low-end hardware.

## S - build next

1. S01 Match Killing Blow: 9 - paced text beats, no per-frame cost.
2. S02 Ghost Bracket: 7 - several timeline states held and crossfaded at once.
3. S03 Coin Forge: 7 - tiered coin shading; cache one sprite per tier.
4. S04 Career Card: 9 - one-time aggregate, then a static card.
5. S05 Nemesis Board: 9 - static aggregate list.
6. S06 Consensus Shadow: 8 - light overlay math on imported data.
7. S07 VOD Beat Links: 10 - DOM anchors only.
8. S08 Accessible Story: 9 - text transcript; reduced motion cuts cost further.
9. S09 Era Skins: 7 - several distinct looks, each needs its own cached assets.
10. S10 Story Video Export: 2 - realtime canvas capture plus encoding, battery and thermal killer.

## A - strong, do soon

11. A01 What-If Forks: 7 - branch recompute, only one path rendered at a time.
12. A02 Upset Ladder: 9 - one ranking pass plus text.
13. A03 Streak Ribbon: 8 - many tiny ticks, but static shapes.
14. A04 Field Swarm Beacon: 5 - swarm draw cost scales with the whole field.
15. A05 Coin Ring: 9 - a few arcs per Major.
16. A06 Swing Meter: 9 - a single polyline.
17. A07 Hold the Score: 10 - a counter with easing.
18. A08 Callback Threads: 9 - icon and text callbacks only.
19. A09 Lower-Third Narration: 9 - DOM captions.
20. A10 Epilogue Montage: 8 - montage of already-cached scenes.
21. A11 Percentile Ladder: 9 - one-time percentile math.
22. A12 Chalk Index: 9 - cheap strategy replay.
23. A13 Past-You Baseline: 9 - rolling averages.
24. A14 Hot Hand Streak: 7 - animated flame wants cached frames.
25. A15 Accuracy Ranks: 10 - badge text.
26. A16 Perfect Stage Trophy: 9 - one badge, diamond variant cached.
27. A17 Mood Engine: 6 - palette plus particles on every scene.
28. A18 Viewer Pass Replica: 7 - dense static UI; cache as one layer.
29. A19 Team Tint: 10 - palette swap only.
30. A20 Blind Spot: 9 - aggregate accuracy table.
31. A21 Champion Ledger: 9 - static table.
32. A22 Homer Index: 9 - simple ratio.
33. A23 Luck Dial: 9 - recolor only.
34. A24 Blind Reveal: 8 - interactive but light.
35. A25 Timeline Scrubber: 6 - re-render per scrub frame; needs throttle.
36. A26 Beat Your Past Self: 7 - interactive replay state.
37. A27 Emotional Beats: 8 - one detection pass, then labels.
38. A28 Share Card Export: 7 - one-shot PNG render; JSON is free.
39. A29 Friend Overlay + Bracket Duel: 6 - two datasets redrawn side by side.
40. A30 Consensus Import: 7 - parse and aggregate files once.
41. A31 Split-Screen Watch Party: 5 - two live render contexts.
42. A32 Three Doors: 8 - simple scene set.
43. A33 Swiss Elevator: 8 - simple scene set.
44. A34 Waiting-Room Scale: 9 - text and a small gauge.
45. A35 Pick'Em Ghosts: 8 - a handful of avatar sprites.
46. A36 HUD Corner: 9 - one badge thumbnail.
47. A37 Time-lapse Trophy Room: 6 - many coins scrubbed across history.
48. A38 Autopsy Theater: 6 - layered zoom scenes per miss.
49. A39 Monte Carlo Oracle: 3 - 10k sims must run in a worker or ahead of time.
50. A40 Cursed Team Graveyard: 9 - static tombstones.
51. A41 Parallax Dolly-in: 7 - per-frame transforms on layers.
52. A42 Spring Stamp + Shard Burst: 6 - short shard burst, fine if capped.
53. A43 Iris Wipe + Focus-pull: 5 - blur is the most expensive canvas filter.
54. A44 Synth Stinger: 7 - short WebAudio cues; drone only when enabled.
55. A45 Flat Scene Graph: 9 - keeps draw cost linear and predictable.
56. A46 Offscreen Sprite Cache: 10 - removes repeated shape rasterization.
57. A47 Node Precompute: 10 - layout and easing baked at build time.
58. A48 Deterministic Frame Tests: 10 - dev-time only, zero runtime.
59. A49 Elo Backfill: 7 - one-off replay; do it at build time.
60. A50 Seed Reconstruction: 8 - one-off derivation, then static.

## B - worthwhile later

61. B01 GIF Loop: 4 - GIF encoding is heavy and memory-hungry.
62. B02 Pick'Em Card PNG: 7 - one-shot canvas export.
63. B03 Story Deep Link: 10 - hash parse, nothing else.
64. B04 Clipboard Recap: 10 - text only.
65. B05 Native Share Sheet: 9 - OS handoff of an existing artifact.
66. B06 Souvenir Origin Story: 9 - text lookup.
67. B07 Snapshot Comeback: 9 - simple scan of board deltas.
68. B08 Longest Cold Streak: 9 - simple scan.
69. B09 Blind Spot Major: 9 - simple aggregate.
70. B10 Upset Magnet: 9 - simple filter.
71. B11 Heartbreak Index: 9 - simple filter.
72. B12 Sticker-sheet Ornaments: 8 - tiny repeated textures, cache once.
73. B13 Roster Trace: 7 - external lineup payload is the cost.
74. B14 Language Externalization: 10 - strings only.
75. B15 High-contrast Theme Variant: 10 - palette override.
76. B14 Captions Toggle: 9 - text overlay toggling (duplicate ID in source).

## C - cheap polish

77. C01 Tournament trophy shelf: 9 - a few icons in the stub.
78. C02 Copy-to-clipboard stats line: 10 - text.
79. C03 Print stylesheet: 10 - zero runtime, print-only CSS.
80. C04 Keyboard shortcuts help sheet: 10 - static overlay.

## Wave 2 additions

### Cinematic

81. W2-001 Countdown Leader: 9 - simple number animation.
82. W2-002 One-Shot Oner: 7 - long per-frame camera tween.
83. W2-003 Zoom-Through Transition: 8 - scale transforms on cached layers.
84. W2-004 Dolly-Zoom Gut Punch: 7 - per-frame scale and FOV pairing.
85. W2-005 Foreshadow Cutaway: 9 - brief cutaway.
86. W2-006 Whip-Pan Anthology Links: 6 - motion blur between chapters is costly.

### Sound

87. W2-007 Record Leitmotif: 7 - one audio asset held in memory.
88. W2-008 Crowd Swell Engine: 5 - continuous synthesized crowd drains battery.
89. W2-009 Round-Clock Foley: 8 - short one-shot sounds.
90. W2-010 Era Timbre Bank: 7 - several samples loaded per era.
91. W2-011 Drone-Driven Particles: 4 - audio analysis feeding particles every frame.
92. W2-012 Stereo Bracket Field: 7 - light stereo panning.

### Typography

93. W2-013 Split-Flap Scoreboard: 6 - dozens of flipping glyphs per beat.
94. W2-014 Kinetic Verdict: 8 - transform-only type animation.
95. W2-015 Glyph Collapse: 6 - per-glyph animation adds up fast.
96. W2-016 Arena Marquee: 8 - one scrolling text strip.
97. W2-017 Teletype Ledger: 9 - cheap character reveal.
98. W2-018 Baseline Snap Grid: 10 - static layout.

### Color

99. W2-019 Major Palette DNA: 10 - palette tokens only.
100. W2-020 Verdict Shape Code: 10 - shape swap.
101. W2-021 Spotlight Stage: 7 - gradient mask per frame.
102. W2-022 Color Script Strip: 9 - static swatches.
103. W2-023 Holo Payoff: 6 - shimmering foil gradient is fill-heavy.
104. W2-024 Legend Ink: 10 - text.

### Pacing

105. W2-025 Two Cuts (full + 90s digest): 8 - two timelines, one playing.
106. W2-026 Reading-Time Holds: 9 - timing logic only.
107. W2-027 Montage Compression: 9 - reuses cached scenes.
108. W2-028 Hush Before Verdict: 10 - a pause.
109. W2-029 Motion Match Cut: 9 - good cut, cheap.
110. W2-030 Accelerando: 9 - playback rate ramp.

### Suspense

111. W2-031 Spoiler Curtain: 10 - hide and reveal.
112. W2-032 Cut-Line Vigil: 9 - one held line.
113. W2-033 Lock Countdown: 9 - timer text.
114. W2-034 Near-Miss Margin: 9 - margin math plus text.
115. W2-035 Cliffhanger Handoff: 9 - scene handoff.
116. W2-036 Delayed Verdict Deck: 10 - delay logic.

### Humor

117. W2-037 Excuse Audit: 9 - text list.
118. W2-038 Cope Dashboard: 8 - small stat dashboard.
119. W2-039 Hindsight Horoscope: 9 - generated text.
120. W2-040 Pundit Mode: 8 - one extra narration layer.
121. W2-041 Most Certain Wrong: 9 - one scan and a card.
122. W2-042 Group Chat Autopsy: 8 - bubble layout.

### Data journalism

123. W2-043 Footnote Engine: 9 - footnote anchors.
124. W2-044 Sources & Methods Appendix: 10 - static text.
125. W2-045 Wilson Bars: 9 - a few interval bars.
126. W2-046 Leverage Autopsy: 8 - leverage math per match.
127. W2-047 Headline Audit: 10 - text.
128. W2-048 Denominator File: 10 - text.

### Odds/poker

129. W2-049 Pot Odds Picker: 9 - arithmetic.
130. W2-050 Bad Beat Replayer: 7 - replays a scene sequence.
131. W2-051 Run-Good Ledger: 9 - static ledger.
132. W2-052 Tells Deck: 8 - card stack UI.
133. W2-053 All-In Spotlight: 7 - spotlight effect.
134. W2-054 Tilt Meter: 8 - one small animated meter.

### Museum

135. W2-055 Vitrine Mode: 7 - glass reflections per frame.
136. W2-056 Accession Plaques: 10 - text plaques.
137. W2-057 Audio Guide: 6 - narration audio memory and battery.
138. W2-058 Wing Map: 8 - static map with hotspots.
139. W2-059 Red Rope Route: 8 - guided path overlay.
140. W2-060 Night Lighting: 8 - dim palette and vignette.

### Broadcast

141. W2-061 Telestrator Take: 7 - live stroke drawing, cleared each frame.
142. W2-062 Replay Wipe: 8 - wipe over cached frames.
143. W2-063 Halftime Desk: 7 - desk set pieces.
144. W2-064 Stat Card Slam: 8 - one card animation.
145. W2-065 Two-Voice Booth: 7 - two audio streams.
146. W2-066 Post-Game Presser: 8 - simple set.

### Testing

147. W2-067 Golden Archive Fixtures: 10 - test data only.
148. W2-068 Parser Property Fuzzing: 9 - dev-time CPU only.
149. W2-069 Timing Budget Assertions: 10 - dev-time checks.
150. W2-070 Pixel-Diff Scene Baselines: 9 - CI image diffing, not shipped.
151. W2-071 Offline Single-File Smoke Test: 10 - dev-time only.
152. W2-072 Cross-Engine CI Matrix: 9 - CI minutes, no runtime.

### Localization

153. W2-073 Locale Picker + Auto-Detect: 10 - trivial.
154. W2-074 Bidi-Safe Composition: 9 - layout rules only.
155. W2-075 Glyph-Subset Font Embeds: 8 - smaller per-locale payloads, more files.
156. W2-076 Glossary-Term Policy: 10 - text policy.
157. W2-077 Localized Share Artifacts: 8 - render per locale on export.
158. W2-078 Fan Translation Kit: 10 - tooling only.

### Interchange

159. W2-079 Versioned Archive Schema: 9 - parse field.
160. W2-080 Legacy Export Migrator: 9 - one-time conversion.
161. W2-081 Team Identity Registry: 9 - lookup table.
162. W2-082 Merge Ledger: 9 - log entries.
163. W2-083 Lossless Round-Trip Export: 8 - serialize and re-parse once.
164. W2-084 Friend Share Bundle: 8 - bundle import once.

### Performance

165. W2-085 Adaptive Resolution Scaler: 10 - directly saves low-end GPUs.
166. W2-086 Frame Budget Governor: 10 - caps work per frame.
167. W2-087 Idle/Hidden Pause Gate: 10 - stops all work when hidden.
168. W2-088 Baked Scene Backdrops: 10 - pre-rasterized, drawn once.
169. W2-089 Clock-Driven Timeline: 9 - deterministic, no drift rework.
170. W2-090 Glyph Atlas Text Cache: 10 - text becomes one blit.

### Privacy

171. W2-091 Sealed Share Pack: 8 - one-time encrypt on share.
172. W2-092 Pseudonym Vault: 9 - small local map.
173. W2-093 Offline Seal (CSP): 10 - policy, no runtime cost.
174. W2-094 Privacy Receipt: 10 - text.
175. W2-095 Panic Wipe: 9 - one-time clear.
176. W2-096 Tamper-Evident Import Stamp: 8 - hash check on import.

### Social

177. W2-097 Cold-Open Rewind: 8 - one rewind sequence.
178. W2-098 Vertical Stage: 9 - portrait layout, no extra draw.
179. W2-099 Karaoke Captions: 9 - text highlight.
180. W2-100 Perfect Loop: 8 - loop seam tuning.
181. W2-101 Stitch Slot: 9 - a slot in the timeline.
182. W2-102 One-Major Speedrun: 8 - fast playback, fewer frames drawn.

### Mobile

183. W2-103 Portrait Scene Grammar: 9 - layout only.
184. W2-104 Scroll-Snap Story: 9 - native scrolling is efficient.
185. W2-105 Thumb-Zone Transport: 10 - control placement.
186. W2-106 Chapter Deck Sheet: 9 - one sheet UI.
187. W2-107 Pocket Install: 9 - PWA manifest.
188. W2-108 Low-Power Canvas: 10 - cuts resolution and effects.

### Speedrun

189. W2-109 Major Any% Timer: 10 - text counter.
190. W2-110 Ghost Cursor Replay: 8 - replays a cursor path.
191. W2-111 Split Board with Deltas: 9 - small table.
192. W2-112 Seeded Daily Challenge: 8 - deterministic RNG.
193. W2-113 Rank Ladder from PB: 9 - local sort.
194. W2-114 Practice Checkpoints: 8 - state save and restore.

### Wildcard

195. W2-115 Tarot Spread: 8 - card layout with a few flips.
196. W2-116 Motif Score: 8 - motif matching pass.
197. W2-117 Past-You Deposition: 8 - Q&A scene state.
198. W2-118 Split Board: 8 - split layout.
199. W2-119 Pick'Em Horoscope: 9 - generated text.
200. W2-120 Quilt of Picks: 7 - many cells, but one static raster.

## Upgrades proposed (B/C -> A)

201. U-01 Living Poster (B01): 7 - looping canvas animation, cheap if cached.
202. U-02 Storyboard Zine (C03): 10 - print-only layout.
203. U-03 Heartbreak Requiem (B11): 6 - music plus slow scene, audio memory.
204. U-04 Tuned Trophy Shelf (C01): 8 - a few more cached icons.
205. U-05 Printed Program (C03): 10 - print-only.
206. U-06 Caption System (B14): 9 - text overlays.
207. U-07 Accessibility Grade Pipeline (B15): 10 - audit tooling only.
208. U-08 Poster-Grade Share Card (B02+C03): 6 - huge offscreen render on export.
209. U-09 Verdict Loop (B01): 8 - short cached loop.
210. U-10 Landing Beat (B03): 9 - one timing beat.
211. U-11 Heartbreak Theater (B11): 6 - multi-layer scene per heartbreak.
212. U-12 Cold Streak Countdown (B08): 9 - counter.
213. U-13 Tone Dial (B04): 9 - control only.
214. U-14 Heartbreak Cardiogram (B11): 8 - one animated line.
215. U-15 Cold Streak Null Model (B08): 7 - simulation; cache the result.
216. U-16 Heartbreak Ledger (B11): 9 - static ledger.
217. U-17 Comeback Percentile (B07): 9 - one-time percentile math.
218. U-18 Pot-Sized Heartbreaks (B11): 9 - arithmetic.
219. U-19 Downswing Diagnostic (B08): 8 - aggregate pass.
220. U-20 Exhibition Catalog (C03): 10 - print-only.
221. U-21 Provenance Plaque (B06): 10 - text plaque.
222. U-22 Comeback Desk (B07): 8 - one desk scene.
223. U-23 Season Opener Pan (C01): 9 - single pan.
224. U-24 Caption Parity Harness (B14): 10 - test-only.
225. U-25 Contrast-Gated Palettes (B15): 10 - palette checks.
226. U-26 ICU Message Layer (B14): 9 - string formatting.
227. U-27 Localized Caption Track (B14): 9 - text track.
228. U-28 Stable-Node Deep Links (B03): 10 - id lookup.
229. U-29 Round-Trip Recap Format (B04): 10 - text.
230. U-30 Worker-Encoded GIF (B01): 5 - encoder off main thread, still heavy.
231. U-31 Indexed Deep Link (B03): 10 - index lookup.
232. U-32 Redaction-Gated Share Sheet (B05): 9 - filter before share.
233. U-33 Content-Free Deep Link (B03): 10 - tiny payload.
234. U-34 Signature Loop (B01): 8 - short loop.
235. U-35 Silent-First Captions (B14): 10 - text-first, no audio.
236. U-36 Share the Live Frame (B05): 8 - one frame grab.
237. U-37 Resume Where You Left Off (B03): 10 - one stored position.
238. U-38 Split-Encoded Deep Link (B03): 10 - compact payload.
239. U-39 Run Card Export (C02): 9 - one small render.
240. U-40 Command Palette + Timecode (C04): 9 - overlay UI.
241. U-41 Fold-and-Staple Zine (C03): 10 - print-only.
