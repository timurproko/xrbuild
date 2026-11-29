# Design

## Target contract

```ts
interface Target {
  name: string; target: 'desktop' | 'station' | 'headset' | 'source' | string;
  needs: { built: true; source?: boolean };
  validate(project): Problem[];
  build({ built, source, out, log }): Promise<Output>;
}
```

`built` and `source` are read-only staged trees; `out` is the only writable folder. Setup hooks (`setupStatus`, `setup`) are unchanged.

## Headset with embedded source

The headset target asks for `source: true`. It packs the staged source tree into the package as the app's content, so the headset app and a source export are built from identical inputs.

## Private station packager

The private station packager moves to the contract in the private workspace; core ships the contract, a compatibility shim for one release, and tests with a fixture target.

## Out of scope

A repository target that commits the staged source tree; the contract only keeps it possible.
