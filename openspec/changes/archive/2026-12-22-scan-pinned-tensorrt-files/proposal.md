## Why

A build that selects TensorRT must ship NVIDIA's TensorRT runtime files, or it falls back to CUDA. Two of them fail the leak gate through no fault of their own: `nvinfer_10.dll` is too large for the author-path inventory, and `nvinfer_builder_resource_sm89_10.dll` contains the product-name marker's letters by chance.

## What changes

- The leak gate excuses those two files from exactly one check each, only when the bytes match a pinned SHA-256 and the file name and plugin folder match.
- Everything else about them is still scanned: credentials, protected author roots, file name, and the declared hash. Any other file keeps the full scan.

## Impact

Delivered builds that select TensorRT pass the leak gate. No other file's verdict changes.
