## Why

Run's Input now hides Hands wherever its tracker cannot run, and a managed Run there starts without hand input and logs
why. The hand input requirements still said a managed Run refuses such a tracker and that the saved Hands stays listed
as unavailable, so they no longer described the product.

## What changes

- A managed native Run or Browser preview whose Hands tracker cannot run starts without Hand and logs the reason once,
  instead of refusing.
- Run's Input does not list a saved Hands whose tracker cannot run on the current platform; the choice stays saved.
- Publish, Build and Export keep their own rules, and no tracker is ever substituted.
