# Docs: what goes where

| Kind of fact | Where it goes |
|---|---|
| What the game is, its rules and why | [design.md](design.md) |
| How it looks and how art is made | [art.md](art.md) |
| Open work and open questions | [roadmap.md](roadmap.md) |
| How to work in this repo | [../CLAUDE.md](../CLAUDE.md) |
| Exact numbers, names and stats | the code and content, once they exist |
| What changed and when | `git log` |

## Writing rules
1. **State the decision as it stands now.** No dates and no "used to be". Replace old text; don't add a correction under it.
2. **Mark who decided.** *(user's call)* for what the user settled, *(default)* for Claude's suggestion that hasn't been argued. Give the reason when it isn't obvious.
3. **No values that code or content will hold,** unless the number is the decision.
4. **One `###` header per topic,** so a session can find its part and read only that.
5. **Delete finished roadmap work.** What it decided goes in the design doc.
6. **Split a topic into its own file** when its section is too long to read in one go.
