# Prompt for Gemini (Antigravity CLI), run from the repository root

You are reviewing the knot-editor repository as an outside expert in computational geometry, knot energies and
nonconvex optimization. Read `docs/neon-brief.md` first, then study the code it points to: the ROD engine
(`test/rodlab/engines/rod.js`, `test/rodlab/SPEC.md`, `test/rodlab/engines/rod.NOTES.md`), the Stir code in
`index.html` (`STIRDBG`, `SREP`, `swMake`, `swApply`, `rodPear`, `stirAutoNext`) and the sections of `PROMPT-v2.md`
named in the brief. The test case is the double Haken unknot, `test/fixtures/hard/double_gordian.json`
(282 crossings, trivial knot).

Task: propose ways for the thread to find new, lower local minima of the energy and reach the circle on the
double Haken knot reliably and faster, without ever changing the knot type. Answer the research questions in
section 8 of the brief and return what section 9 asks for: 5–10 ranked ideas, each with rationale tied to the
code, expected effect, risk to the no-crossing guarantee, effort (S/M/L) and a minimal experiment with the
existing harness; then rejected ideas in one line each, and any mistakes you find in the brief.

Rules: analysis only. Do NOT modify, create, delete or format any file, do not run git commands that change
state, do not install packages. You may read files and run read-only commands. Do not re-propose what section 6
of the brief lists as already tried unless you add a concrete new element and say what it is. Cite file paths and
function names. Answer in English, as plain Markdown in the chat.
