// XR Build interactive design-system components. Framework-neutral and state-model agnostic.
import { installControlStyles, positionPicker } from './enhancers/dom-controls.js';
import { positionFloating } from './enhancers/floating.js';

export {installOverlayScrollbars} from './enhancers/scrollbars.js';

export {installWorkspaceLayout} from './enhancers/workspace-layout.js';

export function mountPositionPicker(slot, value, onChange) { installControlStyles(slot.ownerDocument,'ds',false); const picker=positionPicker(slot.ownerDocument,value,onChange,{prefix:'ds',hideLabel:true,portal:true,fullWidth:true,place:(list,button)=>positionFloating(list,{anchor:button,gap:6})}); slot.append(picker.element); return picker; }

export { enhanceRange, refreshRange, installRanges } from './enhancers/range-control.js';

export { drawDropdown, redrawOpenDropdown, refreshDropdown, closeDropdown, openDropdown, enhanceSelect, enhanceSelects, installDropdowns } from './enhancers/dropdown.js';
export { iconSvg, installIcons } from './enhancers/icons.js';
export { raiseFloating, positionFloating, openFloating, resumeAnimations, floatingHost, ownsFloatingScroll } from './enhancers/floating.js';
export { installTooltips } from './enhancers/tooltips.js';
export { setTabDot, installTabs } from './enhancers/tabs.js';
export { easeDialogSize, setRevealed, stabilizePanelHeight, transitionPanelHeight } from './enhancers/panel-motion.js';
export { emojiFavicon, setPageIdentity, updateRebuildChip, updateRestartChip } from './enhancers/identity-chips.js';
export { renderField, switchWithSides, progressLabel, stepProgress, setProgressTitle, sentenceText, enhanceHelpText, setFieldError, fieldFocusSelector, busyAfter } from './enhancers/field-text.js';
export { enhanceNumberInput, installNumberSteppers } from './enhancers/number-steppers.js';
export { hexToHsv, hsvToHex, closeColorPopover, openColorPopover } from './enhancers/color-popover.js';
export { lifecycleStatusLabel, recordingCounter, runStatusTone, setRunStatus, setPauseButton, setRunButtonLabel } from './enhancers/run-status.js';
export { mountSidebarSplitter } from './enhancers/sidebar-splitter.js';
