# Tasks

## 1. Platform packagers implement the target contract

- [ ] 1.1 Define the target contract with read-only staged trees and one writable output folder.
- [ ] 1.2 Keep a one-release shim for packagers on the previous contract; cover both with fixture targets.

## 2. Targets can consume the staged source tree

- [ ] 2.1 Stage the source tree on request and pass it read-only; cover it with a fixture target.

## 3. The headset target embeds the app source

- [ ] 3.1 Move the headset launcher packager onto the contract and embed the staged source tree in its package.

## 4. Packagers stop reading plugin folders directly

- [ ] 4.1 Remove direct plugin folder and include-file reads from packagers and document the contract.
