# How to Use cursor-sdlc-master-prompt.md With Cursor
### Step-by-step guide for the `codersmind_pm_tool` workspace

---

## Step 1 — Place the files correctly in your project folder

Inside `codersmind_pm_tool/`, set up:

```
codersmind_pm_tool/
├── .cursor/
│   └── rules/
│       └── project-context.mdc      <- persistent context, always loaded
├── PROJECT.md                        <- full copy of cursor-sdlc-master-prompt.md
├── STATUS.md                         <- your living progress tracker
├── README.md
└── (your actual code, once it exists)
```

**Do this now:**
1. Copy `cursor-sdlc-master-prompt.md` into the project root as `PROJECT.md`.
2. Also copy it (or a trimmed version — see Step 2) into `.cursor/rules/project-context.mdc`. This is the file Cursor automatically pulls into context for every chat/agent session in this workspace — this is what actually prevents drift, not just having `PROJECT.md` sitting in the repo.
3. Create `STATUS.md` from Section 10 of the master prompt (the tracker template) — leave it mostly unchecked for now.

Why both files: `.cursor/rules/*.mdc` is auto-loaded so you never have to remember to paste it in; `PROJECT.md` is the full human-readable reference you and Cursor can both point back to when something needs re-checking mid-conversation.

---

## Step 2 — Decide: one big rules file, or split by concern

The master prompt is long — over 20 sections. Two options:

- **Simple approach (recommended to start):** put the whole thing in `project-context.mdc` as-is. Cursor's context windows can handle it, and you avoid the overhead of managing multiple rule files early on.
- **Later, if the file feels unwieldy:** split into multiple `.mdc` files (e.g. `architecture.mdc`, `security.mdc`, `branding.mdc`) using Cursor's rule-scoping (`globs:` frontmatter) so, say, security rules only load when you're touching backend files. Not necessary on day one — revisit if context feels bloated once you're deep into building.

Start with the single-file approach. Don't over-engineer this step.

---

## Step 3 — Work phase-by-phase, never "build it all"

This is the most important discipline for preventing deviation. The master prompt is explicitly structured in the order you should build:

1. Section 1c → Git/local dev setup (do this literally first, before code)
2. Section 1c (branding) → Tailwind theme/design tokens
3. Section 2 → DB schema
4. Section 3d → Org onboarding + invites
5. Section 3a → Go services scaffolding (in parallel once backend patterns are set)
6. Section 3 → Backend API modules, one at a time, in the listed order
7. Section 3f, 3e, 3g → Search, import, i18n (woven in as backend/frontend progress)
8. Section 4 → Frontend, in the listed order
9. Section 6 → Infra/deployment
10. Section 7 → Security pass
11. Section 8 → Testing/QA

**In each Cursor session:**
- Open a **fresh chat/agent session** for each phase or module where practical — don't let one giant conversation run for weeks; long conversations drift and lose sharpness even with good rules loaded.
- Start the session by telling Cursor explicitly which section you're working on: *"We're now on Section 3, module 4 — Tasks + subtasks + task lists. Follow PROJECT.md exactly. Show me the schema/migration first before writing code."*
- **Do not** paste "build the whole backend" as one prompt. Feed one module/section at a time and review before moving on — the master prompt itself says this ("Do not proceed to the next module until I confirm this one works").

---

## Step 4 — Use STATUS.md as the anti-drift mechanism between sessions

Cursor has no memory between separate sessions unless you give it one. At the **start of every new session**, do this:

1. Open `STATUS.md`, paste its current contents into the chat (or just tell Cursor to read the file).
2. Say: *"Here's what's built so far. Continue from here, following PROJECT.md. Do not re-architect anything already marked done without asking me first."*
3. **At the end of every session**, update `STATUS.md` yourself (or ask Cursor to draft the update, but review it) — what got built, what got tested, what's still open, any decisions made that weren't in the original doc.

This turns `STATUS.md` into the bridge between sessions so Cursor always has ground truth, not just the static plan.

---

## Step 5 — Catch drift actively, don't just hope the rules hold

Even with `.mdc` rules loaded, Cursor (like any LLM) can drift over a long session — introduce a library not in the stack, skip a validation step, quietly simplify something the doc was specific about. Build this habit:

- **Spot-check against PROJECT.md periodically**, especially after any large generated diff. Skim: did it use the tech stack specified? Did it respect the 3-layer architecture (Section 1b)? Did it skip input validation (non-negotiable #1)?
- **If you catch drift, correct it immediately and explicitly** — paste the specific constraint back: *"PROJECT.md Section 1, non-negotiable #4 says every org-scoped table must filter by org_id — this new endpoint doesn't. Fix it."* Cursor responds much better to a specific quoted constraint than a vague "that's wrong."
- **Don't let a drifted decision silently become the new pattern.** If Cursor introduces something reasonable but undocumented (e.g. a different date library than Section 3b specified), decide explicitly: either correct it back to the spec, or — if it's genuinely a good call — update `PROJECT.md` itself so it stays the single source of truth. Never let the doc and the actual code quietly diverge.

---

## Step 6 — Use the "confirm before implementing" checkpoints built into the doc

Notice that several sections end with lines like *"Confirm the schema design and wait for my approval"* or *"Confirm the event contract... before writing service code."* These aren't filler — they're deliberate checkpoints. Actually stop and review at each one rather than letting Cursor barrel through to code. This is where you catch a misunderstanding while it's still a paragraph of text, not 500 lines of code built on a wrong assumption.

---

## Step 7 — Keep a running DECISIONS.md for anything not in the original doc

As you build, you'll make real decisions the master prompt doesn't cover (a specific npm package version, a UI micro-interaction, an edge case in the invite flow, a local infra fix like a port remap). Keep these in a dedicated **`DECISIONS.md`** — one entry per decision, dated, with a short reason. This is the canonical, single source of truth for these — do not also duplicate entries into `STATUS.md`; if a decision needs to be visible from STATUS.md, link to `DECISIONS.md` rather than copying the text, so there's never a risk of the two drifting out of sync. This prevents two problems:
- Cursor re-litigating a settled decision in a later session
- You forgetting why something was done a certain way six weeks from now

---

## Quick-reference: session opener template

Use something like this to start almost every Cursor session in this workspace:

```
Continuing work on CodersMind PM Tool. Follow PROJECT.md exactly — do not 
deviate from the tech stack, architecture, or scope defined there without 
asking me first.

Current status (from STATUS.md): [paste relevant section]

Today we're working on: [specific section/module, e.g. "Section 3d — 
org onboarding invite acceptance endpoint"]

[Your specific request/question]
```

---

## Summary of the discipline

| Do | Don't |
|---|---|
| Feed one section/module per session | Paste the whole doc and say "build everything" |
| Update STATUS.md every session | Assume Cursor remembers last week's session |
| Stop at "confirm with me" checkpoints | Let Cursor auto-proceed through design decisions |
| Quote the specific constraint when correcting drift | Say "that's not right" with no reference |
| Update PROJECT.md if a real decision changes | Let code and doc quietly diverge |
