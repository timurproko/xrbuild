// Owner-approved public example, confined to the development gallery; never part of a packaged view.
export const prerequisiteSetupFixture = Object.freeze({
  title: 'Install prerequisites', status: 'Choose your MANO archive. It stays on this computer.',
  details: 'This app uses MANO models to draw the hand mesh.\nDownload mano_v1_2.zip with your own MANO account, choose it below and press Install.\nWithout it the app still works and shows the hand skeleton only.',
  label: 'MANO model file (mano_v1_2.zip)', helpLink: Object.freeze({ text: 'Download here', url: 'https://mano.is.tue.mpg.de/download.php' }),
  fileName: 'mano_v1_2.zip', fileSize: 183920230, installing: 'Installing MANO models…', done: 'MANO models are ready.', failed: 'Install failed. Choose a file and try again.',
});
