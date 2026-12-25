# Design

## Context

Every panel file was sent with no-store, so each full page load fetched about 200 files again. Pages name their files with absolute paths (`/features/...`), and the files import each other the same way.

## Goals / Non-Goals

Let Chrome reuse the files until one changes, with no build step and development edits still showing at once. Documents, API routes and extension browser files keep their current serving.

## Decisions

- Use the existing `uiRevision` as the path segment. It already fingerprints every served file, so an edit, rebuild or update gives new paths.
- Rewrite each document's links and extend its import map instead of changing the files. The map covers absolute imports inside the files; the ordinary paths keep answering uncached.
- Answer an old revision's path with not found. Serving current bytes under it would let the browser keep them under the old name.
- Leave out panel extension files when computing the path revision. They load after a page starts and would change the revision mid-load.
- Leave documents with a Content-Security-Policy on the ordinary paths, because the policy pins their inline import map by hash.
- Judge file requests against a revision read at most 300 ms earlier, because walking every file's stamp for each of 200 requests costs more than the cache saves. Documents always read it fresh.

## Risks / Trade-offs

A file edited within 300 ms of its page loading can be judged against the older revision. A page loaded before an edit gets not found for later lazy imports until it reloads.
