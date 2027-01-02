// @app/runtime/ui: basic 3D controls for three.js apps on 3D displays.
// Every control is a THREE.Group with a title and status line. Hands drive it through the SDK's
// interaction core (control.attach(runtime.interaction)), the mouse through runtime.bindMouse(); the app
// calls control.update(dt) each frame.
export { Board, type BoardOptions } from './board.ts';
export { setDefaultFrost, defaultFrost, FROST_LEVELS, type Frost } from './frost.ts';
export { PANEL_FROST } from './glass-theme.ts';
export { setVisualComposition, type VisualComposition } from './visual-theme.ts';
export { defaultTheme, accentTheme, accentThemeFor, glassTheme, hardwareTheme, resolveUiKitTheme, visualRoles, type UiKitTheme, type UiKitThemeId, type UiKitThemeSelection, type ThemeOptions, type VisualRole, type VisualRecipe, type GeometryInput } from './visual-theme.ts';
export { Button, type ButtonOptions } from './button.ts';
export { Control, sourceOf, touchCursor, placeCursor, type Listener, type InputSource } from './control.ts';
export { Dial } from './dial.ts';
export { Dialog, type DialogOptions } from './dialog.ts';
export { GlassEdge, type GlassEdgeOptions } from './glass-edge.ts';
export { GlassCard, CARD_TYPE, type GlassCardOptions } from './glass-card.ts';
export { Icon, type IconNode, type IconOptions } from './icon.ts';
export { Label, wrapText, type LabelOptions } from './label.ts';
export { HighlightRing } from './highlight.ts';
export { Swatches, type SwatchItem } from './swatches.ts';
export { OptionTiles, type OptionTile } from './option-tiles.ts';
export { StepBar, type StepBarOptions } from './step-bar.ts';
export { Stepper } from './stepper.ts';
export { Segmented } from './segmented.ts';
export { Slider, type SliderOptions, type SliderMode } from './slider.ts';
export { Switch } from './switch.ts';
export { Keyboard, type KeyboardOptions } from './keyboard.ts';
export { TextField, focusedTextField, keepTextFocus, DICTATING_HINT, type TextFieldOptions } from './text-field.ts';
export { robotHead, Trackball } from './trackball.ts';
export { COLORS, TUNING, material, glass, roundedBox, roundedDisc, disc, approach } from './theme.ts';
export { play, setMuted, setVolume, Glide, pitchOf } from './sound.ts';
// Compatibility helpers used by the deprecated per-file control shims.
export { slab, puck, createAccentTheme, ACCENT } from './accent-theme.ts';
export { PINCH_RELEASE_GRACE, PINCH_REACH_AHEAD, PINCH_RADIUS } from './control.ts';
export { buttonVisual, switchVisual, segmentVisual, sliderVisual, dialVisual, boxVisual } from './default-visuals.ts';
export { SCREW_RANGE } from './dial.ts';
export { VisualResources } from './resources.ts';
export { sampleHead, SAMPLE_HEAD_HALF } from './sample-head.ts';
export { SLIDER_HOLD_LIFT } from './slider.ts';
export { uiKitThemeChoices } from './theme-choices.ts';
export { ROUND_ICON_SIZE, iconStrokeFor } from './theme.ts';
export { referenceGeometry, registerVisualStyle, visualStyles, styleMesh, replaceStyledGeometry, ON_CAP, onCapColor, type PreparedStyle, type VisualStyle } from './visual-theme.ts';
