## Design

Each file downloads into a partial file beside its place in the store. Every received chunk is written before the next is read, so a dropped connection keeps what it delivered. After a stop the partial file gets a record of the pinned address, size and SHA-256, the bytes received and their SHA-256.

A retry asks for the rest with a range request. An exact partial answer continues the file; a whole-file answer replaces it; any other range answer discards the partial bytes and the next request starts from the beginning. Connection failures, server errors and wrong range answers are retried a few times with growing waits; other answers end the download. Before continuing from a kept file, its size and SHA-256 must match its record, and the record must name the current pinned file; otherwise it starts again. A completed file is still checked against its pinned size and SHA-256 before it is published, and a resumed file that does not match starts again.

When the retries end, the job keeps its full diagnostic and the panel keeps a short reason for the app's Models row until the next Download. Cancel stops at once, also while a retry waits, and removes the partial file. Retries happen inside one job, so the Gemma Terms are asked no more often than before.
