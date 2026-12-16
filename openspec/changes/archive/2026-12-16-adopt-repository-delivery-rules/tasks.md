## 1. The delivery caller forwards both auto-merge state events through its existing shared workflow

- [x] 1.1 Extend the delivery caller's `pull_request_target.types` list with `auto_merge_enabled` and `auto_merge_disabled`.
- [x] 1.2 Update the pinned delivery caller list in the CI policy test.

## 2. Managed agent instructions match the shared delivery templates

- [x] 2.1 Run `delivery instructions --apply`, review the managed-file diff, and confirm the candidate with `delivery instructions`.
