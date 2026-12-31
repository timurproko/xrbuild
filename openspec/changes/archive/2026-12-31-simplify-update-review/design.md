# Design

## Checking

The review reuses the Update progress dialog. With no list to show (while it checks, already up to date, or a failed check with no earlier changes) the dialog drops its full-size class and is the standard progress dialog: the same width and padding as the page Loading card, its status header with the spinner, and the corner close. The actions row is hidden when it holds no button.

## Size changes

`easeDialogSize(dialog)` in `panel-motion.js` measures the open dialog before a change and, once the change is drawn, animates its width and height from the old size to the new one with the medium motion token, clipping its content meanwhile. A modal dialog is centred by its auto margins, so it grows and shrinks from its centre. The review uses it for each of its own changes and for the change from the list to a started job's log. A closed dialog or reduced motion gets no easing.

## List

`reviewPresentation` keeps a checkout only when it has changes or a warning that it could not be read this time. In a failed check the last list keeps only checkouts that had changes. The list area no longer has a fixed height: it is as tall as its rows and, being a scroll area in the dialog's column, scrolls only when the dialog reaches its maximum height.

## Details

Details is the job card's structure: a `details` element with the summary "Details" and a `CodeBlock` with its copy button. It uses the fixed-text variant, which looks the same as the log variant and scrolls inside its maximum height, because a log follows new output to its last line and a description has to open at its first. Copy uses `copyWithStatus`, the confirmation every copy block shows.
