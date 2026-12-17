# Juror 1 - The Engineer

Grades 0-10 for buildability and technical soundness in this stack (dependency-free, self-contained HTML viewer, Node + vanilla JS, canvas story mode). 10 = fits the stack perfectly, near-zero risk; 0 = needs a backend or breaks the single-file promise. Grades reflect engineering feasibility only, not whether the idea is good.

## S - build next

1. S01 Match Killing Blow: 9 - pure timeline pacing on an existing scene, no new plumbing.
2. S02 Ghost Bracket: 8 - branch state is just alternate pick arrays re-rendered by the same story.
3. S03 Coin Forge: 8 - procedural canvas coin from hit-rate thresholds, fully asset-free.
4. S04 Career Card: 9 - plain aggregation over local history JSON.
5. S05 Nemesis Board: 9 - group losses by team, trivial join.
6. S06 Consensus Shadow: 6 - solid UI, but hinges on sourcing real consensus pick data.
7. S07 VOD Beat Links: 7 - links are easy; timestamp curation and URL rot are the cost.
8. S08 Accessible Story: 8 - DOM transcript, reduced motion and keyboard are doable; canvas a11y mirror takes care.
9. S09 Era Skins: 7 - palette swap is easy; CRT pixel effects need a perf budget.
10. S10 Story Video Export: 7 - MediaRecorder works in Chrome, but MP4 support is uneven.

## A - strong, do soon

11. A01 What-If Forks: 8 - swap one pick and replay the same renderer.
12. A02 Upset Ladder: 8 - ranking-gap math if rankings exist, scoreline surprise as fallback.
13. A03 Streak Ribbon: 9 - tick rendering, one line of layout.
14. A04 Field Swarm Beacon: 7 - canvas dots are easy; needs field distribution data.
15. A05 Coin Ring: 8 - concentric arcs on canvas, pure math.
16. A06 Swing Meter: 8 - running confidence polyline.
17. A07 Hold the Score: 9 - a timed beat and a count-up.
18. A08 Callback Threads: 8 - cross-Major motif detection is a small heuristic.
19. A09 Lower-Third Narration: 9 - caption lower-thirds, DOM or canvas.
20. A10 Epilogue Montage: 9 - tally plus one question, simple composition.
21. A11 Percentile Ladder: 6 - math is trivial but needs an archive pool you may not have.
22. A12 Chalk Index: 8 - replay the always-favorite strategy against results.
23. A13 Past-You Baseline: 9 - rolling average over your own Majors.
24. A14 Hot Hand Streak: 9 - run-length detection.
25. A15 Accuracy Ranks: 8 - threshold table, cosmetic only.
26. A16 Perfect Stage Trophy: 9 - a rare-condition badge check.
27. A17 Mood Engine: 7 - palette/particle mapping per result is easy but subjective.
28. A18 Viewer Pass Replica: 8 - static museum layout with slots and checklist.
29. A19 Team Tint: 9 - swap theme variables from team colors.
30. A20 Blind Spot: 9 - per-team accuracy with a min-sample guard.
31. A21 Champion Ledger: 8 - needs actual finishes per team per Major joined in.
32. A22 Homer Index: 9 - pick frequency vs win frequency.
33. A23 Luck Dial: 7 - lock/coin-flip/heart classification is a heuristic without odds.
34. A24 Blind Reveal: 8 - small interactive state machine over the timeline.
35. A25 Timeline Scrubber: 8 - seekable timeline; hold-to-slow is a time-scale change.
36. A26 Beat Your Past Self: 7 - replay UI is fine, needs the per-match pick record.
37. A27 Emotional Beats: 7 - detectors are heuristics; "nail-biter" is a judgment call.
38. A28 Share Card Export: 8 - canvas.toBlob PNG plus a JSON dump.
39. A29 Friend Overlay + Bracket Duel: 7 - file import and diff offline; value depends on friends exporting.
40. A30 Consensus Import: 7 - merge files offline; meaningful only with many shares.
41. A31 Split-Screen Watch Party: 6 - two synchronized timelines double the scene state and layout.
42. A32 Three Doors: 8 - diagram scene with teach copy.
43. A33 Swiss Elevator: 8 - diagram of 0-0 to 3-x, content-heavy but simple.
44. A34 Waiting-Room Scale: 7 - Buchholz explainer needs tiebreak data to be honest.
45. A35 Pick'Em Ghosts: 8 - small avatar set beside team rows.
46. A36 HUD Corner: 7 - badge layout easy, needs a VOD thumbnail asset.
47. A37 Time-lapse Trophy Room: 8 - one coin per Major, scrub across history.
48. A38 Autopsy Theater: 8 - one scene template instantiated per miss.
49. A39 Monte Carlo Oracle: 8 - 10k runs is fast in JS; the model assumptions are the risk.
50. A40 Cursed Team Graveyard: 9 - tombstones straight from loss data.
51. A41 Parallax Dolly-in: 9 - camera transform with layered depth.
52. A42 Spring Stamp + Shard Burst: 9 - spring easing plus particles.
53. A43 Iris Wipe + Focus-pull: 9 - clip-path circle plus scale/blur transition.
54. A44 Synth Stinger: 7 - WebAudio oscillators are easy; a good-sounding stinger is the work.
55. A45 Flat Scene Graph: 10 - foundational: typed nodes compiled to one linear timeline.
56. A46 Offscreen Sprite Cache: 10 - cache repeated shapes offscreen, stays asset-free.
57. A47 Node Precompute: 9 - bake layout/easing to JSON at build time.
58. A48 Deterministic Frame Tests: 10 - golden snapshots of timelines and frames.
59. A49 Elo Backfill: 8 - deterministic replay; data completeness is the caveat.
60. A50 Seed Reconstruction: 7 - layout plus records may not uniquely determine seeds.

## B - worthwhile later

61. B01 GIF Loop: 6 - hand-rolled GIF encoder; palette quantization is the pain.
62. B02 Pick'Em Card PNG: 8 - single-canvas snapshot.
63. B03 Story Deep Link: 8 - hash state restore, no server needed.
64. B04 Clipboard Recap: 9 - text template plus clipboard API.
65. B05 Native Share Sheet: 7 - navigator.share needs a gesture and a secure context.
66. B06 Souvenir Origin Story: 6 - needs souvenir drop data you may not have.
67. B07 Snapshot Comeback: 9 - max jump over a score series.
68. B08 Longest Cold Streak: 9 - run detection across Majors.
69. B09 Blind Spot Major: 9 - argmin accuracy over Majors.
70. B10 Upset Magnet: 8 - underdog wins need rankings or odds to identify.
71. B11 Heartbreak Index: 8 - decider losses from match detail.
72. B12 Sticker-sheet Ornaments: 9 - procedural textures, no assets.
73. B13 Roster Trace: 4 - needs external lineup data and constant upkeep.
74. B14 Language Externalization: 9 - one strings file plus lang attributes.
75. B15 High-contrast Theme Variant: 9 - palette override plus WCAG checks.
76. B14 Captions Toggle (duplicate ID): 9 - flip a caption layer on/off.

## C - cheap polish

77. C01 Tournament trophy shelf in the pass stub: 8 - small static illustration.
78. C02 Copy-to-clipboard stats line: 9 - trivial string plus clipboard.
79. C03 Print stylesheet for the story frames: 7 - canvas frames need raster export before print is worth it.
80. C04 Keyboard shortcuts help sheet: 9 - static overlay.

## Wave 2

81. Countdown Leader: 9 - classic film leader is pure canvas shapes and numbers.
82. One-Shot Oner: 7 - one continuous camera move is doable but readability suffers.
83. Zoom-Through Transition: 8 - scale transform between scenes.
84. Dolly-Zoom Gut Punch: 7 - layered counter-scale is doable with care.
85. Foreshadow Cutaway: 8 - brief insert of a later scene.
86. Whip-Pan Anthology Links: 8 - fast pan transition between Majors.
87. Record Leitmotif: 7 - oscillator motif per record; synth-only is fine.
88. Crowd Swell Engine: 6 - convincing crowd from noise shaping is hard.
89. Round-Clock Foley: 8 - tick clicks via WebAudio.
90. Era Timbre Bank: 7 - different synth timbres per era.
91. Drone-Driven Particles: 7 - analyser node to particles; the coupling needs care.
92. Stereo Bracket Field: 7 - panning per bracket slot, headphones-only payoff.
93. Split-Flap Scoreboard: 8 - monospace flip animation.
94. Kinetic Verdict: 9 - text animation on a verdict word.
95. Glyph Collapse: 8 - scramble-to-settle text.
96. Arena Marquee: 9 - scrolling marquee.
97. Teletype Ledger: 9 - typewriter reveal.
98. Baseline Snap Grid: 8 - a text layout grid.
99. Major Palette DNA: 8 - derive a palette per Major from its branding.
100. Verdict Shape Code: 9 - consistent shapes for hit/miss.
101. Spotlight Stage: 8 - vignette and focus mask.
102. Color Script Strip: 8 - palette timeline strip.
103. Holo Payoff: 7 - foil effect via gradients, cheap but fiddly.
104. Legend Ink: 9 - legend color consistency.
105. Two Cuts (full + 90s digest): 8 - same scene graph, two timeline lengths.
106. Reading-Time Holds: 9 - hold length from text length.
107. Montage Compression: 8 - density scaling over the same beats.
108. Hush Before Verdict: 9 - one timed beat.
109. Motion Match Cut: 8 - match transform across scenes.
110. Accelerando: 8 - tempo curve on the timeline.
111. Spoiler Curtain: 9 - data discipline: reveal only after the beat.
112. Cut-Line Vigil: 8 - needs cut-line data to be honest.
113. Lock Countdown: 9 - countdown UI.
114. Near-Miss Margin: 9 - margin arithmetic.
115. Cliffhanger Handoff: 9 - end on a question.
116. Delayed Verdict Deck: 8 - card deck reveal.
117. Excuse Audit: 7 - template copy is easy, funny is hard.
118. Cope Dashboard: 7 - joke metrics from real data.
119. Hindsight Horoscope: 6 - generative pun text is a content risk.
120. Pundit Mode: 7 - scripted commentary copy.
121. Most Certain Wrong: 9 - max-confidence miss straight from picks.
122. Group Chat Autopsy: 6 - fake chat needs good copywriting.
123. Footnote Engine: 9 - superscript refs into provenance.
124. Sources & Methods Appendix: 9 - static appendix page.
125. Wilson Bars: 9 - Wilson interval math plus bar rendering.
126. Leverage Autopsy: 8 - swing per match needs standings context.
127. Headline Audit: 8 - check each headline against the data.
128. Denominator File: 9 - disclose n for every stat.
129. Pot Odds Picker: 7 - needs odds; field frequency is a fallback.
130. Bad Beat Replayer: 8 - replay one cruel loss.
131. Run-Good Ledger: 8 - heuristic luck accounting, fine as narrative.
132. Tells Deck: 7 - classification heuristics, speculative.
133. All-In Spotlight: 9 - single-pick focus scene.
134. Tilt Meter: 7 - post-loss quality heuristic is speculative.
135. Vitrine Mode: 8 - glass-case UI chrome.
136. Accession Plaques: 9 - label cards.
137. Audio Guide: 6 - offline TTS is unreliable; it degrades to a text guide.
138. Wing Map: 8 - nav map.
139. Red Rope Route: 8 - guided path chrome.
140. Night Lighting: 8 - dark palette plus spotlights.
141. Telestrator Take: 7 - freehand annotation replay adds interaction complexity.
142. Replay Wipe: 9 - wipe transition.
143. Halftime Desk: 7 - desk layout plus analysis copy.
144. Stat Card Slam: 9 - card animation.
145. Two-Voice Booth: 6 - needs two voices; synth or text only in this stack.
146. Post-Game Presser: 7 - Q&A copy generation.
147. Golden Archive Fixtures: 10 - realistic fixture archives for every test.
148. Parser Property Fuzzing: 9 - fuzz parse_export with generated exports.
149. Timing Budget Assertions: 9 - assert per-frame cost in tests.
150. Pixel-Diff Scene Baselines: 9 - canvas snapshots need determinism first.
151. Offline Single-File Smoke Test: 10 - open file:// headless and run; protects the promise.
152. Cross-Engine CI Matrix: 7 - Safari/Firefox headless is flaky and costly.
153. Locale Picker + Auto-Detect: 9 - navigator.language plus strings.
154. Bidi-Safe Composition: 7 - RTL canvas text and mirroring is genuinely tricky.
155. Glyph-Subset Font Embeds: 5 - embeds bloat the single file; CJK is huge.
156. Glossary-Term Policy: 9 - term map plus a lint check.
157. Localized Share Artifacts: 7 - per-locale text layout on canvas cards.
158. Fan Translation Kit: 8 - export strings and a template.
159. Versioned Archive Schema: 9 - version field plus migrations.
160. Legacy Export Migrator: 8 - migrate old pickem.json forward.
161. Team Identity Registry: 8 - canonical team IDs to survive renames.
162. Merge Ledger: 8 - merge archives with provenance.
163. Lossless Round-Trip Export: 9 - export-import identity test.
164. Friend Share Bundle: 8 - bundle one Major's JSON.
165. Adaptive Resolution Scaler: 9 - cap DPR by budget.
166. Frame Budget Governor: 9 - drop effects to hold the frame budget.
167. Idle/Hidden Pause Gate: 10 - visibilitychange stops rAF, free win.
168. Baked Scene Backdrops: 9 - prerender static layers.
169. Clock-Driven Timeline: 10 - time as the single source of truth.
170. Glyph Atlas Text Cache: 8 - text atlas is complex but standard.
171. Sealed Share Pack: 7 - WebCrypto AES-GCM plus a passphrase KDF, no deps.
172. Pseudonym Vault: 7 - local name-to-pseudonym map.
173. Offline Seal (CSP): 9 - CSP meta lockdown of the single file.
174. Privacy Receipt: 8 - manifest of what a share contains.
175. Panic Wipe: 8 - clear storage fast; easy but needs care.
176. Tamper-Evident Import Stamp: 7 - SHA-256 detects edits but can't prove origin offline.
177. Cold-Open Rewind: 8 - open on the recap then rewind.
178. Vertical Stage: 8 - 9:16 layout variant means real re-layout work.
179. Karaoke Captions: 9 - word-timed caption highlight.
180. Perfect Loop: 8 - loop-safe first/last frames.
181. Stitch Slot: 7 - a deliberate seam for stitching.
182. One-Major Speedrun: 8 - fast-forward mode plus timer.
183. Portrait Scene Grammar: 8 - layout rules for portrait are real design work.
184. Scroll-Snap Story: 8 - CSS scroll-snap chapters around the canvas.
185. Thumb-Zone Transport: 9 - bottom transport controls.
186. Chapter Deck Sheet: 8 - bottom-sheet navigation.
187. Pocket Install: 8 - PWA manifest plus SW; single-file complicates the SW.
188. Low-Power Canvas: 9 - lower fps/res on mobile.
189. Major Any% Timer: 8 - timer plus skip logic.
190. Ghost Cursor Replay: 7 - record pointer path, storage and timing.
191. Split Board with Deltas: 8 - splits vs PB deltas.
192. Seeded Daily Challenge: 8 - seeded RNG for a daily Major.
193. Rank Ladder from PB: 8 - local ladder from personal bests.
194. Practice Checkpoints: 8 - jump to a chapter.
195. Tarot Spread: 8 - card visuals plus interpretation copy.
196. Motif Score: 7 - cross-Major motif detection is heuristic.
197. Past-You Deposition: 7 - generative cross-exam copy over old picks.
198. Split Board: 8 - duel board of two runs.
199. Pick'Em Horoscope: 6 - generative humor copy is the risk.
200. Quilt of Picks: 8 - grid of pick tiles.

## Upgrades proposed (B/C -> A)

201. Living Poster (B01): 7 - animated poster needs the export path done first.
202. Storyboard Zine (C03): 8 - print layout from frames needs raster export.
203. Heartbreak Requiem (B11): 7 - requiem scene for the worst loss, audio plus copy.
204. Tuned Trophy Shelf (C01): 8 - trophy shelf with tuned visuals.
205. Printed Program (C03): 8 - program layout for print.
206. Caption System (B14): 9 - central caption layer everything reuses.
207. Accessibility Grade Pipeline (B15): 8 - automated contrast/grade checks in CI.
208. Poster-Grade Share Card (B02+C03): 8 - hi-res PNG with print layout.
209. Verdict Loop (B01): 7 - looping verdict clip still needs an encoder.
210. Landing Beat (B03): 8 - deep link lands on a staged beat.
211. Heartbreak Theater (B11): 7 - dramatized loss replay is scene work, not new tech.
212. Cold Streak Countdown (B08): 9 - countdown scene from the worst streak.
213. Tone Dial (B04): 8 - tone variants of the recap template.
214. Heartbreak Cardiogram: 9 - ECG polyline of score swings.
215. Cold Streak Null Model: 8 - compare streak to random expectation, simple stats.
216. Heartbreak Ledger: 9 - table scene of heartbreaks.
217. Comeback Percentile: 7 - percentile needs a pool; own-history only is honest.
218. Pot-Sized Heartbreaks: 7 - needs odds to size pots, else heuristic.
219. Downswing Diagnostic: 8 - decompose the cold streak into causes.
220. Exhibition Catalog: 8 - catalog print layout.
221. Provenance Plaque: 8 - source credits plaque.
222. Comeback Desk: 8 - desk scene on the comeback.
223. Season Opener Pan: 9 - opening camera pan.
224. Caption Parity Harness: 9 - test that captions match narration.
225. Contrast-Gated Palettes: 9 - contrast checks gate palettes in tests.
226. ICU Message Layer: 7 - ICU plural/select without deps means a small parser.
227. Localized Caption Track: 8 - captions sourced from locale strings.
228. Stable-Node Deep Links: 9 - link by node ID, not frame number.
229. Round-Trip Recap Format: 9 - parse the recap back in a test.
230. Worker-Encoded GIF: 7 - worker plus hand GIF encoder, still fiddly.
231. Indexed Deep Link: 9 - hash index into chapters.
232. Redaction-Gated Share Sheet: 8 - strip sensitive fields before sharing.
233. Content-Free Deep Link: 9 - link carries position only, no data.
234. Signature Loop (B01): 8 - loop the signature moment.
235. Silent-First Captions: 9 - captions on without audio.
236. Share the Live Frame (B05): 8 - snapshot the current frame then share.
237. Resume Where You Left Off (B03): 9 - localStorage position.
238. Split-Encoded Deep Link: 7 - two-part link is more machinery than needed.
239. Run Card Export (C02): 9 - export the run summary.
240. Command Palette + Timecode (C04): 8 - palette with seek, moderate UI work.
241. Fold-and-Staple Zine (C03): 8 - imposed pages for a fold-and-staple print.
