## ADDED Requirements

### Requirement: Product menu loads the other sections out of sight

While the product menu is open, or when one of its items is hovered or focused, the panel SHALL ask the browser to prerender the sections a click would open (Apps, Hands, Cameras and Debug, other than the page in view and sections it switches to in place) with a speculation rule, at most four pages, so a click shows a page that is already drawn. The rule SHALL stay a short time after the menu closes and then be removed.

#### Scenario: Menu opened on Apps
- **WHEN** the product menu opens on Apps
- **THEN** the browser loads Hands, Cameras and Debug out of sight, never Apps itself, and a click on Hands shows the already drawn page without the Loading card

### Requirement: A page loaded out of sight holds its side effects until shown

A panel page the browser loads out of sight SHALL send no write, start no repeating timer or poll, open no event stream (page or console), call no Hands session route and stop no Debug session before it is shown. It MAY make plain reads so that it is drawn when shown. Once shown it SHALL work as an ordinary page: it opens its streams, starts its polls and session routes, and reads again what changed meanwhile.

#### Scenario: Hands page loaded out of sight
- **WHEN** the Hands page is loaded out of sight and stays hidden for several seconds
- **THEN** it makes no write, opens no event stream, makes no Hands session request and does not repeat its Hands read

#### Scenario: Hands page shown
- **WHEN** the person clicks the Hands item and the hidden page is shown
- **THEN** the page is shown drawn without a Loading card, opens its event stream, registers with the Hands session routes and reads Hands again

#### Scenario: Hidden Debug page discarded
- **WHEN** the browser discards a hidden Debug page whose session read said the Debug session was owned
- **THEN** that page does not stop the Debug session

### Requirement: Sections loaded ahead stay current and fall back

A write finished in the page in view SHALL load the pages again, except posts the Hands session and the Cameras capture send continuously and log lines, and pages loaded more than 30 seconds ago SHALL load again when the menu opens. Where the browser cannot prerender, or the tab is hidden, a restart is under way or data saver is on, the panel SHALL add no rule and a click SHALL load the section as an ordinary navigation.

#### Scenario: Write in the page in view
- **WHEN** a write finishes in the page in view while the menu is open
- **THEN** the sections are loaded again, and the Hands page's continuous session status posts do not cause that

#### Scenario: Browser without prerendering
- **WHEN** the browser cannot prerender and the menu opens
- **THEN** no speculation rule is added and a click loads the section normally
