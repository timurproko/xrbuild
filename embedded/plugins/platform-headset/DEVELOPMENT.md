# Headset plugin

- Stable packager ID `headset`, target `webxr`, fixed `content: 'published'`: the package always opens only the canonical publisher URL in immersive XR, never another published site or local content. It retains the checked source inventory and existing signing identity.
- Factories consume explicit service context. No global package/tool lookup, PATH mutation, signing fallback or eager tools/keys/network on discovery.
- Source stays read-only; configuration, existing signing identities, locks, receipts and build generations are user-owned.
- Optional toolchain is explicitly provisioned, inventoried and license-reviewed, never downloaded/distributed implicitly. Preserve invalid/partial/foreign state and existing package versions.
- Run `packager/test/*.test.mjs` through the frozen embedded lane. Tests use synthetic disposable state only; do not sign, publish or run hardware as validation.
