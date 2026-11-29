# charts Specification

## Purpose

Describes the shared chart primitives (graph, bars and meter) that panel modules and app pages use to draw live values without depending on each other.

## Requirements

### Requirement: Chart primitives are a shared core library

Core SHALL provide graph, bars and meter chart primitives as a dependency-free library that any panel module or app page can use. The library SHALL NOT depend on the Debug module. Each primitive SHALL accept data updates and SHALL release its resources when disposed.

#### Scenario: Same chart in two modules
- **WHEN** a panel module and a Debug card draw the same values with the same primitive
- **THEN** both show the same chart and neither loads code from the other

#### Scenario: Debug plugin disabled
- **WHEN** the debug plugin is disabled and a panel module uses a chart primitive
- **THEN** the chart renders normally

#### Scenario: Outside the panel
- **WHEN** a primitive is used in a page that does not load the panel's stylesheet
- **THEN** it renders with built-in colours and type

#### Scenario: Theme
- **WHEN** the panel theme changes between light and dark
- **THEN** charts use the design-system colours of the active theme on their next update

#### Scenario: Dispose
- **WHEN** a chart is disposed
- **THEN** its element is empty and it holds no timers, observers or listeners
