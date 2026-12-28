# Rejection: notes-reports-download

Generated: 2026-12-28T10:23:00Z
Branch: feature/notes-reports-download at 77dad84

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | Only task 29 is unticked; it is the reviewer's. Safari print check not done. |
| 2 Spec conformance | pass | |
| 3 Acceptance criteria | FAIL | AC13, below. |
| 4 Safety and hygiene | pass | |
| 5 Jest | pass | 334 suites, 3871 tests |
| 6 tsc and build | pass | Run although Gate 3 failed, as the caller asked. |

## Gate 3: AC13, front matter can load a remote image
`lib/export/markdown.ts:52-60` (`frontMatter`) escapes `<` and control characters only. `title`, `subject` and `topic` keep live Markdown. In a viewer without front matter support the `---` block is parsed as ordinary Markdown.

Reproduced with `markdown-it` on the output of `renderNote` with the title `![x](https://evil.example/t.png)`:

    <h2>title: &quot;<img src="https://evil.example/t.png" alt="x">&quot;

AC13 requires that opening a downloaded file loads no remote resource automatically and that remote images become plain links.

Fix:
1. In `frontMatter`, also write `!`, `[` and `]` as `\uXXXX`, by extending the character class to `[<!\[\]\u007F-\u009F\u2028\u2029]`. The YAML value is unchanged.
2. `lib/export/__tests__/safety.test.ts:18-23`: `live()` removes the front matter before checking, which hides this. Add an assertion on the front matter itself (no `![` and no `](`) for a title, subject and topic path that carry a remote image.

## Non-blocking (fix in the same pass if convenient)
- `lib/export/markdown.ts:36`: a line starting with a single tab (or spaces then a tab) is not matched by `{4,}`, so it becomes a code block and shows literal `\` and `&lt;` in the exported note. Use `/^(?= {4}| {0,3}\t)[ \t]+/` and add a test.
