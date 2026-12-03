# Known gaps

- NAS sessions remain in server memory and require login after a restart or expiry. Login does
  not create or select a project; imports require an explicitly selected, accessible project.
  Existing private NAS workspaces are retained rather than migrated or deleted automatically.

- A clean AI visual review does not resolve missing links, fonts or other preflight errors;
  those stop automatic completion and require template or asset correction.

- The `designcraft:identity-format:ko-front` marker reserves front-page identity for date and
  issue only; a different front-page convention requires its own template configuration.

- The `designcraft:identity-format:ko-newspaper` marker formats ISO dates in Korean and appends
  호 to the issue. Templates without the marker retain their existing raw identity strings.

- Fixed artwork is protected only where a curated `designcraft:fixed-region:` rectangle exists;
  arbitrary parent graphics are not yet detected automatically. Placement checks use axis-aligned
  frame bounds and do not establish that a photo crop preserves its subjects.

- Unstructured manuscript splitting requires a title, one explicit email byline and either
  hyphenated leads or a short heading block followed by a long body paragraph. Unmarked headings
  are a heuristic and require review. A trailing photo caption is assigned only when exactly one
  photo is associated; other forms stay unsplit. Inferred hyphenated leads drop their leading
  marker; the uploaded source is retained. Tables and embedded artwork are not reconstructed.

- Restarting during automatic review preserves a completed attempt but does not automatically
  retry the interrupted provider request. A render still in progress is marked failed on restart.

- Curated `designcraft:title-style:` and `designcraft:article-top:` markers select an existing
  title paragraph style and a page-local article-top offset. Header identity remains separately
  placed; only explicitly marked templates enforce these controls.

- The planner receives photo dimensions when PNG or JPEG headers are readable within 1 MiB.
  JPEG EXIF orientation is recognized when it appears before the frame header; malformed or
  unsupported metadata remains unmeasured. Dimensions do not guarantee a suitable subject crop.

- The Figma v2.1 frontend supports Light/Dark themes and responsive layouts; UI browser checks use
  synthetic API responses, not live provider calls or proprietary newspaper files. Noto Sans KR
  uses locally available system fonts, with fallback when absent. Native rendering is unchanged.

- Overset diagnostics identify matching complete source fields and managed frame bounds; repeated
  identical strings remain ambiguous and a preserved story is not proof that all text is visible.

- The planner receives geometry for inherited text frames found during page preparation, but this
  does not include all parent artwork or guarantee collision-free layout; PDF review remains needed.

- A `designcraft:body-style:` marker on a curated source selects one existing paragraph style for
  all body text. It replaces model font, face, size and leading overrides on those bodies; changing
  the default requires another template. Its font must be supplied externally and verified in QA.

- Curated page sources may explicitly mark document graphics as `designcraft:fixed-ad:` and
  transparent reserved rectangles as `designcraft:fixed-ad-region:`. Page preparation retains
  marked artwork and locks the resulting slots on; replacing those ads requires another template.
  The marker does not detect unmarked parent-page advertising or restore missing linked artwork.

- Parent overrides now resolve regardless of master spread order. This cannot reconstruct override
  references already lost in a previously exported blank template; regenerate it from the source.
  Correct parent visibility alone does not update publication identity or recover missing ad assets.

- Model settings list account-accessible editing models through fixed provider endpoints. Claude
  effort options use capability metadata when available; OpenAI options use documented model-family
  mappings because its model list omits these capabilities. Unknown families retain provider defaults.
  API availability alone does not certify image/structured-output behavior for every model snapshot.

- Web plans now apply native paragraph/character styles and explicit typography/column options,
  with null overrides retaining named source styles. Unstyled legacy plans retain 11/14pt defaults.
  Provider context uses selected job fonts and source style/face metadata; revisions receive QA
  from their selected base attempt. Identical renderer binaries alone do not reproduce the local
  agent's layout choices: source packages, fonts, user policy and plan must match. Provider-generated
  plans can now run a bounded PDF image-review/revision loop (default three, maximum five attempts).
  Reviews use the connected model and remain AI observations, not human acceptance. The loop is
  limited to eight PDF images, 4096px/4MiB each, 8MiB and 32M pixels total; unsupported vision models,
  provider failures or these limits preserve the rendered output and stop automatic review.

- Web IDML/package uploads now queue source analysis plus blank templates for all 1–64 pages.
  Publication is atomic within the newspaper project and grouping uses printed page, not issue.
  Unresolved page identity remains unclassified until an explicit page-number override. Source
  profiles use the existing bounded 32 MiB analysis reader; original API analysis/extraction
  endpoints remain compatible. Previously uploaded sources can use the combined preparation action.
  Automatic advertising slots come from source metadata candidates (names/styles/asset labels),
  with duplicate/contained rectangles consolidated, at most 32 slots. No matches do not certify
  absence; parent-page, unnamed, rotated or complex-clipped advertisements still need review.
  The UI exposes analyzed positions and ON/OFF only. ON reserves the rectangle, OFF releases it
  for articles; original ad artwork is not restored. User policy remains separate and unchanged.

- Web uploads default to 2 GiB per file, 8 GiB expanded per package and 2 GiB per
  expanded file; operators can adjust these and the 900-second transfer deadline
  through environment variables. Extraction still limits packages to 512 entries and
  refuses outer ZIP64 layouts. Upload spooling, original and extracted copies require
  adequate work-volume disk space; native parser/render budgets remain separate.

- Article/photo ZIP import supports TXT (UTF-8, BOM-marked UTF-16 or CP949), DOCX,
  HWP 5.x and HWPX body text with PNG/JPEG photo files. It does not reconstruct document
  formatting, table layout, equations or embedded artwork; photos must be separate files.
  HWP 3.x, encrypted/distribution/DRM HWP files and PDF OCR are unsupported. Optional article.json
  manifests (256 KiB, at most 64) preserve separate title/lead/body files, bylines and explicit
  figure/caption mappings. Without a manifest, titles start from filenames and reporter,
  subtitle and captions require review. Photo association uses
  the nearest manuscript folder or matching filenames, never semantic ownership; ambiguous
  photos stay unassigned and are reported. Imports are atomic, limited to 64 manuscripts,
  16 MiB per manuscript, 200,000 characters per article and 2,000,000 characters per ZIP.
  Parsing runs in a 60-second child process with bounded archive/XML/HWP expansion;
  POSIX memory/CPU limits do not provide an equivalent Windows OS sandbox.

- Source/template packages accept exactly one IDML at the root or inside an enclosing
  package folder, plus Links, Document Fonts and INDD/PDF/TXT/IDLK companions. INDD-only
  and multiple-IDML packages are rejected explicitly. Font ZIPs accept up to 128 TTF/OTF
  files plus licence documents. Project-wide fonts are snapshotted by default for new
  analyses/extractions/edits; existing jobs retain their fonts. An explicit API font list
  overrides the default. Fonts are scoped to the newspaper project, not other projects.

- [Docker/Caddy configuration](../deploy/README.md) provides a single-tenant deployment scaffold.
  Public DNS, certificate issuance, off-host backups, retention and volume capacity management
  remain operator responsibilities. Container limits do not replace a per-document sandbox.

- The local [web frontend](../frontend/README.md) now covers the automatic-layout/revision/PDF
  review workflow. OpenAI and Anthropic keys can be connected in the UI; without a key,
  users submit structured plans. There is no freeform
  drag-and-drop editing canvas. Review verdicts are user-authored evidence, not independent
  certification. Counts of in-progress/review jobs explicitly refer to loaded records; lists
  support loading more. PDF display relies on the browser's viewer, with PDF-derived PNGs and
  downloads also available. Account/organization auth remains outside this work.

- The optional [editorial HTTP wrapper](../backend/README.md) is a single-tenant local
  service, not an OS sandbox or deployed multi-user application.
  No model is configured by default. Optional OpenAI/Anthropic adapters verify model/key access
  before saving, use fixed HTTPS hosts, bound response/context sizes and enforce network deadlines.
  Keys persist in a private server file (not encrypted at rest), outside resource/download trees;
  server-volume permissions and backups remain operator responsibilities. Model requests send
  article text, template geometry and editing instructions to the selected provider; there is no
  autonomous visual review/retry loop. It analyzes source IDML observations/graphs; cross-issue guide
  aggregation remains in the existing scripts. PDF OCR is not implemented.
  Native preflight and source-text preservation cannot certify natural-language policy or
  visual quality; the API records a user's PDF review evidence separately. Template names and
  registered ad slots govern editable areas; unlabelled/parent-page ads need template review.
  Newly selected photos embed, but legacy linked template assets are not automatically
  collected into the final ZIP. Fonts remain external inputs. No renderer changes are made.

- Image size/ratio observations use page-local frame AABBs and imported natural artwork sizes;
  rotated frame dimensions and exact visible pixel crops are not reconstructed. Native rectangular,
  ungrouped frame clips now expose geometric visible footprints separately from transformed artwork.
  Group/custom/rounded clips remain unmeasured. Article photo
  ownership, body-edge alignment and preservation of subjects during cropping still require
  editing/PDF review. Historical ratios do not become required ratios for new photos.

- Separator detection covers straight axis-aligned stroked paths and thin rectangles, with
  separately scoped displayed parent-rule instances. Curves, diagonals, paragraph decorations,
  parent text and rounded/rotated frame borders remain outside this evidence. Axis-aligned
  rectangular frame borders are scoped separately by edge. Letter gaps use composed,
  unclipped glyph-outline AABBs and the available fonts, not raster/PDF pixels. Geometry budgets
  and unsupported text features leave explicit partial/unmeasured states. Old reports must be
  reanalyzed for painted rules and glyph distances. Image anchors can correspond despite changed
  size; this is a placement candidate, not semantic photo ownership or a required image size.

- IDML has one `AllowArbitraryHyphenation` switch for arbitrary character breaking. Import
  applies it to both Roman words and Korean syllables. Export prioritizes an explicit Korean
  setting over the Roman setting; independently conflicting per-script controls cannot be
  represented separately in this shared IDML property. Unset values retain style inheritance.

- The newspaper-wide [editorial-policy layer](editorial-policy.md) accepts user-authored rules
  only; no global candidates or drafts are generated from analysis and missing policy inputs
  leave it empty. Approved user entries apply with approved field-level page exceptions.
  Its checker compares page properties and exact source paragraph/character style pairs, verifying
  source-format values, not glyph rendering, font/style availability, assets or PDF quality;
  shared/unlocalized stories and unobserved styles remain incomplete. IDML changes and current-job
  user exceptions are handled by the editing agent, not applied automatically by the renderer.
  Primary user input is one natural-language rule per line in `corpus/editorial-rules.txt`.
  Text rules require agent editing/PDF verification and are reported as manual-review items,
  never automatically certified by the format checker. Text inputs are limited to 256 KiB,
  512 active lines and 4096 characters per rule. Explicit JSON/JSONC inputs remain compatible.

- Python bundle publication stages work in repository `tmp/` and requires a final output on
  the same filesystem. Byte-identical retries reuse the latest bundle (comparison bounded to
  20,000 entries, 256 MiB per file and 2 GiB total); semantically equivalent files with different
  serialization/ZIP timestamps are not deduplicated. Old final snapshots and their linked input
  dependencies are not migrated automatically. Cargo continues using its existing `target/`.

- Advertising detection uses item/object-style labels and graphic asset/link names as reviewable
  hints. Unlabelled ads and parent-page content can be missed; no match means unknown, not absent.
  `--ad-map` provides complete user-reviewed item selections per source hash/internal page.
  Coverage is clipped frame-AABB union over the trim page (at most 512 ad regions), not exact
  visible artwork or article capacity. Rotation/clipping, margins, headers and padding remain
  unresolved. Geometry variants separate ad footprints, while style observations still retain
  all same-page source formats; automatic editorial/ad typography ownership is not certified.
  The library extractor's default template belongs to its reference condition; alternative
  conditions point to source observations. The local `test/` harness additionally generates an
  ad-free option and recurring ad-layout IDML variants (at least two independent issues and
  20% of analyzed issues, at
  most four default templates); it does not enumerate every possible ad combination.
  Its adaptation handles blank unlocked document-page frames and retains source styles;
  unlabelled/parent-page ads, overlapping ad components and finished article layout need review.

- Native CLI/renderer can load a shared external font folder with `--font-dir` (also forwarded
  by Python builders). Windows sandbox `LOCALAPPDATA` redirection can hide user-installed fonts;
  an explicit folder avoids that lookup. Loading fonts does not enforce editorial format rules
  or restore previously substituted output; reanalyze original sources to refresh availability.

- Korean substitute fonts do not have the original fonts' metrics. The supplied newspaper example
  still reports 25 characters of overset text with Apple SD Gothic Neo; other substitutes can
  produce different line breaks and more overset.
- Missing linked files are warned about, not recovered. Package them beside the IDML or in `Links`.
- Import and output are not guaranteed to reproduce every IDML feature. Placed PDFs with non-default
  crop boxes and some parent-page overset cases need additional work and regression tests.
- Linux deployment, performance and real-document fidelity have not been measured yet.
- The retained shared CI workflow has not yet been verified on the new fork. Local checks run
  with `cargo xtask ci`.
- `designcraft-cli` provides command/script-based IDML editing and export through its own
  headless engine. It does not automate Adobe InDesign or save INDD. A complete LLM-driven
  render–review–edit loop is not implemented, and real-document editing fidelity is unmeasured.
- Editorial analysis extracts source formats and bounded layout evidence. The Python pipeline
  adds story-based article units, source thread order, photo/caption/article candidates,
  AABB overlap/wrap observations and missing/overset state. Semantic ownership, cross-story
  reading order, crop intent and user editing permissions remain unresolved.
  Candidates require review and have no assigned policy strength. Explicit approved policies
  can now be supplied separately; this does not automatically approve the extracted candidates.
  Native folder analysis writes independent reports only. The
  [Python library builder](editorial-library.md) now groups preserved observations by printed
  page number, retains common fields and all variants, and produces separate guides and
  blank IDML template candidates. Path-order/auxiliary-page identity mapping, short fixed-text
  detection and geometric correspondence remain reviewable assumptions. Only identical input
  copies are deduplicated; copied templates and issue labels may still bias recurrence.
  A reference layout is not an inferred universal layout. Source-story formats whose frames
  cannot all be localized to a page are retained without page-rule assignment.
  Blank template export uses the supported native IDML model, retains parent-page content,
  and keeps only the initial paragraph/run formatting in cleared stories. Unsupported features
  can still be lost. Cross-page geometry changes block export; automatic semantic article/photo
  ownership and full crop-intent preservation are not certified. New source images/fonts and
  original IDML are still needed. No LLM or agent quality evaluation runs during extraction.
  A complete asset-inclusive editing ZIP and the future `test/` harness are not implemented.
  The old combined Markdown is an explicit legacy option, not the default guide.
- Analysis v1 exposes displayed parent text as scoped raw source excerpts, honoring overrides;
  dynamic folios/variables are not resolved as document-page text. Parent graphics, anchored objects,
  table-cell and note content remain excluded. It
  reports visible printable document-spread leaves and full source stories for their text frames;
  group clipping and exact visible glyph bounds are not resolved. Resolved source formats include
  importer defaults and do not expand nested/GREP/line styles or composition-time typography.
  Font checks certify family availability only; rendered measurements are not reference-PDF evidence.

- Article graphs preserve source story order but do not certify one-story/one-article boundaries.
  Cross-story title/subtitle/photo/caption/byline ownership remains a candidate with explicit signals,
  not a calibrated probability. Whitespace, short-column and headline diagnostics need editorial
  review; intended blank space and importance are unresolved, even when technical overset is zero.
- The optional Python PDF adapter requires the bundled pypdf/pdfplumber runtime. It parses in a
  1 GiB worker with time/content/operator budgets. Rectangular page/Form clips are measured;
  curves, compound clips, masks, text clipping and rotated/UserUnit pages remain unmeasured.
  Footprints are geometric, not pixel/alpha ink maps. PDF structure cannot recover IDML parent
  ownership or source threads. Linked asset dimensions come from separate file-header evidence;
  filename-based asset correspondence remains a candidate. Font subset prefixes alone are ignored.
