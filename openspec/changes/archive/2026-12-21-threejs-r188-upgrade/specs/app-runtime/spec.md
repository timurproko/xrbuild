## ADDED Requirements

### Requirement: Managed three.js pin

The core SHALL pin `three` at 0.188.0 in the runtime, its consumers and the template app, and SHALL keep `@types/three` at 0.187.0 until 0.188.0 types are published. Rebuild SHALL advance an app's legacy exact `three` pins (0.170.0 and 0.187.0) to the runtime's `three` pin, and SHALL NOT advance `@types/three` to a version that is not published.

#### Scenario: Rebuild after the r188 runtime
- **WHEN** an app whose `three` pin is 0.187.0 is rebuilt with a managed runtime that pins `three` at 0.188.0
- **THEN** its `three` pin becomes 0.188.0 and its `@types/three` pin stays 0.187.0
