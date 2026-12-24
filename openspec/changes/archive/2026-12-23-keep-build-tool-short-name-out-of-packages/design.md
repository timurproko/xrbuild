# Design

## Where the short name may appear

The three letters occur by chance. Minified code can name a local variable `xrb`, and large vendor libraries hold the
letters among compressed bytes. Over 1,084 files and 8.02 GB of the GPU, inference, depth camera and browser engine
libraries a package can carry, the word on its own matches 256 times. The rule therefore matches only the forms in which
a build carries the name as a name:

- Text: a quoted string (`"xrb"`), an object key (`{xrb:`), a member (`.xrb`), or the first word of a camel-case name
  (`XrbHost`, `xrbConfig`).
- Binary: a whole NUL-terminated string (`\0xrb\0`), a quoted string, or a camel-case word of a NUL-terminated string,
  which covers export names and MSVC type descriptors such as `.?AV...@XPEBUXrbHost@@`.
- File and folder names: the word on its own.

Over the same vendor libraries this rule marks no file that the joined forms do not already mark, and over 8,043 text
files of the workspace's installed packages it marks none.

## Struct tags, not typedef names

MSVC writes a type's tag into mangled names and RTTI, never its typedef. A probe library built from the header with a
`std::function<void(const XrbHost*)>` carried `XrbHost` before the tag change and `AppHost` after it. Plugins keep their
source names, and the ABI does not change. The header's fingerprint changes, so a workspace plugin built against the
earlier header reports a build from another source until it is rebuilt.

## The panel keeps the earlier launch names

Apps still built with the previous SDK read only the earlier launch names. The panel writes both sets at the boundary
where its launch URLs reach an app, from its own copy of the alias helper, so the runtime that ships in apps carries
none. Two compatibility paths end: an app built with this runtime passes return context only to and from apps built
with it, and an earlier headset start URL no longer enters XR on its own on a rebuilt page, which shows its Enter XR
button instead.

## CI scans the archive

The verify step reads the staged tree before the target writes the ZIP. The public build job also extracts each ZIP it
produced and runs the same file scan, so a target that adds or changes a file after verification still fails.

## Left as they are

- The prerequisite dialog's resources keep their audited `xrb-` class names. They ship only when a hand mesh declares a
  user prerequisite, and changing them needs a new resource audit.
- The closure summary, local preview hooks and the debug overlay carry no build-tool name.

## Rejected

- Matching the word anywhere. It fails real vendor libraries by chance.
- Renaming the `Xrb*` typedefs. It breaks every plugin's source for a name that never reaches a binary.
