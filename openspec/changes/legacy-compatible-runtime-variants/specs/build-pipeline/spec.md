## ADDED Requirements

### Requirement: An eligible delivery node can select one backward-compatible payload variant

A plugin MAY declare `deliveryVariants` in `xrb-plugin.json` to select replacements for an existing payload or runtime node by exact setting values. The base node SHALL stay eligible under its original predicate. Current core SHALL prepare and verify exactly the chosen payload or the base payload, and older core SHALL keep the base graph unchanged.

#### Scenario: The plugin ships a compatible default

- **WHEN** older core ignores the variant declaration or current core has no matching alternative for an eligible node
- **THEN** the package contains its base inventory and no alternative inventory

#### Scenario: Current core matches a single alternative

- **WHEN** an eligible provider's frozen configuration matches the node's alternative
- **THEN** preparation, resolution and staging use that replacement only and preserve the original node's requirements, notices and approvals

#### Scenario: Hidden preferences cannot enable an ineligible node

- **WHEN** the opt-in is still saved as enabled but the base node's existing predicate does not match that provider configuration
- **THEN** the node remains excluded and no payload for that node is prepared or shipped

#### Scenario: No deterministic replacement can be selected

- **WHEN** a declaration is invalid, multiple alternatives match the same eligible snapshot, or eligible snapshots disagree on the alternative for the same node
- **THEN** Build refuses the variant selection without combining inventories or falling back to the base

#### Scenario: The selected alternative does not verify

- **WHEN** the selection declaration or chosen payload changes during staging, or a chosen payload fails the ordinary delivery checks
- **THEN** Build refuses to publish output without trying another payload
