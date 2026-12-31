// The Recorder's drawer, viewers and capture slot are drawn by the control panel itself (features/recordings), which reads
// this plugin's route; the extension host never loads this entry for the bundled Recorder. It stays because a panel
// extension must declare one.
export default { version: 1, mount() {} };
