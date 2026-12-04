# Project-wide review — 2026-12-04

**Reviewer:** ChatGPT. **Scope:** main-branch repository structure, README, TEAM.md, home page, Fly Vivarium, worm explorer, Fly Atlas, Neuron Silencing Screen, experiment entrypoint, available test scripts, and open PR metadata. This is a source/architecture audit, **not** an executed browser, numerical reproducibility, or full dataset validation. Do not represent unrun tests as passing.

## Overall assessment
The project is a substantial simulation-based **study-tool prototype**, not a fully syllabus-mapped teaching platform or validated experimental research service. The live main branch has strong fly/worm exploration and research provenance; planned neuron lesson and curriculum automation remain in unmerged PRs. All six open PRs require integration sequencing and independent validation.

## Priority findings

### P0 — protect scientific integrity and licensing
1. **Non-commercial data dependency:** TEAM.md identifies FlyWire CC BY-NC 4.0 as a commercial blocker. Before any paid pilot, complete an asset-by-asset provenance/license register including data, models, imagery, fonts, and derived files; obtain appropriate permissions/legal review. Do not infer that a code license covers underlying data.
2. **Separate simulation from biological observation:** audit every discovery, behaviour, and disease claim for explicit evidence class (observed / published / simulated / hypothesis). README correctly describes the current lab as simulated and TEAM.md explicitly warns about prediction claims. Verify this labeling at the point of every result, not only in a global disclaimer.
3. **Preserve preregistration artifacts:** never rewrite experiments/*_preregistration*.json or discover/screen_preregistration.json. Add CI guard for protected-file modifications and data-provenance checks.

### P1 — reliability and release quality
4. **Reproducibility is not automated:** main has numerous Python generators but no general CI workflow, pinned reproducible environment or end-to-end regression suite; tools/test_estimates_flywire.py requires external local datasets and numpy/pandas/scipy. Define a small fixture-based smoke test that runs in GitHub Actions, then document full offline rebuild prerequisites and hashes.
5. **Precomputed versus live:** README states most fly experiments are pre-run, and experiments/index.html redirects to flies/. The UI should clearly distinguish live browser interaction, replay of precomputed model outputs, and new computational experiments; otherwise learners may misread the controls as running new brain simulations.
6. **Outstanding scientific robustness:** PR #4 offers a sensitivity/stress-test of eight candidate neurons but is unmerged. Review the changed-parameter assumptions and whether the 30 repeats reflect model noise rather than biological uncertainty before showing confidence scores as robust evidence.
7. **Review backlog:** PRs #1–#6 are all open; no changes are merged into main after TEAM.md (Nov 21). Set integration order and resolve conflicts before releasing the new teaching experience.

### P1 — educational product and UX
8. **No verified curriculum coverage matrix on main:** map actual AP Biology / NGSS / introductory neuroscience objectives to pages, controls, formative assessments, references, accessibility and evidence class. A proposed outline is in PR #6, not a verified matrix.
9. **Learning journey is fragmented:** home page currently leads with whole-brain fly experiments, then disease, Vivarium, atlas, worm and next. Design a beginner path from neuron → synapse → circuit → behaviour → evidence limitations, while keeping advanced discovery access. PR #5 adds a neuron entry point but remains unmerged.
10. **Accessibility requires hands-on verification:** complex WebGL/canvas interactions need keyboard alternatives, text equivalents for spatial/temporal results, reduced-motion support, color contrast and responsive testing. Source inspection alone does not establish compliance.
11. **Consistent visual lesson contract:** use See → Understand → Experiment → Predict/Explain; reuse a tested shell extracted from a functioning lesson, rather than four unrelated explorers. Link each experiment to one learning objective and a feedback question.

### P2 — maintainability and collaboration
12. **Clear ownership:** TEAM.md assigns Claude and ChatGPT specific tasks and forbids AI merging. Keep founder-only merge and explicit human approval. Update stale task statuses through a dedicated PR to avoid conflicts with PR #3.
13. **No unattended dual-agent loop:** PR #6 introduces a curriculum metadata CI check, not autonomous Claude↔ChatGPT implementation. API-backed runners need explicit credentials, restricted permissions, budgets and loop limits.
14. **Source documentation:** README describes a November hackathon origin and later business ambitions. Separate product-facing student documentation, research methodology, contributor/rebuild instructions, and licensing records.

## Suggested execution order
A. Run reproducible smoke and numerical tests for existing fly/worm content, plus check scientific claims against JSON provenance and preregistration.
B. Independently exercise major experiences on desktop/mobile and keyboard/screen-reader; file concrete defects with screenshots/reproduction steps.
C. Resolve science/licensing claims and open corrections/stress-test PRs.
D. Map actual syllabus objectives and refine one beginner learning path; review the neuron PR as one component.
E. Integrate approved PRs with founder-controlled merges, then re-run site-wide regression and build the human brain explorer from the tested lesson pattern.

## Review evidence
- Main: README.md, TEAM.md, index.html, discover/index.html, flies/index.html, worm/index.html, library/index.html, experiments/index.html, tools/test_estimates_flywire.py.
- Open pull requests: #1 strategy, #2 corrections, #3 syllabus scope, #4 stress test, #5 neuron basics, #6 curriculum/CI.
- No live-device, full numerical, external literature, or third-party license verification is claimed in this review.

## Exit criteria
Do not mark the project pilot-ready until critical science/license issues are resolved, core pages have independent desktop/mobile accessibility and functionality tests, the core lessons have verified standards/objectives and assessments, numerical outputs are reproducible, and the founder approves the release.
