## ADDED Requirements

### Requirement: A publish ends visibly

Every publish, update or retry SHALL end in its job dialog: published, with the live version and its address, or failed, with the reason and Retry.

#### Scenario: Publish fails, then succeeds
- **WHEN** a publish fails and the person presses Retry, which succeeds
- **THEN** the dialog first shows the reason with Retry, then the live version and its address

### Requirement: Localhost publishes over loopback

The Localhost publisher SHALL publish over http on 127.0.0.1 when no certificate and key are present, and over https with them. The published page SHALL be a secure context.

#### Scenario: Fresh workspace
- **WHEN** an app is published to Localhost on a workspace with no certificate
- **THEN** the job ends published at an http://127.0.0.1 address and the page there is a secure context

### Requirement: Localhost serves again after a restart

After a panel restart, the Localhost publisher SHALL serve the recorded live version again by itself, without locking Publish. When it cannot serve, the app SHALL stay published with a calm status note saying what to do, never a red publication failure.

#### Scenario: Panel restarted
- **WHEN** the panel restarts and the page is reloaded with no job running
- **THEN** Publish is enabled, nothing shows busy, there is no failure box and the live version is reachable

#### Scenario: Port taken
- **WHEN** the Loopback port is used by another program
- **THEN** a calm note names the port and says to close that program or choose another port, then reload

### Requirement: Release actions use the current list

Publish, Activate and Delete SHALL decide on the release list as it is when pressed. A deleted version SHALL leave the list at once. A refused Activate, Delete or Unpublish SHALL keep its choice and say why in an error toast for that attempt only. Switching publishers SHALL show no earlier job's failure.

#### Scenario: Refused Delete
- **WHEN** the publisher refuses to delete a version
- **THEN** the version stays listed and chosen, and a "Not deleted" toast gives the reason until the next attempt

### Requirement: Busy actions keep their label

A busy action button SHALL keep its label, be disabled and marked busy, with one spinner after the row's last button, so the row does not move. Publish, Update, Unpublish, Activate, Delete, Build, Setup and Checking… SHALL follow this.

#### Scenario: Activate in progress
- **WHEN** the person activates a version
- **THEN** Activate keeps its label, the row's buttons stay in place and disabled, and one spinner follows the row

### Requirement: The host Rebuild receipt survives a held read

The host Rebuild SHALL retry a rename of its receipt that another reader briefly holds, instead of failing the rebuild.

#### Scenario: Receipt briefly held
- **WHEN** another process reads the receipt while the rebuild replaces it
- **THEN** the rebuild retries and records its receipt

### Requirement: The default app icon is transparent

The generated default app icon SHALL have a transparent background outside its shape, wherever it is used: the Apps list, the browser favicon, the run window and package thumbnails. Apps with the default icon SHALL get it without re-creating anything.

#### Scenario: Default icon in the Apps list
- **WHEN** an app without its own icon is shown in the Apps list, normal, hovered or selected
- **THEN** its coloured shape shows with no square behind it, like an app's own icon

### Requirement: App card publication tag

An app card SHALL show Live while the app is published, and its publication work (Publishing, Activating, Deleting, Unpublishing, Queued) while a job runs, never a running badge. Card tags SHALL be the shared status chips with a capital first letter, centred in the card in every state.

#### Scenario: Published app, card selected
- **WHEN** a published app's card is selected or hovered
- **THEN** its tag reads Live in the shared chip style, centred in the card

## MODIFIED Requirements

### Requirement: Headset apps omit the Hands settings

An app's Settings card SHALL omit its Hands group (preset, status and adjustments) when the selected platform is a Headset, which tracks hands itself, or when the platform cannot run the preset's hands, as the Input list then offers no Hands. If Hands was the open tab, the first remaining tab SHALL show. Desktop, Station and Browser SHALL keep it where the preset's hands run there.

#### Scenario: Headset selected
- **WHEN** a hand-input app's platform is a Headset
- **THEN** Settings shows no Hands group, and choosing Desktop, Station or Browser shows it again

#### Scenario: Browser with native-only hands
- **WHEN** a hand-input app runs in the Browser with a preset whose hands do not run there
- **THEN** Settings on Run and Publish has no Hands tab, and Desktop shows it again

### Requirement: Setup is never a plain disabled button

While a packager's tools are first checked, the Build tab SHALL show a busy Checking… button with a spinner after it and a tooltip reachable by keyboard saying why, and no separate hint line. A re-check of a packager last known to need setup SHALL keep Setup pressable, open the remembered checklist at once, and update it when the check lands.

#### Scenario: First check
- **WHEN** an app's packager tools are checked for the first time
- **THEN** the button reads Checking… with a spinner, its tooltip says Setup or Build is ready when the check is done, and no hint line shows

#### Scenario: Re-check after setup was required
- **WHEN** the person presses Setup while a re-check is still running
- **THEN** the checklist opens at once with the remembered steps and stays open when the check answers

### Requirement: Switch states

A usable switch SHALL have a white thumb whether off or on; only a disabled switch SHALL fade, uniformly, keeping its white thumb, so the four states off, on, disabled off and disabled on are distinct. A disabled switch SHALL keep the default cursor, as a disabled slider does.

#### Scenario: Disabled switch
- **WHEN** a switch is disabled
- **THEN** it fades as a whole, its thumb stays white and the pointer keeps the default cursor
