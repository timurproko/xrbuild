## Decisions

- **Same markup.** Each component draws the class, id and data-attribute set the copy it replaces carried; extra attributes pass
  through to the element a script reads, so `#run-warning`, `[data-run-param]`, `[data-choice]` and `[data-source]` keep working.
- **Props name variants.** `Toggle` takes `variant` and `compact`, `Alert` a `tone`, `CodeBlock` a `variant` and an optional
  `copy` action, so a variant is a typed word at the call site and one class in the stylesheet.
- **Decorative by default.** A `Spinner` is hidden from assistive technology unless it has a `label`, which makes it a status.
