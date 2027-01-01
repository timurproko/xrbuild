## ADDED Requirements

### Requirement: A chosen value looks the same in menus and dropdowns

A menu item that is a current choice SHALL look as a dropdown's chosen option does: the accent colour and the same check, at the same inset from the row's right edge. A menu where several items can be chosen SHALL show the dropdown's checkbox. Menus and dropdowns SHALL share one design-system rule for it. Action items and disabled items SHALL keep their own look.

#### Scenario: A single choice in a menu
- **WHEN** the capture menu, the plugin sort menu, a Run presets menu, the fullscreen screens menu or the product menu shows its current choice
- **THEN** that item is in the accent colour with the dropdown's check at the dropdown's inset, and no other tick or check mark

#### Scenario: Several choices in a menu
- **WHEN** the status bar's More menu lists the panels it can show
- **THEN** each panel has the multiple-choice dropdown's checkbox, filled and checked where it shows

#### Scenario: A disabled choice
- **WHEN** a chosen menu item is disabled
- **THEN** it keeps the disabled look and does not take the accent colour

### Requirement: The Update label matches the Update dialog

The status bar's Update label SHALL use the Update dialog's soft blue, the accent on its subtle fill, and its tooltip SHALL read the title the dialog's header shows for the offered changes, such as 1 new change or 3 new changes, taken from the same source. A blocked Update SHALL keep its grey look and its reason.

#### Scenario: Update is offered
- **WHEN** Update shows in the status bar and the person points at it
- **THEN** it is drawn in the soft blue and its tooltip reads the dialog's header, such as 3 new changes

#### Scenario: Update is blocked
- **WHEN** a rebuild or another job blocks Update
- **THEN** the label is grey and its tooltip gives the reason, such as Rebuild in progress

## MODIFIED Requirements

### Requirement: Passive remote updates share maintenance indicators

The panel SHALL check the core and selected workspace origin default branches at startup and every five minutes while idle with a lightweight query that neither fetches, pulls nor changes repository files. When it finds new commits, the panel SHALL read the list Update opens, fetching only origin's default branch into its remote-tracking ref, and SHALL make Update eligible under the maintenance priority, with its own colour and reason on hover, only once that list is read.

#### Scenario: Either repository has a new remote tip
- **WHEN** a successful lightweight query advertises a default-branch commit not present locally in either repository and no higher-priority action is needed
- **THEN** the panel reads the list Update opens, and Update then shows in the update colour with the list's title, such as 1 new change, on hover

#### Scenario: The list cannot be read
- **WHEN** the lightweight query finds a new commit but reading the list Update opens fails
- **THEN** Update does not show for that commit and no notice appears
- **AND** the panel reads the list again by itself after 30 seconds, doubling the wait after each failure up to five minutes, and shows Update once a read succeeds

#### Scenario: A newer commit while Update shows
- **WHEN** a later check finds a newer default-branch commit while Update already shows
- **THEN** Update keeps its offer and opens the list it has until the newer list is read in the background, and then offers the newer commit

#### Scenario: Workspace settings change locally
- **WHEN** local project or preference files change without a new remote default-branch commit
- **THEN** those files neither produce nor clear Update availability

#### Scenario: Background job active
- **WHEN** startup or a periodic check becomes due while any job is queued or running
- **THEN** no remote check or list read starts until the panel is idle, and a job that starts stops a list read no open dialog waits for, so no background remote query or fetch overlaps it

#### Scenario: Remote unavailable
- **WHEN** a remote query times out, fails authentication or cannot connect
- **THEN** it ends silently without prompting, fetching, altering files or blocking the page and does not claim a successful fresh check

#### Scenario: No new remote commit
- **WHEN** the remote default-branch tip is already contained in local history or both roles resolve to the same checkout
- **THEN** existing local commits do not cause a false update indication and the identical checkout is queried only once per check

#### Scenario: Start immediately after successful Update
- **WHEN** an explicit Update proves the advertised commits are included locally and the person starts an app before another passive check succeeds
- **THEN** the previous offer does not reappear for those commits
- **AND** an offer for a repository the Update did not prove is not cleared by the other repository's success; when the Update moved a repository, that offer stays hidden until the check that follows the Update reads its list again

#### Scenario: A new remote commit after Update
- **WHEN** the next successful passive check finds a new default-branch commit after Update
- **THEN** the shared status bar can offer Update again under the normal maintenance priority

### Requirement: Per-app scene cursor settings

Settings SHALL show a MOUSE section for an app whose inputs include the mouse, with a Cursor dropdown and a Scale from 1 to 5; with Ring chosen, its cursor preview SHALL pick Ring or Ring with dot. The choice SHALL be saved per app, reach Run and preview, apply live to a running app within about a second, and be packaged into the host config for Build and Export. A Build on a WebXR platform SHALL show no MOUSE section.

#### Scenario: Ring with dot
- **WHEN** the person chooses Ring and picks Ring with dot on the preview
- **THEN** the app's cursor is saved as `ring-dot`, and choosing Ring again later remembers the dot

#### Scenario: Picking the Ring style
- **WHEN** the person presses the Ring preview, or focuses it and presses Enter
- **THEN** a menu offers Ring and Ring with dot, each with its picture and the current one checked, and there is no separate Dot switch

#### Scenario: A cursor without the choice
- **WHEN** Cursor is System, Arrow or Auto
- **THEN** the preview shows the cursor and cannot be pressed

#### Scenario: Live change
- **WHEN** the person changes Cursor, the Ring style or Scale while the app runs from the panel
- **THEN** the running app shows the new cursor within about a second without a restart

#### Scenario: Headset build
- **WHEN** the Build tab shows a WebXR platform
- **THEN** Settings has no MOUSE section and the package carries no cursor

### Requirement: Switch states

A usable switch SHALL have a white thumb whether off or on; only a disabled switch SHALL fade, uniformly, keeping its white thumb, so the four states off, on, disabled off and disabled on are distinct. A disabled switch SHALL keep the default cursor, as a disabled slider does. A switch drawn by the panel's React settings cards SHALL show the word On or Off on its right, matching its state and as wide as the longer word, unless it has side labels of its own, which it keeps instead.

#### Scenario: Disabled switch
- **WHEN** a switch is disabled
- **THEN** it fades as a whole, its thumb stays white and the pointer keeps the default cursor

#### Scenario: Switch words
- **WHEN** the person turns Fullscreen, Sync render with tracking, Sound effects, Music, the debug Close button or the Headset Pointer tab's Controller switch off or on
- **THEN** the word on the switch's right reads Off or On to match, before the panel saves

#### Scenario: The word changes in place
- **WHEN** the Controller switch's word changes between On and Off
- **THEN** the switch keeps its place and the row's right edge still lines up with the fields below

#### Scenario: Switch with side labels
- **WHEN** Camera Projection's switch is drawn
- **THEN** it shows Orthographic and Perspective on its sides and no On or Off word
