# Design

## Context

Builds that select TensorRT ship NVIDIA's TensorRT runtime files. The leak gate refused two of them: `nvinfer_10.dll` exceeds the author-path inventory's work limit, and the sm89 builder resource contains the marker's letters by chance.

## Goals / Non-Goals

- Let those two files pass, each excused from one check only.
- Do not raise the work limit globally, and do not add any exception for our own files.

## Decisions

1. **Pin by SHA-256, file name and plugin folder.** The pin table sits beside the reviewed runtime hashes in the delivery gate; any other bytes or name get the full scan.
2. **Excuse one check per file.** `nvinfer_10.dll` skips the quadratic path inventory; the sm89 resource skips the marker search of its bytes. The file-name marker check, credential search and protected-author-root byte search still run for both.
3. **Keep the portable verifier at version 2.** It never passes the pin option, so its verdicts do not change.

## Risks / Trade-offs

- A pinned file is trusted for its one excused check by hash alone, so a new TensorRT release needs new pins.
