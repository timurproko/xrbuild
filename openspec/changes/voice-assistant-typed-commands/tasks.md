# Tasks

## 1. Library parameter kinds

- [x] 1.1 Add toggle, several-of, heading and next-start lock to the declaration contract with validation; unit tests cover accepted and refused declarations.
- [x] 1.2 Show the kinds in the App card and refuse a locked change while the app runs; panel API and browser tests cover grouping, saving and the lock.

## 2. Voice Assistant library

- [x] 2.1 Add the registration API, hook, context, vocabulary, validator, executor and undo, with unit tests for parser, context and validator.

## 3. Model worker, developer view and replay

- [x] 3.1 Add FunctionGemma 270M in a Web Worker and add a developer view with typed input, a log and a replay of 120 phrases in five languages scored per language and command kind.

- [x] 3.2 Read common commands in five languages by rules before the model and fall back to the model for anything not fully understood; tests cover running without the model, the fallback and no wrong answers over the replay and unseen phrases.
- [x] 3.3 Fetch the model runtime when the model loads and refuse a file whose SHA-256 differs from the pinned release; tests cover a matching file, a changed file and a missing file.

## 4. Two-state test app

- [x] 4.1 Build the test app from UI Kit's existing controls with adapters, and drive both states with typed commands in a browser-level test.

## 5. Opt-in loading

- [x] 5.1 Show by a test that Launcher's production bundle holds no Voice Assistant code.
