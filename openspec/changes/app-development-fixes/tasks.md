# Tasks

One task group per fix item and PR outcome, in order; later fixes append new groups.

## 1. Duplicate: the panel duplicates a live app into a new project in its section, with a fresh identity and no build output

- [ ] 1.1 Add a duplicate module that walks the source with the contained, link-free traversal and the shared exclusion list, including signing identities.
- [ ] 1.2 Rewrite the copy's identity: manifest name, `package.json` name, platform package title, ID, version and packaging history, and publication.
- [ ] 1.3 Stage the copy beside `projects/<section>/<folder>/` and rename it into place, never replacing an existing destination.
- [ ] 1.4 Add `POST /api/projects/<id>/duplicate` with the idle, writable-path and editable-project checks and its 400/409 answers.
- [ ] 1.5 Cover workspace and embedded sources, sections, exclusions, identities, name conflicts and busy refusals in server tests.

## 2. Duplicate: the project row menu offers Duplicate with the New project name dialog

- [ ] 2.1 Add `Duplicate…` to the row menu, hidden for archived projects and broken manifests.
- [ ] 2.2 Ask for the name with the New project field, hint, validation and conflict message, then select the new project.
- [ ] 2.3 Cover the menu visibility and the dialog request in UI tests.
