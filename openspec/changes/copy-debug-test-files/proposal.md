## Why

A report reference does not attach a file in chat. Debug Tests also shows details outside the report and repeats setup information below the prerequisite checklist.

## What Changes

- Copy the run's ZIP, report, final check log and any legacy observations file on the Windows panel computer, with an explicit download fallback.
- Keep exact reference and outcome evidence inside the report. Leave private PC details out of shareable logs when writing them.
- In expanded Results, show one copyable JSON block with the observations, followed by a ZIP of the listed files and the individual file actions. Keep the title, outcome and time, and leave Recordings controls unchanged.
- Remove footer descriptions from Prerequisites and retain necessary instructions and data-impact notices as checklist rows. Give the shared compact rows equal heights, centered contents and balanced outer spacing.
- Give Tests the same separator and spacing as Prerequisites without cutting through a highlighted row. Reveal the selected case below its pinned heading on entry.
- Align the running dialog's selected step and status with the shared preparation rows and the Stop test button. Show short, plain messages there while preserving technical details in the saved diagnostics.

## Capabilities

### Modified Capabilities

- `debug-module`: File sharing and the Results and Prerequisites views of Debug Tests.

## Impact

The Windows clipboard adapter, Debug Tests archive and routes, log writing, Results, Prerequisites and running dialog UI, PC checks documentation and targeted checks.
