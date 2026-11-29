# app-runtime Specification

## Purpose

Defines the standalone neutral app runtime, its package entries and dependency boundary, and explicit migration of legacy app sources and manifests without automatic rewrites.

## Requirements

### Requirement: Neutral standalone runtime package

Apps SHALL get the SDK, React bindings and UI kit from one standalone package with neutral package names, export names, globals, storage keys and log prefixes. The package SHALL not import from core sources outside itself.

#### Scenario: App imports
- **WHEN** an app created from the template is inspected
- **THEN** it imports only the neutral runtime package and ordinary third-party packages

### Requirement: App projects do not reference the core

An app's project file, Vite config and source SHALL not reference the core checkout path, the core path variable or the build tool's name. The panel SHALL supply what it needs at run time without writing it into app files.

#### Scenario: App folder without core
- **WHEN** an app folder is copied to a machine without the core and its dependencies are installed
- **THEN** its development server starts and the app runs with browser emulation

### Requirement: Explicit migration of older apps

The panel SHALL read apps that use the previous project file and packages, and SHALL migrate an app only on an explicit request, listing every change in the job log.

#### Scenario: Older workspace app
- **WHEN** an older workspace app is opened
- **THEN** it runs unchanged and offers migration without rewriting files on its own
