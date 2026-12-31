## Why

The Hand appearance test (`handlook`) asked its first question, to look at the Quest's own hands in the system menu, before it launched the app. A wearer who started the test saw only the Quest's own hands and no app, so the test looked broken and no comparison was recorded.

## What changes

- Launch each part's app first and ask every question only once it draws, in VR and in MR.
- Ask the wearer to open the Quest menu over the running app to see the Quest's own hands, then compare the app's fingers and wrist edge with them, and keep the left and right touch prompts.
- Write each question as one short plain sentence, with the same answer choices, so the report keeps both parts' answers as before.

## Impact

The `handlook` runner, its test and documentation row, and the PC checks specification. No other Debug Tests test asks a question before its app opens without saying so: the Quest connection setup prompts and the Wake prompt name the headset state they need before Play.
