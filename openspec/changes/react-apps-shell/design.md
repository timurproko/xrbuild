## Approach

Build on the existing React views and store, moving each Apps surface independently. Keep the existing HTML attributes and extension mount contracts. Keep existing event controllers until their associated surface is migrated, and dispose React roots before returning their containers to imperative code.

## Verification

Exercise the affected surfaces in Chrome with disposable workspaces. Preserve the existing sidebar and interaction browser coverage and run focused tests for each changed surface. Hosted CI supplies broader checks.
