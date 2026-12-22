# Build pipeline delta

## MODIFIED Requirements

### Requirement: Leak gate

The build SHALL fail for an undeclared or changed file, any absolute author-machine path, or a non-app build-tool marker in a name, text, source map or binary string. The host image and plugin DLLs SHALL have no branding exception: Build SHALL apply the same marker rule to them as source export. The only exception is a hash-pinned NVIDIA TensorRT file, per its scenario. Blocking findings SHALL name the staged path and reason and leave output unchanged.

#### Scenario: Author path in app output
- **WHEN** a staged app file contains an absolute author-machine path, with or without app branding
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Compressed pixels resemble an author path
- **WHEN** a recognized Radiance RGBE raster has complete and valid RLE scanlines containing path-shaped pixel data
- **THEN** that raster alone does not produce an ordinary author-path verdict, and branding, protected-root and exact supplier evidence still cover the whole file

#### Scenario: Author paths in metadata or unrecognized binary data
- **WHEN** a delimited absolute author path occurs in HDR metadata or trailing data, or is found by the ordinary scan of an unrecognized or malformed raster
- **THEN** the author-path check still blocks delivery; a file name or extension alone never exempts it

#### Scenario: Marker outside app output
- **WHEN** a staged non-app file contains a build-tool marker
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker in the host image
- **WHEN** the staged host executable contains any build-tool marker, including a former compatibility name
- **THEN** the build fails and names the host file

#### Scenario: Deprecated plugin DLL name
- **WHEN** a package stages a plugin DLL named `xrb_*.dll` or exporting an `xrb_*` entry point
- **THEN** the build fails, names that DLL, and leaves the output folder unchanged

#### Scenario: Pinned NVIDIA TensorRT file
- **WHEN** a staged plugin folder holds a pinned NVIDIA TensorRT file with its exact bytes
- **THEN** `nvinfer_10.dll` is excused from the author-path inventory and `nvinfer_builder_resource_sm89_10.dll` from the marker search of its bytes, and neither is excused from credential, protected-author-root or file-name checks

#### Scenario: Same name, other bytes
- **WHEN** a staged file has a pinned NVIDIA file name but different bytes, or pinned bytes under another name
- **THEN** the gate scans it in full with no exception
