# Design

## Context

The native plugin interface gives a plugin a host structure whose first field is its size, with functions for logging, time, hand frames, input status, images and lifecycle events. Plugin manifests already declare settings, exports and hand providers, and the panel reads them without loading native code. The debug module change defines topics with a declaration and values, namespaces, watch state, and generic cards per kind; it lets the page publish `app.*` topics internally.

## Goals / Non-Goals

**Goals:** a plugin publishes with one call and no UI knowledge; older plugins keep working; a plugin cannot disturb core or another plugin's topics; cards are listed before a run.

**Non-Goals:** plugin-supplied cards or modules (a panel module that needs a view no chart primitive can express may contribute a card in a later change, through the card contract the debug module already uses; native plugins stay data-only); new card kinds; publishing from packager or publisher plugins; changing any private plugin.

## Decisions

### 1. Two appended host functions

The host structure gains, at its end:

```c
void    (*publish_debug)(void* ctx, const char* topic, const char* json);
int32_t (*debug_watched)(void* ctx, const char* topic);
```

The interface minor version increases. A plugin checks the structure size before calling either function, as the header documents for appended members; an older host therefore never receives the call, and an older plugin never makes it. Both functions may be called from any plugin thread; the host copies the text before returning.

`topic` is the plugin's local name, for example `device`. The host publishes it as `plugin.<plugin-id>.device`, so a plugin cannot name a core, app or foreign topic. `json` is the `values` object of the topic's declared kind.

### 2. Topics are declared in the manifest

```json
"debugTopics": [{ "topic": "device", "title": "Display device", "group": "Display", "kind": "record",
  "fields": [{ "key": "firmware", "label": "Firmware" }] }]
```

The panel validates the entries when it reads the manifest and offers the cards in the Debug library grouped under the plugin's title. A card is marked unavailable, with the reason, when the plugin is disabled, is not selected for the running app, or has not published yet. The panel passes the declarations of selected plugins to the host in its config; a package carries them in `xrb-app.json`. The host drops and logs once any value for a topic the plugin did not declare.

Rejected: declaring topics at run time from native code. The library could not list a plugin's cards until an app ran with it.

### 3. Limits

Per topic the host accepts at most 30 values a second and 16 KB per value; excess values are dropped, counted and logged once per topic. `debug_watched` lets a plugin skip building values nobody reads; publishing to an unwatched topic is accepted and discarded.

### 4. Public app API

The SDK exposes `xrb.debug.declare(topic, declaration)` and `xrb.debug.publish(topic, values)`, restricted to `app.*`. Declarations made by an app appear in the library while that app runs, grouped under the app's name; a preset may keep such a card, which shows unavailable for other apps.

### 5. Sample topic

The embedded synthetic hand provider declares and publishes one small `metrics` topic (its generated sample rate and scenario step). It exercises the full path in tests without hardware and is the documented example.

## Risks / Trade-offs

- A chatty plugin could flood the channel: bounded by the per-topic rate and size limits.
- Manifest and native code can disagree: undeclared topics are dropped and logged, so the mistake is visible on first run.
- Display plugins gain their first reporting path through a generic function rather than a typed one: accepted to keep one contract for every plugin type.

## Migration Plan

No plugin must change. Plugins adopt publishing by rebuilding against the new header and adding `debugTopics`.
