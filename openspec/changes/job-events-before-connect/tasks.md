## 1. Serve a jobs revision with the job list

- [x] 1.1 Count every job change and line in `JobRunner`, record each job's count at its latest one, and serve the panel's jobs revision with `/api/jobs`.

## 2. Send a connecting stream the jobs it missed

- [x] 2.1 When `/api/events` names a jobs revision, write each job changed since then, whole with its lines, as a `job` event to that connection; every job, as the job list holds it, for an empty revision or one from another panel instance.
- [x] 2.2 Cover a missed line and stage change, no job event when nothing changed, and every job for an empty revision, at the API.

## 3. Name the revision from panel pages

- [x] 3.1 Keep the revision of the console's jobs read, name it (empty before the read answers) on the console's and the Apps page's event stream, and take a whole job's lines.
- [x] 3.2 Cover a line and stage sent before the Apps page's stream opens and a failure sent while it reconnects, in Chrome.
