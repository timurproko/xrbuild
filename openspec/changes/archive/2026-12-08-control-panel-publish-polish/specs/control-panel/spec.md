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

A busy action button SHALL keep its label, be disabled and marked busy, with one spinner after the row's last button, so the row does not move. Publish, Update, Unpublish, Activate, Build, Setup and Checking… SHALL follow this; a Delete from a version's menu SHALL show its spinner after the disabled Activate.

#### Scenario: Activate in progress
- **WHEN** the person activates a version
- **THEN** Activate keeps its label, the row's buttons stay in place and disabled, and one spinner follows the row

#### Scenario: Spinner placement
- **WHEN** a busy row shows its spinner, also after Checking… whose button and spinner share a tooltip
- **THEN** the spinner is centred on the row's buttons and follows the last one by the row's own gap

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

### Requirement: Publish tab Live list

The Publish tab SHALL list, after its actions as Builds does on Build, every publisher where the app is published now, whatever publisher the form selects, with a count, and no list when it is published nowhere. A row SHALL be one line in the Builds row's style: the address without its scheme as an underlined new-tab link, then the live version and age; its edge bar alone says whether it is served. The project header SHALL show no published address.

#### Scenario: Two publishers live
- **WHEN** the app is live on two publishers and the form selects either one
- **THEN** the Live list shows both, the selected publisher first, each address opening in a new tab

#### Scenario: Not served right now
- **WHEN** a publisher has the app published but cannot serve it right now
- **THEN** its row has the warning-tone edge bar and its tooltip, also on its address for the keyboard, gives the reason

#### Scenario: Same look as a Builds row
- **WHEN** a Live row and a Builds row are shown
- **THEN** they have the same height, title font, size, weight, colour and separator, and a long address is cut short on one line, never the version or age

#### Scenario: Published nowhere
- **WHEN** the app is not published on any publisher
- **THEN** the Publish tab has no Live list, and no tab shows a published address in the project header

### Requirement: Unpublish from a Live row

Unpublishing SHALL be the Builds row's delete button, alone on a Live row's right, shown on hover or keyboard focus, an icon with the tooltip Unpublish that takes the danger tone. After the confirmation Unpublish had, it SHALL unpublish from that row's publisher, whatever the form selects, with the row busy until it resolves. The form SHALL have no Unpublish.

#### Scenario: Another publisher than the form's
- **WHEN** the person confirms the row button of a publisher the form does not select
- **THEN** only that publisher unpublishes, its row is busy and then leaves, and the form keeps its publisher

#### Scenario: Refused unpublish
- **WHEN** the publisher refuses to unpublish
- **THEN** the row stays and is usable again, and an error toast gives the reason

#### Scenario: Keyboard
- **WHEN** the person tabs from a row's address
- **THEN** focus reaches the row's button, which shows itself

### Requirement: A version's own menu

The Publish action row SHALL be Publish with the live version chosen in Live version and Activate alone with an older one. Open… and Delete SHALL be the shared context menu of a version: right-click on the Live version field or an entry of its open list, or the context-menu key or Shift+F10 on the field. Delete SHALL be the danger item, with the confirmation and refusal it had, and unavailable for the live or requested version.

#### Scenario: An older version chosen
- **WHEN** the person chooses a version that is not live in Live version
- **THEN** the action row is Activate alone, and right-clicking the version offers Open…, which opens it in a new tab, and Delete

#### Scenario: Keyboard path
- **WHEN** the Live version field has focus and the person presses the context-menu key
- **THEN** the version's menu opens with its first item focused, and Escape returns to the field

### Requirement: An address ends its message

A question or job message that ends in an address SHALL show the address last, on its own line in a question, with no full stop after it. Publish, Update and Activate SHALL ask this way.

#### Scenario: Publish asks
- **WHEN** the person presses Publish
- **THEN** the question ends with the address on its own line and nothing after it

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

### Requirement: Maintenance status bar

Every panel page SHALL show Restart, Rebuild and Update at bottom-left with their colours and hover reasons. Pending unswapped browser assets SHALL show Restart first unless a Rebuild is needed; otherwise priority SHALL be Update, Rebuild, then Restart, with the next lower action beside a failed Update. Blocked actions SHALL be disabled with a reason. Update SHALL rebuild and restart as needed; Rebuild SHALL restart when needed. They SHALL NOT appear in the menu or header.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the left side of the bar is empty, keeping its height and the console items on the right

#### Scenario: Update available
- **WHEN** new commits are available while a rebuild or restart is also needed and no browser assets are pending
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the most recent Update failed and is still available while a rebuild or restart is needed and no browser assets are pending
- **THEN** Rebuild shows beside Update, or Restart when no rebuild is needed, until an Update is retried or succeeds

#### Scenario: Rebuild needed
- **WHEN** host sources changed, no update is available and no browser assets are pending
- **THEN** Rebuild shows in its colour with Host sources changed on hover, Restart is hidden, and clicking Rebuild runs it

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** only Restart shows in its colour, and clicking it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap and no Rebuild is needed, even if Update is needed
- **THEN** the existing Restart item shows first with Panel files changed on hover until a fresh document loads, after which normal maintenance priority resumes

#### Scenario: Rebuild and browser assets both pending
- **WHEN** components need a rebuild and a browser-asset change also wants a restart
- **THEN** only Rebuild shows, in its colour, and Restart shows only once the rebuild is done and a restart is still needed

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed
- **THEN** Restart shows disabled with "Desktop setup in progress" on hover, and comes back when the setup ends

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Locked surfaces while components are pending

While application components need a rebuild, Publish and Build SHALL stay visible and show "Locked until rebuild." in place of their content, with a Rebuild toast, and Settings SHALL show the sections the tab shows unlocked. While a rebuild or update is queued or running, the Rebuild needed toasts SHALL stay hidden and return when it ends only if a rebuild is still needed.

#### Scenario: Plugin changed

- **WHEN** application components need a rebuild and Build is selected
- **THEN** Build shows "Locked until rebuild." and a toast offers Rebuild

#### Scenario: Rebuild already running
- **WHEN** a rebuild starts while Build shows "Locked until rebuild."
- **THEN** the Rebuild needed toast closes and does not reappear while the rebuild runs, and returns after it ends only if components still need a rebuild

#### Scenario: Locked Build on a Headset choice
- **WHEN** Build is locked until rebuild and its saved platform is Headset while the app runs on Browser
- **THEN** Build stays selected and Settings shows only the sections a Headset build shows, with no Run or Debug section, and Build keeps Headset as its choice
