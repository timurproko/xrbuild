## Design

A video Delete claims its clip before moving the media, recording the reservation token, file identity, staged name, and holder. Recovery treats a present original file as an uncommitted move or rollback. Otherwise it finishes only the matching staged file and records after confirming that the named holder on this computer is gone. It preserves conflicting files and claims whose owners cannot be verified.

Hands thumbnails, Delete and explicit recovery use the same per-library queue. Legacy recovery takes the library lock before any journal claim; publication uses that already-held lock. Journal cleanup alone never asks for the library lock after taking its claim.

The active delta carries forward the Hands storage rules from the previous archival so the finalizer can apply both capabilities to the current target spec tree. The earlier archival record remains intact.
