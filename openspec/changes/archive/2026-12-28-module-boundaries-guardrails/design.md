# Design

## Context

The panel server (`packages/control-panel/src`) is one large composition root with flat helper files and no rule on which
file may import which. It is about to be split into feature modules, and that split needs checks that already pass on main.

## Goals / Non-Goals

Goals: fail when a server file imports a higher layer, and when a core source file passes 800 lines without a listed
ceiling. Non-goals: moving any code, changing any product behavior, or changing the ui layer test.

## Decisions

- Keep today's upward imports in an allowance that only shrinks, so the test passes on main and each later move removes entries.
- Read the server layers from the same specifier scan as the ui layer test, so both tests judge imports the same way.
- Count core source lines by the file's newlines, and key the size list by repository path so a failure names the file.
