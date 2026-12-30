# Proposal

## Why

The first relay approved every installed app on its own, with no end and no limit on devices or tokens. A package copied to other machines could register as an installed app and use AI until the person noticed. The person asked for a bounded approval period, a device cap and monthly budgets, all visible and editable.

## What Changes

- Each build with AI on opens 24 hours in which new installed apps are approved on their own. After that, and after Stop now, new devices wait for Allow. Accept for 24 h opens the window again by hand.
- An app has at most a set number of allowed devices (10 by default). Past it, new devices wait and Allow is refused until a device is revoked or the cap is raised.
- A device and an app each have a monthly token budget. A call is refused once its device or its app has used the budget.
- Settings > Agents shows New devices, Devices per app, Tokens per device a month and Tokens per app a month as labelled, editable settings. They replace the Approve automatically or Wait for my approval choice.

## Capabilities

### Modified Capabilities

- `agents`: provisioning and limits of the relay and their settings.

## Impact

`embedded/plugins/agents` relay code and Settings > Agents. A relay set up before this change is updated in place by the existing update path, because the relay version changes; until then its older settings are not shown.
