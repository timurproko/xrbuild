## Context

A layout save renames each renamed section's folder before it moves any project or saves the layout file. That rename goes through the bounded Windows retry for a held rename. Moving one project already turns the same Windows sharing errors (EPERM, EBUSY, EACCES) into a refusal that names the cause, which the layout route answers with 409 and the Apps page shows as a Not saved notice.

## Decisions

- **Refuse after the retry, not instead of it.** A brief hold still succeeds through the retry; only a hold that outlasts it is refused.
- **Same errors, one predicate.** The section rename, the project move and the retry read the same three error codes through one shared predicate, so they cannot drift apart.
- **A message that fits the notice.** The notice shows three lines before it scrolls. The message names the section folder, the cause and what to close within those three lines.

## Risks / Trade-offs

- Windows does not say which program holds the folder, so the message names likely ones instead of the actual program.
- A layout that renames two sections in one save, where the second is held, keeps the first rename on disk without saving the layout file. The Apps page sends one rename per save, and a 500 left the same state before.
