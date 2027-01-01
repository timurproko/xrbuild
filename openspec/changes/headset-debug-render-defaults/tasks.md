## 1. Debug Tests use shared, temporary headset Render defaults while preserving Render comparisons and saved app settings

- [ ] Apply the shared values when preparing the disposable headset settings, for Headset Run and Embedded Headset package.
- [ ] Keep Headset Render variants' startup values, live changes and Foveation lanes unchanged; do not write to the selected app's saved settings.
- [ ] Add regression coverage for default and comparison settings, non-headset isolation, and saved-settings preservation after completion, failure and Stop.
- [ ] Document the authoring rule and report inheriting cases and timing caveats.
