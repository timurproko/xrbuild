## ADDED Requirements

### Requirement: Native photos keep both eyes when the view is 3D

A Desktop or Station photo SHALL be saved side by side, left eye then right eye, exactly when the display host reports that its view was 3D when the photo was taken, and SHALL then open on one eye with Left, Right and Compare. Photos saved before as a single picture SHALL stay as they are.

#### Scenario: Desktop run in 3D
- **WHEN** a person takes a photo of a Desktop run whose display host reports a 3D view
- **THEN** the photo is saved side by side and its viewer offers Left, Right and Compare

#### Scenario: Desktop run in 2D
- **WHEN** a person takes a photo of a Desktop run whose display host reports a 2D view
- **THEN** the photo is saved as a single picture with no eye switch

### Requirement: The viewer's menu opens above the viewer

The full-screen viewer's More options menu SHALL open above the viewer on the press or key that opens it, and Escape SHALL close the menu first and the viewer only on a second press.

#### Scenario: Open and close the menu
- **WHEN** a person presses More options in the viewer and then presses Escape twice
- **THEN** the menu shows above the viewer, the first Escape closes only the menu and the second closes the viewer
