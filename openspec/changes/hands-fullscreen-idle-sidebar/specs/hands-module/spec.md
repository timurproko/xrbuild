## ADDED Requirements

### Requirement: Side panel fades when idle in fullscreen

While shown in fullscreen, the side panel SHALL fade out with the view's other controls after the same idle time and with the same fade, and SHALL return on mouse or key input anywhere in fullscreen. It SHALL stay while the pointer rests on it, while one of its text fields has focus, or while a menu or picker is open. Fading SHALL keep the panel's shown or hidden choice.

#### Scenario: Resting mouse

- **WHEN** the side panel is shown in fullscreen and the mouse rests over the view for the idle time
- **THEN** the panel fades out with the toolbar, run control and Display card, and clicks there reach the view

#### Scenario: Moving the mouse again

- **WHEN** the person moves the mouse or presses a key after the panel faded
- **THEN** the panel returns with the other controls and still reads as shown

#### Scenario: Pointer on the panel

- **WHEN** the pointer rests on the side panel for longer than the idle time
- **THEN** the panel and the other controls stay

#### Scenario: Field with focus or open menu

- **WHEN** one of the panel's text fields has focus, or one of its menus or pickers is open, and the mouse rests over the view
- **THEN** the panel and the other controls stay until the field loses focus or the menu closes
