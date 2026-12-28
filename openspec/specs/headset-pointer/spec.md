# headset-pointer Specification

## Purpose

The Pointer tab of Headset Run settings and the pointer look it controls: ray colour, ray dot, and the hit dot's style, scale and colour, shown in a live preview, saved with Run values and changed while a Headset app runs.

## Requirements

### Requirement: Headset Run has a Pointer tab

Headset Run settings SHALL have a Pointer tab, shown whenever Hands or Controllers is on. It SHALL hold a Ray group (Controller models while Controllers is on, Colour while a ray is on, Hand ray while Hands is on, and the ray's Dot switch while a ray is on) and a Dot group (Style, Colour and Scale), shown for Controller models Off or while the ray Dot is on. Display SHALL keep only Input, and Controller models SHALL list Off, Simple ray, Realistic.

#### Scenario: Controllers and Hands on
- **WHEN** Hands and Controllers are on
- **THEN** the Pointer tab shows Controller models, ray Colour, Hand ray and Dot, and the Dot group

#### Scenario: Only Controllers on with models Off
- **WHEN** Controllers is on, Hands is off and Controller models is Off
- **THEN** no ray Colour, Hand ray or ray Dot shows and the Dot group shows

#### Scenario: Neither on
- **WHEN** Hands and Controllers are both off
- **THEN** there is no Pointer tab

### Requirement: The pointer starts as today's look

Without a saved choice, Hand ray SHALL be off, the ray colour #ffffff, the ray Dot on, the dot style filled, Scale 1 and the dot colour #7cc4ff.

#### Scenario: A new Headset app
- **WHEN** a Headset app has no saved pointer values
- **THEN** the Pointer tab shows those values and the page draws them

### Requirement: The pointer look is a Run value

The Run value `headset.pointer` SHALL hold `rayColor` (a #rrggbb colour), `rayDot` (boolean), `dotStyle` (`dot`, `ring` or `ring-dot`), `dotScale` (1 to 5 in steps of 0.1, where 1 is a 5 mm dot) and `dotColor` (#rrggbb). The manifest and portable Run values SHALL refuse any other value. Build and Publish SHALL stamp the resolved look into the page, and a headset page SHALL use today's look for any missing field.

#### Scenario: Saved look is published
- **WHEN** a Headset app with a saved pointer look is published or built
- **THEN** its page carries that look

#### Scenario: Invalid look
- **WHEN** a manifest or portable Run value has an unknown dot style, a bad colour or a scale outside 1 to 5
- **THEN** it is refused with the field named

### Requirement: The preview shows the real ray, dot and model

The Pointer tab SHALL draw a preview with the runtime's own ray and dot drawing and the controller model, on a transparent background. It SHALL follow every control including the Scale slider while it moves, and pressing it SHALL press the preview controller's trigger.

#### Scenario: Preview follows a choice
- **WHEN** a person changes Style, Colour, Scale, Controller models or Hand ray
- **THEN** the preview shows the result without a reload

### Requirement: A Headset Run takes Pointer changes live

While a Headset Run plays, Controller models, Hand ray and every pointer look field SHALL stay editable and SHALL change that run only. The panel SHALL not save them, and Stop SHALL discard them. The running page SHALL apply a change within about a second.

#### Scenario: Change during a run
- **WHEN** a person changes the dot style while a Headset Run plays
- **THEN** the running page draws the new style and the saved Run values are unchanged

#### Scenario: Run ends
- **WHEN** the run stops
- **THEN** the next run starts from the saved values
