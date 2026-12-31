## Decisions

- The drawer keeps the keys of confirmed deletions in its store and leaves them out of the list it draws. A key leaves
  that set only when its deletion fails, so a refresh that answered before the file went cannot draw it again. Keys are
  unique per recording, so the set never hides a later one.
- Deletions are sent one after another. The Recorder's library holds a lock during a change and refuses a second one
  with "Recording library is busy; retry"; the tiles do not wait for the queue.
- A take's Delete sends the revision the drawer last listed, read when the request is sent, and a range save in the
  viewer writes its new revision into the drawer's copy. The Recorder's revision check stays for every change.
- A 404 answer to Delete means the file is already gone, as when its folder was removed outside the panel; the tile
  stays away without a notice.
- Show in folder for a take goes through the screenshots `open-folder` route with `{ take }`. The panel asks the
  Recorder, in process, for the file of a take it lists; the Recorder refuses an unknown ID, a linked file and any
  file outside its folders, so only a listed take's file can be opened.
- `screenshots/delete` no longer forces a plugin discovery: a photo's files belong to core and need no plugin. The
  Recorder's own routes keep their discovery, because plugin changes there must never act on a stale plugin scan.
- The viewer's shared frame adds Show in folder and Delete at the end of a format's menu when the format passes the
  handlers, so the photo, Hands and later formats share them.
