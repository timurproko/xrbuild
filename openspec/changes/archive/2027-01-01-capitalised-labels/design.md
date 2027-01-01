# Design

## Context

Labels started with a capital in some places and a small letter in others, and the small openers (Output, Report, Details) differed in form.

## Goals / Non-Goals

One rule: a label starts with a capital; values keep their spelling. One list of status words and one Disclosure opener. No change to saved values, ids or server messages.

## Decisions

State words live in `ui/design-system/status-words.ts`; the opener is the Disclosure component; `test/label-capitals.test.ts` keeps new labels to the rule.
